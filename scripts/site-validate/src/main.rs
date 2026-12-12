use regex::Regex;
use serde_json::Value as JsonValue;
use serde_yaml_ng::Value as YamlValue;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const OUTPUT_DIR: &str = "_site";
const SITE_ORIGIN: &str = "https://zentsu.app";

struct Validator {
    errors: Vec<String>,
    warnings: Vec<String>,
    file_cache: HashMap<PathBuf, String>,
}

impl Validator {
    fn new() -> Self {
        Self {
            errors: Vec::new(),
            warnings: Vec::new(),
            file_cache: HashMap::new(),
        }
    }

    fn check(&mut self, condition: bool, message: impl Into<String>) {
        if !condition {
            self.errors.push(message.into());
        }
    }

    fn warn(&mut self, message: impl Into<String>) {
        self.warnings.push(message.into());
    }

    fn read(&mut self, path: impl AsRef<Path>) -> String {
        let p = path.as_ref().to_path_buf();
        if let Some(cached) = self.file_cache.get(&p) {
            return cached.clone();
        }
        if !p.exists() {
            self.errors
                .push(format!("Missing required file: {}", p.display()));
            return String::new();
        }
        match fs::read_to_string(&p) {
            Ok(content) => {
                self.file_cache.insert(p, content.clone());
                content
            }
            Err(e) => {
                self.errors
                    .push(format!("Failed to read {}: {}", p.display(), e));
                String::new()
            }
        }
    }

    fn load_yaml(&mut self, path: impl AsRef<Path>) -> YamlValue {
        let p = path.as_ref();
        match fs::read_to_string(p) {
            Ok(content) => match serde_yaml_ng::from_str::<YamlValue>(&content) {
                Ok(val) => val,
                Err(e) => {
                    self.errors
                        .push(format!("Failed to parse {}: {}", p.display(), e));
                    YamlValue::Null
                }
            },
            Err(e) => {
                self.errors
                    .push(format!("Failed to parse {}: {}", p.display(), e));
                YamlValue::Null
            }
        }
    }
}

fn files_under(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if !dir.exists() {
        return out;
    }
    let mut stack = vec![dir.to_path_buf()];
    while let Some(current) = stack.pop() {
        if let Ok(entries) = fs::read_dir(&current) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                } else {
                    out.push(path);
                }
            }
        }
    }
    out.sort();
    out
}

fn url_origin_and_pathname(url: &str) -> Option<(&str, &str)> {
    let scheme_end = url.find("://")?;
    let after_scheme = &url[scheme_end + 3..];
    match after_scheme.find('/') {
        Some(slash_idx) => {
            let origin = &url[..scheme_end + 3 + slash_idx];
            let rest = &after_scheme[slash_idx..];
            let pathname = rest.split(['?', '#']).next().unwrap_or(rest);
            Some((origin, pathname))
        }
        None => Some((url, "/")),
    }
}

fn output_path_for(url: &str) -> PathBuf {
    let (_, pathname) = url_origin_and_pathname(url).unwrap_or(("", "/"));
    if pathname == "/" {
        return Path::new(OUTPUT_DIR).join("index.html");
    }
    let trimmed = pathname.trim_start_matches('/');
    if pathname.ends_with('/') {
        return Path::new(OUTPUT_DIR).join(trimmed).join("index.html");
    }
    let file_path = Path::new(OUTPUT_DIR).join(format!("{trimmed}.html"));
    if file_path.exists() {
        return file_path;
    }
    Path::new(OUTPUT_DIR).join(trimmed).join("index.html")
}

fn storefront_key(hreflang: &str) -> &str {
    match hreflang {
        "es-MX" => "es",
        "es-ES" => "es-es",
        other => other,
    }
}

fn extract_front_matter(source: &str) -> &str {
    if let Some(rest) = source.strip_prefix("---\n") {
        if let Some(end) = rest.find("\n---") {
            return &rest[..end];
        }
    }
    ""
}

fn front_matter_scalar(source: &str, field: &str) -> Option<String> {
    let fm = extract_front_matter(source);
    let prefix = format!("{field}:");
    for line in fm.lines() {
        if let Some(rest) = line.strip_prefix(&prefix) {
            let trimmed = rest.trim_matches(|c| c == ' ' || c == '\t');
            let without_comment = trimmed.split('#').next().unwrap_or(trimmed).trim_end_matches(|c| c == ' ' || c == '\t');
            let unquoted = without_comment
                .strip_prefix('\'')
                .and_then(|s| s.strip_suffix('\''))
                .or_else(|| {
                    without_comment
                        .strip_prefix('"')
                        .and_then(|s| s.strip_suffix('"'))
                })
                .unwrap_or(without_comment);
            if !unquoted.is_empty() {
                return Some(unquoted.to_string());
            }
        }
    }
    None
}

fn yaml_str<'a>(val: &'a YamlValue, key: &str) -> Option<&'a str> {
    val.get(key).and_then(|v| v.as_str())
}

fn yaml_to_string(val: &YamlValue) -> Option<String> {
    match val {
        YamlValue::String(s) => Some(s.clone()),
        YamlValue::Number(n) => Some(n.to_string()),
        YamlValue::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

fn has_rating_properties(node: &JsonValue) -> bool {
    match node {
        JsonValue::Array(arr) => arr.iter().any(has_rating_properties),
        JsonValue::Object(map) => map.iter().any(|(k, v)| {
            k == "aggregateRating" || k == "review" || has_rating_properties(v)
        }),
        _ => false,
    }
}

fn slice_between<'a>(haystack: &'a str, start_pat: &str, end_pat: &str) -> &'a str {
    let start = haystack.find(start_pat).unwrap_or(0);
    let end = haystack[start..]
        .find(end_pat)
        .map(|i| start + i)
        .unwrap_or(haystack.len());
    &haystack[start..end]
}

fn main() -> ExitCode {
    if std::env::args().nth(1).as_deref() == Some("press-visibility") {
        return validate_press_visibility();
    }
    validate_site()
}

fn query_param<'a>(url: &'a str, key: &str) -> Option<&'a str> {
    let query = url.split_once('?')?.1.split('#').next().unwrap_or("");
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(v);
            }
        }
    }
    None
}

fn validate_press_visibility() -> ExitCode {
    let live_routes_while_dark = ["/press/privacy", "/press/support"];
    let mut v = Validator::new();

    let config = v.load_yaml("_config.yml");
    let press_live = config
        .get("press_live")
        .and_then(|val| val.as_bool())
        .unwrap_or(false);

    let pairs_yaml = v.load_yaml("_data/press_pairs.yml");
    let pairs = pairs_yaml.as_sequence().cloned().unwrap_or_default();

    let store_campaign = v.load_yaml("_data/press_campaign.yml");
    let camp_landing = yaml_str(&store_campaign, "landing").unwrap_or("").to_string();
    let provider_token = store_campaign
        .get("provider_token")
        .and_then(yaml_to_string)
        .unwrap_or_default();
    let media_type = store_campaign
        .get("media_type")
        .and_then(yaml_to_string)
        .unwrap_or_default();

    let mut campaign_by_route: Vec<(String, String)> = vec![("/press/".to_string(), camp_landing)];
    let mut all_routes: Vec<String> = vec![
        "/press/".to_string(),
        "/press/privacy".to_string(),
        "/press/support".to_string(),
    ];
    for pair in &pairs {
        if let Some(slug) = yaml_str(pair, "slug") {
            let route = format!("/press/convert/{slug}");
            let token = yaml_str(pair, "campaign")
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("press-{slug}"));
            campaign_by_route.push((route.clone(), token));
            all_routes.push(route);
        }
    }

    let campaign_map: HashMap<&str, &str> = campaign_by_route
        .iter()
        .map(|(r, t)| (r.as_str(), t.as_str()))
        .collect();

    for (route, token) in &campaign_by_route {
        v.check(
            !token.is_empty() && token.len() <= 30,
            format!(
                "{route} campaign token \"{token}\" must be 1 to 30 characters (App Store Connect limit)"
            ),
        );
    }

    let route_output_path = |route: &str| -> PathBuf {
        let trimmed = route.trim_start_matches('/');
        if route.ends_with('/') {
            Path::new(OUTPUT_DIR).join(trimmed).join("index.html")
        } else {
            Path::new(OUTPUT_DIR).join(format!("{trimmed}.html"))
        }
    };

    let expected_live_paths: HashSet<PathBuf> = all_routes
        .iter()
        .filter(|route| press_live || live_routes_while_dark.contains(&route.as_str()))
        .map(|r| route_output_path(r))
        .collect();

    let sitemap = fs::read_to_string(Path::new(OUTPUT_DIR).join("sitemap.xml")).unwrap_or_default();
    let re_store_href = Regex::new(r#"href="(https://apps\.apple\.com/[^"]*)""#).unwrap();

    for route in &all_routes {
        let path = route_output_path(route);
        let url = format!("{SITE_ORIGIN}{route}");
        let should_be_live = expected_live_paths.contains(&path);

        if should_be_live {
            v.check(
                path.exists(),
                format!("Expected {route} to be live, but {} was not built", path.display()),
            );
            if let Ok(html) = fs::read_to_string(&path) {
                v.check(
                    html.contains(&format!(r#"<link rel="canonical" href="{url}""#)),
                    format!("{route} is live but has no self-canonical to {url}"),
                );
                if press_live {
                    if let Some(&expected_campaign) = campaign_map.get(route.as_str()) {
                        let hrefs: Vec<String> = re_store_href
                            .captures_iter(&html)
                            .map(|c| c[1].replace("&amp;", "&"))
                            .collect();
                        v.check(
                            !hrefs.is_empty(),
                            format!("{route} is live but has no App Store link"),
                        );
                        for href in hrefs {
                            let pt = query_param(&href, "pt").unwrap_or("");
                            let ct = query_param(&href, "ct").unwrap_or("");
                            let mt = query_param(&href, "mt").unwrap_or("");
                            v.check(
                                pt == provider_token && ct == expected_campaign && mt == media_type,
                                format!(
                                    "{route} App Store link {href} must carry pt={provider_token}, ct={expected_campaign}, mt={media_type}"
                                ),
                            );
                        }
                    }
                }
            }
            v.check(
                sitemap.contains(&format!("<loc>{url}</loc>")),
                format!("{route} is live but missing from the sitemap"),
            );
        } else {
            v.check(
                !path.exists(),
                format!("{route} must stay dark, but {} was built", path.display()),
            );
            v.check(
                !sitemap.contains(&format!("<loc>{url}</loc>")),
                format!("{route} must stay dark but is in the sitemap"),
            );
        }
    }

    for file in files_under(&Path::new(OUTPUT_DIR).join("press")) {
        v.check(
            expected_live_paths.contains(&file),
            format!("Unexpected file under _site/press/ while dark: {}", file.display()),
        );
    }

    let index_html =
        fs::read_to_string(Path::new(OUTPUT_DIR).join("index.html")).unwrap_or_default();
    let apps_html =
        fs::read_to_string(Path::new(OUTPUT_DIR).join("apps.html")).unwrap_or_default();
    if press_live {
        v.check(
            index_html.contains(r#"data-app="press""#),
            "index.html should list Press once press_live is true",
        );
        v.check(
            apps_html.contains(r#"data-app="press""#),
            "apps.html should list Press once press_live is true",
        );
    } else {
        v.check(
            !index_html.contains(r#"data-app="press""#),
            "index.html must not mention Press while press_live is false",
        );
        v.check(
            !apps_html.contains(r#"data-app="press""#),
            "apps.html must not mention Press while press_live is false",
        );
    }

    if !v.errors.is_empty() {
        for err in &v.errors {
            eprintln!("- {err}");
        }
        return ExitCode::FAILURE;
    }

    println!(
        "Press visibility OK (press_live={press_live}, {} route(s) allowlisted while dark, {} routes checked).",
        live_routes_while_dark.len(),
        all_routes.len()
    );
    ExitCode::SUCCESS
}

fn validate_site() -> ExitCode {
    let mut v = Validator::new();

    let html_files: Vec<PathBuf> = files_under(Path::new(OUTPUT_DIR))
        .into_iter()
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("html"))
        .collect();

    for path in &html_files {
        v.read(path);
    }

    let sitemap = v.read(Path::new(OUTPUT_DIR).join("sitemap.xml"));
    let re_loc = Regex::new(r"<loc>([^<]+)</loc>").unwrap();
    let sitemap_urls: Vec<String> = re_loc
        .captures_iter(&sitemap)
        .map(|c| c[1].to_string())
        .collect();

    v.check(!sitemap_urls.is_empty(), "Sitemap contains no URLs");
    let unique_sitemap: HashSet<&str> = sitemap_urls.iter().map(|s| s.as_str()).collect();
    v.check(
        unique_sitemap.len() == sitemap_urls.len(),
        "Sitemap contains duplicate URLs",
    );

    let re_canonical = Regex::new(r#"<link rel="canonical" href="([^"]+)"\s*/?>"#).unwrap();
    for url in &sitemap_urls {
        let (origin, pathname) = url_origin_and_pathname(url).unwrap_or(("", ""));
        v.check(
            origin == SITE_ORIGIN,
            format!("Sitemap URL uses the wrong origin: {url}"),
        );
        v.check(
            !pathname.ends_with(".html"),
            format!("Sitemap URL is not extensionless: {url}"),
        );
        let output_path = output_path_for(url);
        let html = v.read(&output_path);
        let canonicals: Vec<&str> = re_canonical
            .captures_iter(&html)
            .map(|c| c.get(1).unwrap().as_str())
            .collect();
        v.check(
            canonicals.len() == 1,
            format!("{url} must have exactly one canonical URL"),
        );
        v.check(
            canonicals.first().copied() == Some(url.as_str()),
            format!(
                "{url} has mismatched canonical {}",
                canonicals.first().copied().unwrap_or("(missing)")
            ),
        );
    }

    let re_legacy = Regex::new(r#"href="(/[^"?#]*\.html)(?:[?#][^"]*)?""#).unwrap();
    let re_store_link = Regex::new(r#"href="(https://apps\.apple\.com/[^"]*)""#).unwrap();
    let re_res_url = Regex::new(r#"\b(?:href|src|poster)="([^"]+)""#).unwrap();
    let re_srcset = Regex::new(r#"\bsrcset="([^"]+)""#).unwrap();
    let re_self_ref = Regex::new(r#"https://zentsu\.app(/[^"'\s]*)?"#).unwrap();
    let re_ext = Regex::new(r"(?i)\.[a-z0-9]+$").unwrap();
    let re_alt =
        Regex::new(r#"<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\s*/?>"#).unwrap();
    let re_html_lang = Regex::new(r#"<html\b[^>]*\slang="([^"]+)""#).unwrap();
    let re_jsonld =
        Regex::new(r#"(?s)<script type="application/ld\+json">(.*?)</script>"#).unwrap();

    struct LocalizedPage {
        document_language: String,
        alternates: Vec<(String, String)>,
        alternates_map: HashMap<String, String>,
    }
    let mut localized_pages: BTreeMap<String, LocalizedPage> = BTreeMap::new();
    let mut has_googleapis = false;
    let mut has_gstatic = false;
    let mut has_stale_copy = false;

    for path in &html_files {
        let html = v.read(path);
        let path_str = path.display();

        if html.contains("fonts.googleapis.com") {
            has_googleapis = true;
        }
        if html.contains("fonts.gstatic.com") {
            has_gstatic = true;
        }
        if html.contains("Once the app ships") {
            has_stale_copy = true;
        }

        let legacy: Vec<&str> = re_legacy
            .captures_iter(&html)
            .map(|c| c.get(1).unwrap().as_str())
            .collect();
        v.check(
            legacy.is_empty(),
            format!("{path_str} links to legacy HTML URLs: {}", legacy.join(", ")),
        );

        let malformed_store: Vec<&str> = re_store_link
            .captures_iter(&html)
            .map(|c| c.get(1).unwrap().as_str())
            .filter(|url| url.matches('?').count() > 1)
            .collect();
        v.check(
            malformed_store.is_empty(),
            format!(
                "{path_str} has App Store links with more than one \"?\": {}",
                malformed_store.join(", ")
            ),
        );

        let mut rel_urls: Vec<&str> = Vec::new();
        for c in re_res_url.captures_iter(&html) {
            let u = c.get(1).unwrap().as_str();
            if is_route_relative(u) {
                rel_urls.push(u);
            }
        }
        for c in re_srcset.captures_iter(&html) {
            for candidate in c.get(1).unwrap().as_str().split(',') {
                if let Some(u) = candidate.split_whitespace().next() {
                    if is_route_relative(u) {
                        rel_urls.push(u);
                    }
                }
            }
        }
        v.check(
            rel_urls.is_empty(),
            format!(
                "{path_str} uses route-relative resource URLs: {}",
                rel_urls.join(", ")
            ),
        );

        for c in re_self_ref.captures_iter(&html) {
            let reference = c.get(1).map(|m| m.as_str()).unwrap_or("/");
            let pathname = reference.split(['?', '#']).next().unwrap_or(reference);
            let target = if re_ext.is_match(pathname) {
                Path::new(OUTPUT_DIR).join(pathname.trim_start_matches('/'))
            } else {
                output_path_for(&format!("{SITE_ORIGIN}{pathname}"))
            };
            v.check(
                target.exists(),
                format!("{path_str} references {pathname}, which the build does not produce"),
            );
        }

        let alternates: Vec<(String, String)> = re_alt
            .captures_iter(&html)
            .map(|c| (c[1].to_string(), c[2].to_string()))
            .collect();
        if !alternates.is_empty() {
            let canonical = re_canonical.captures(&html).map(|c| c[1].to_string());
            let doc_lang = re_html_lang.captures(&html).map(|c| c[1].to_string());
            v.check(
                canonical.is_some(),
                format!("{path_str} declares hreflang alternates without a canonical URL"),
            );
            v.check(
                doc_lang.is_some(),
                format!("{path_str} declares hreflang alternates without an html lang attribute"),
            );
            if let (Some(can), Some(lang)) = (canonical, doc_lang) {
                let alternates_map: HashMap<String, String> = alternates.iter().cloned().collect();
                localized_pages.insert(
                    can,
                    LocalizedPage {
                        document_language: lang,
                        alternates,
                        alternates_map,
                    },
                );
            }
        }

        for c in re_jsonld.captures_iter(&html) {
            let json = c.get(1).unwrap().as_str();
            match serde_json::from_str::<JsonValue>(json) {
                Ok(data) => {
                    v.check(
                        !has_rating_properties(&data),
                        format!(
                            "{path_str}: JSON-LD carries aggregateRating or review. Google's review snippet guidelines forbid marking up ratings from other websites such as the App Store."
                        ),
                    );
                }
                Err(err) => {
                    v.check(false, format!("{path_str}: JSON-LD does not parse: {err}"));
                }
            }
        }
    }

    v.check(
        !localized_pages.is_empty(),
        "No page declares hreflang alternates",
    );

    let alt_sig = |alts: &[(String, String)]| -> String {
        alts.iter()
            .map(|(l, u)| format!("{l}={u}"))
            .collect::<Vec<_>>()
            .join(" ")
    };

    for (canonical, page) in &localized_pages {
        let self_url = page.alternates_map.get(&page.document_language);
        v.check(
            self_url.map(|s| s.as_str()) == Some(canonical.as_str()),
            format!(
                "{canonical} must list itself under hreflang=\"{}\", found {}",
                page.document_language,
                self_url.map(|s| s.as_str()).unwrap_or("(missing)")
            ),
        );
        if let Some(en_url) = page.alternates_map.get("en") {
            v.check(
                page.alternates_map.get("x-default") == Some(en_url),
                format!("{canonical} must point x-default at its English alternate"),
            );
        } else {
            v.check(
                !page.alternates_map.contains_key("x-default"),
                format!("{canonical} has no English alternate, so it must not declare x-default"),
            );
        }

        let page_sig = alt_sig(&page.alternates);
        for (language, url) in &page.alternates {
            if language == "x-default" {
                continue;
            }
            let partner = localized_pages.get(url);
            v.check(
                partner.is_some(),
                format!(
                    "{canonical} points hreflang=\"{language}\" at {url}, which declares no alternates of its own"
                ),
            );
            if let Some(partner) = partner {
                v.check(
                    partner.document_language == *language
                        || (language == "es" && partner.document_language == "es-MX"),
                    format!(
                        "{canonical} labels {url} as hreflang=\"{language}\" but that page renders lang=\"{}\"",
                        partner.document_language
                    ),
                );
                v.check(
                    alt_sig(&partner.alternates) == page_sig,
                    format!("{canonical} and {url} disagree on their hreflang set"),
                );
            }
        }
    }

    let dial_spanish = v.read(Path::new(OUTPUT_DIR).join("es/dial/index.html"));
    let dial_english = v.read(Path::new(OUTPUT_DIR).join("dial/index.html"));
    v.check(
        dial_english.contains(r#"<script type="application/json" id="zentsu-locales">"#),
        "The English Dial page must expose published locales to the language picker",
    );
    v.check(
        dial_english.contains(r#"src="/locale.js"#),
        "The English Dial page must load locale.js",
    );
    let dial_nav = slice_between(&dial_english, "<nav", "</nav>");
    let re_country = Regex::new(r#"\sdata-country="([^"]+)""#).unwrap();
    let picker_countries: HashSet<&str> = re_country
        .captures_iter(dial_nav)
        .map(|c| c.get(1).unwrap().as_str())
        .collect();
    v.check(
        picker_countries.len() == 175,
        format!(
            "The Dial country picker must list 175 storefronts, found {}",
            picker_countries.len()
        ),
    );
    v.check(
        picker_countries.contains("us")
            && picker_countries.contains("gb")
            && picker_countries.contains("ca"),
        "The Dial picker must include US, UK, and Canada",
    );
    v.check(
        dial_english.contains(r#"class="nav-lang-dialog""#),
        "The Dial picker must be a modal, not a flat language list",
    );
    v.check(
        !dial_nav.contains(r#"data-country="ca" data-page="ca""#),
        "Canada must not use the Catalan /ca/ page",
    );
    v.check(
        dial_nav.contains(r#"hreflang="en""#)
            && dial_nav.contains(r#"hreflang="es-MX""#)
            && dial_nav.contains(r#"hreflang="es-ES""#),
        "The Dial picker must expose English, Mexican Spanish, and Spain Spanish",
    );
    v.check(
        dial_nav.contains(r#"hreflang="zh""#) && dial_nav.contains(r#"hreflang="zh-hant""#),
        "The Dial picker must list Simplified Chinese and Traditional Chinese separately",
    );
    v.check(
        dial_nav.contains(r#"data-country="ca""#) && dial_nav.contains(r#"hreflang="ca""#),
        "Canada is a country row; Catalan remains a language under Spain",
    );

    let alternate_groups = v.load_yaml("_data/alternates.yml");
    let dial_guide_groups_raw = v.read("scripts/dial-guide-groups.json");
    let dial_guide_groups: Vec<String> =
        serde_json::from_str(&dial_guide_groups_raw).unwrap_or_default();

    let mut dial_guide_group_routes: Vec<(String, String, String)> = Vec::new();
    for group in &dial_guide_groups {
        if let Some(mapping) = alternate_groups.get(group.as_str()).and_then(|v| v.as_mapping()) {
            for (k, val) in mapping {
                if let (Some(lang), Some(route)) = (k.as_str(), val.as_str()) {
                    dial_guide_group_routes.push((
                        group.clone(),
                        lang.to_string(),
                        route.to_string(),
                    ));
                }
            }
        }
    }

    for (group, _lang, route) in &dial_guide_group_routes {
        let guide_html = v.read(output_path_for(&format!("{SITE_ORIGIN}{route}")));
        let guide_nav = slice_between(&guide_html, "<nav", "</nav>");
        v.check(
            guide_nav.contains(r#"data-country="de""#) && !guide_nav.contains(r#"href="""#),
            format!(
                "{route} ({group}): every country in the picker must link to this guide or that country's Dial page"
            ),
        );
    }

    v.check(
        !dial_english.contains("nav-lang-options"),
        "The Dial language picker must not use the two-button segmented toggle",
    );
    v.check(
        dial_english.contains(r#"rel="preload""#)
            && dial_english.contains(r#"type="image/avif""#)
            && dial_english.contains(r#"imagesrcset="/assets/dial-web-today"#),
        "The English Dial page must preload the hero AVIF capture",
    );
    v.check(
        dial_english.contains(r#""isAccessibleForFree": true"#),
        "The English Dial page schema must declare isAccessibleForFree",
    );
    v.check(
        dial_english.contains(r#""@type": "Offer""#)
            && dial_english.contains(r#""price": 0"#)
            && !dial_english.contains(r#""name": "Lifetime""#),
        "The English Dial page schema must describe the app as a free download, with Pro plans named as Dial Pro offers",
    );
    v.check(
        dial_spanish.contains(r#"content="https://zentsu.app/assets/dial-og-es.png""#),
        "The Spanish Dial page must use the Spanish social banner",
    );
    v.check(
        Path::new("assets/dial-og-es.png").exists(),
        "Missing Spanish social banner: assets/dial-og-es.png",
    );

    let re_dash = Regex::new(r"—|\s–\s").unwrap();
    for (label, html, boundaries) in [
        (
            "/dial/",
            &dial_english,
            [
                "Dial does not calculate doses",
                "not a measurement",
                "Ask your prescriber or pharmacist",
            ],
        ),
        (
            "/es/dial/",
            &dial_spanish,
            [
                "Dial no calcula dosis",
                "no una medición",
                "Consulta con tu médico o farmacéutico",
            ],
        ),
    ] {
        for boundary in boundaries {
            v.check(
                html.contains(boundary),
                format!("{label} is missing required boundary text: \"{boundary}\""),
            );
        }
        v.check(
            !re_dash.is_match(html),
            format!("{label} contains an em-dash or spaced en-dash"),
        );
    }

    let dial_prices = v.load_yaml("_data/dial_prices.yml");
    let dial_storefronts = v.load_yaml("_data/dial_storefronts.yml");
    let dial_campaign = v.load_yaml("_data/dial_campaign.yml");
    let dial_currency_prices = v.load_yaml("_data/dial_currency_prices.yml");
    let dial_territory_prices = v.load_yaml("_data/dial_territory_prices.yml");

    let territory_count = dial_territory_prices
        .as_mapping()
        .map(|m| m.len())
        .unwrap_or(0);
    v.check(
        territory_count == 175,
        format!("dial_territory_prices.yml must cover 175 storefronts, found {territory_count}"),
    );

    let mut dial_picker_currencies: Vec<String> = Vec::new();
    let mut seen_curr: HashSet<String> = HashSet::new();
    if let Some(m) = dial_prices.as_mapping() {
        for (_, row) in m {
            if let Some(c) = yaml_str(row, "currency") {
                if seen_curr.insert(c.to_string()) {
                    dial_picker_currencies.push(c.to_string());
                }
            }
        }
    }
    if let Some(m) = dial_currency_prices.as_mapping() {
        for (k, _) in m {
            if let Some(c) = k.as_str() {
                if seen_curr.insert(c.to_string()) {
                    dial_picker_currencies.push(c.to_string());
                }
            }
        }
    }

    let provider_token = dial_campaign
        .get("provider_token")
        .and_then(yaml_to_string)
        .unwrap_or_default();
    let media_type = dial_campaign
        .get("media_type")
        .and_then(yaml_to_string)
        .unwrap_or_default();
    let camp_banner = dial_campaign
        .get("campaigns")
        .and_then(|c| yaml_str(c, "banner"))
        .unwrap_or("");
    let camp_landing = dial_campaign
        .get("campaigns")
        .and_then(|c| yaml_str(c, "landing"))
        .unwrap_or("");
    let camp_blog = dial_campaign
        .get("campaigns")
        .and_then(|c| yaml_str(c, "blog"))
        .unwrap_or("");

    let re_annual_checked = Regex::new(r#"<input[^>]*id="dial-plan-annual"[^>]*\schecked"#).unwrap();
    let re_other_checked =
        Regex::new(r#"<input[^>]*id="dial-plan-(?:lifetime|monthly)"[^>]*\schecked"#).unwrap();
    let re_ct = Regex::new(r#"href="https://apps\.apple\.com/[^"]*?[?&]ct=([^&"]+)"#).unwrap();

    if let Some(dial_routes) = alternate_groups.get("dial").and_then(|v| v.as_mapping()) {
        for (k, val) in dial_routes {
            let (Some(lang), Some(route)) = (k.as_str(), val.as_str()) else {
                continue;
            };
            let key = storefront_key(lang);
            let prices = dial_prices.get(key);
            let storefront = dial_storefronts.get(key);
            v.check(
                storefront.is_some(),
                format!("Missing Dial storefront mapping for locale {lang}"),
            );
            v.check(
                prices.is_some(),
                format!("Missing ASC storefront prices for Dial locale {lang}"),
            );
            let (Some(prices), Some(storefront)) = (prices, storefront) else {
                continue;
            };
            let p_terr = yaml_str(prices, "territory").unwrap_or("");
            let s_terr = yaml_str(storefront, "territory").unwrap_or("");
            v.check(
                p_terr == s_terr,
                format!("{lang} prices territory {p_terr} does not match storefront {s_terr}"),
            );

            let html = v.read(output_path_for(&format!("{SITE_ORIGIN}{route}")));
            v.check(
                html.contains(r#"href="/dial/unit-converter/""#) == (route == "/dial/"),
                format!("{route} must link to the US unit converter only on the English landing page"),
            );
            for field in ["lifetime_display", "annual_display", "monthly_display"] {
                if let Some(display) = yaml_str(prices, field) {
                    v.check(
                        html.contains(display),
                        format!("{route} is missing storefront price {display}"),
                    );
                }
            }
            if let Some(note) = yaml_str(storefront, "note") {
                v.check(
                    html.contains(note),
                    format!("{route} is missing the storefront price note"),
                );
            }
            let currency = yaml_str(prices, "currency").unwrap_or("");
            v.check(
                html.contains(&format!(r#""priceCurrency": "{currency}""#)),
                format!("{route} schema is missing priceCurrency {currency}"),
            );
            v.check(
                html.contains(r#""price": 0"#),
                format!("{route} schema is missing the free download offer"),
            );
            let monthly = prices.get("monthly").and_then(yaml_to_string).unwrap_or_default();
            let lifetime = prices.get("lifetime").and_then(yaml_to_string).unwrap_or_default();
            v.check(
                html.contains(r#""@type": "AggregateOffer""#)
                    && html.contains(&format!(r#""lowPrice": "{monthly}""#))
                    && html.contains(&format!(r#""highPrice": "{lifetime}""#)),
                format!("{route} schema is missing the Dial Pro AggregateOffer from storefront prices"),
            );
            v.check(
                re_annual_checked.is_match(&html) && !re_other_checked.is_match(&html),
                format!("{route} plan picker must default to Annual"),
            );
            let expected_banner = format!(
                r#"<meta name="apple-itunes-app" content="app-id=6789408903, affiliate-data=ct={camp_banner}&amp;pt={provider_token}" />"#
            );
            v.check(
                html.contains(&expected_banner),
                format!("{route} Smart App Banner is missing its {camp_banner} affiliate-data"),
            );
            let landing_tokens: HashSet<&str> = re_ct
                .captures_iter(&html)
                .map(|c| c.get(1).unwrap().as_str())
                .collect();
            let mut sorted_tokens: Vec<&str> = landing_tokens.iter().copied().collect();
            sorted_tokens.sort();
            v.check(
                landing_tokens.len() == 1 && landing_tokens.contains(camp_landing),
                format!(
                    "{route} App Store links must all carry ct={camp_landing}, found {}",
                    sorted_tokens.join(", ")
                ),
            );
            let country = yaml_str(storefront, "country").unwrap_or("");
            v.check(
                html.contains(&format!(
                    r#""sameAs": ["https://apps.apple.com/{country}/app/id6789408903"]"#
                )),
                format!("{route} schema sameAs must point at the {country} App Store listing"),
            );
            if lang != "en" {
                v.check(
                    !html.contains("Prices shown are U.S. prices"),
                    format!("{route} still claims U.S. prices"),
                );
            }
            v.check(
                html.contains(r#"class="dial-currency""#),
                format!("{route} is missing the currency picker"),
            );
            v.check(
                html.contains(r#"id="dial-price-data""#),
                format!("{route} is missing the currency price catalog"),
            );
            for curr in &dial_picker_currencies {
                v.check(
                    html.contains(&format!(r#"data-dial-currency="{curr}""#)),
                    format!("{route} currency picker is missing {curr}"),
                );
            }
            v.check(
                html.contains(r#"class="nav-lang""#),
                format!("{route} is missing the language picker"),
            );
            let nav = slice_between(&html, "<nav", "</nav>");
            v.check(
                nav.contains(r#"class="nav-lang""#),
                format!("{route} language picker is not in the nav"),
            );
            v.check(
                !nav.contains(r#"class="dial-currency""#),
                format!("{route} currency picker leaked into the nav"),
            );
            let store_url = format!(
                "https://apps.apple.com/{country}/app/id6789408903?pt={provider_token}&ct={camp_landing}&mt={media_type}"
            );
            v.check(
                nav.contains(&format!(r#"href="{store_url}""#)),
                format!("{route} nav CTA must point at the {country} App Store listing"),
            );
            v.check(
                html.contains(r#"id="plans-cta""#)
                    && html.contains(&format!(r#"href="{store_url}""#)),
                format!("{route} plans-card CTA must point at the {country} App Store listing"),
            );
        }
    }

    let dial_blog_store_url = format!(
        "https://apps.apple.com/us/app/id6789408903?pt={provider_token}&amp;ct={camp_blog}&amp;mt={media_type}"
    );
    for route in [
        "/blog/2026/how-long-semaglutide-stays-in-your-system/",
        "/blog/2026/missed-glp-1-dose-what-to-record/",
        "/blog/2026/bring-your-glp-1-log-to-your-doctor/",
    ] {
        let html = v.read(output_path_for(&format!("{SITE_ORIGIN}{route}")));
        v.check(
            html.contains(&format!(r#"href="{dial_blog_store_url}""#)),
            format!("{route} App Store link must carry ct={camp_blog}"),
        );
    }
    {
        let html = v.read(output_path_for(&format!("{SITE_ORIGIN}/dial/medication-log/")));
        let plain_url = dial_blog_store_url.replace("&amp;", "&");
        v.check(
            html.contains(&format!(r#"href="{plain_url}""#)),
            format!("/dial/medication-log/ App Store link must carry ct={camp_blog}"),
        );
        v.check(
            html.contains(&format!(
                "affiliate-data=ct={camp_banner}&amp;pt={provider_token}"
            )),
            "/dial/medication-log/ is missing the Smart App Banner",
        );
    }

    v.check(
        !output_path_for(&format!("{SITE_ORIGIN}/dial/titration-record/")).exists(),
        "/dial/titration-record/ is unpublished (DEC-2026-07-10-dial-cut-titration) and must only redirect",
    );

    let mut dial_guide_sources: HashMap<String, String> = HashMap::new();
    let mut guide_dirs = vec![PathBuf::from("dial")];
    if let Ok(entries) = fs::read_dir(".") {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if name_str.starts_with('.') || name_str.starts_with('_') || name_str == "node_modules" {
                continue;
            }
            let d = PathBuf::from(name_str.as_ref()).join("dial");
            if d.is_dir() {
                guide_dirs.push(d);
            }
        }
    }
    for dir in guide_dirs {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
                if ext == "html" || ext == "md" {
                    if let Ok(source) = fs::read_to_string(&path) {
                        if let Some(permalink) = front_matter_scalar(&source, "permalink") {
                            dial_guide_sources.insert(permalink, source);
                        }
                    }
                }
            }
        }
    }

    let re_campaign_token = Regex::new(r"^[A-Za-z0-9._-]+$").unwrap();
    let re_ppid =
        Regex::new(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$").unwrap();
    let re_time = Regex::new(r#"<time datetime="\d{4}-\d{2}-\d{2}"\s*>"#).unwrap();
    let re_meta_desc = Regex::new(r#"<meta name="description" content="([^"]*)""#).unwrap();
    let re_body_dash = Regex::new(r"[—―]|\s[–-]\s").unwrap();

    for (group, lang, route) in dial_guide_group_routes
        .iter()
        .filter(|(_, _, r)| r.contains("/dial/"))
    {
        let html = v.read(output_path_for(&format!("{SITE_ORIGIN}{route}")));
        let source = dial_guide_sources.get(route).map(|s| s.as_str()).unwrap_or("");
        v.check(
            !source.is_empty(),
            format!("{route} has no source page with that permalink"),
        );
        let sf_key = storefront_key(lang);
        let country = dial_storefronts
            .get(sf_key)
            .and_then(|s| yaml_str(s, "country"))
            .unwrap_or("");
        v.check(
            !country.is_empty(),
            format!("{route} has no Dial storefront for hreflang {lang}"),
        );
        let page_lang = front_matter_scalar(source, "lang").unwrap_or_else(|| sf_key.to_string());
        let campaign = dial_campaign
            .get("guide_campaigns")
            .and_then(|gc| yaml_str(gc, &page_lang))
            .map(|s| s.to_string())
            .or_else(|| front_matter_scalar(source, "store_campaign"))
            .unwrap_or_else(|| camp_blog.to_string());
        let product_page_id = front_matter_scalar(source, "store_ppid");
        v.check(
            campaign.len() <= 30 && re_campaign_token.is_match(&campaign),
            format!(
                "{route} store_campaign \"{campaign}\" must be 1 to 30 letters, digits, dots, underscores or hyphens"
            ),
        );
        v.check(
            product_page_id
                .as_deref()
                .map(|id| re_ppid.is_match(id))
                .unwrap_or(true),
            format!(
                "{route} store_ppid \"{}\" is not a custom product page id",
                product_page_id.as_deref().unwrap_or("")
            ),
        );
        let pp_query = product_page_id
            .as_deref()
            .map(|id| format!("ppid={id}&"))
            .unwrap_or_default();
        let store_url = format!(
            "https://apps.apple.com/{country}/app/id6789408903?{pp_query}pt={provider_token}&ct={campaign}&mt={media_type}"
        );
        v.check(
            html.contains(&format!(r#"href="{store_url}""#)),
            format!("{route} App Store link must be {store_url}"),
        );
        v.check(
            html.contains(&format!(
                "affiliate-data=ct={camp_banner}&amp;pt={provider_token}"
            )),
            format!("{route} is missing the Smart App Banner"),
        );
        v.check(
            html.contains(r#""@type": "Article""#),
            format!("{route} is missing its Article JSON-LD"),
        );
        v.check(
            re_time.find_iter(&html).count() == 2,
            format!("{route} must show published and reviewed dates"),
        );
        let needs_dailymed =
            lang == "en" && (group == "dial-dose-log" || group == "dial-site-rotation");
        v.check(
            html.contains("dailymed.nlm.nih.gov") || !needs_dailymed,
            format!("{route} must cite the FDA label on DailyMed"),
        );
        if let Some(last_mod) = front_matter_scalar(source, "last_modified_at") {
            let pat = format!(
                r"<loc>{}</loc>\s*<lastmod>([^<]+)</lastmod>",
                regex::escape(&format!("{SITE_ORIGIN}{route}"))
            );
            let re_lm = Regex::new(&pat).unwrap();
            let entry = re_lm
                .captures(&sitemap)
                .map(|c| c[1].to_string())
                .unwrap_or_default();
            v.check(
                entry.starts_with(&last_mod),
                format!(
                    "{route} sets last_modified_at {last_mod} but the sitemap lastmod is \"{entry}\""
                ),
            );
        }
        let desc = re_meta_desc
            .captures(&html)
            .map(|c| c.get(1).unwrap().as_str())
            .unwrap_or("");
        let desc_len = desc.encode_utf16().count();
        v.check(
            desc_len > 0 && desc_len < 155,
            format!("{route} meta description must be 1 to 154 characters, found {desc_len}"),
        );
        let body = slice_between(&html, "<main", "</main>");
        v.check(
            !re_body_dash.is_match(body),
            format!("{route} contains an em-dash or a spaced dash"),
        );
    }

    let strict_copy = std::env::var("DIAL_STRICT_COPY").as_deref() != Ok("0");
    let mut copy_issues: Vec<String> = Vec::new();
    if let Ok(entries) = fs::read_dir("_data/dial") {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("yml") {
                continue;
            }
            let lang = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            let copy = v.load_yaml(&path);
            let headline = copy
                .get("hero")
                .and_then(|h| yaml_str(h, "headline_lead"))
                .unwrap_or("");
            let limit = match lang.as_str() {
                "ja" | "zh" | "zh-hant" | "ko" => 16,
                _ => 40,
            };
            let h_len = headline.encode_utf16().count();
            if h_len > limit {
                copy_issues.push(format!(
                    "{lang} hero.headline_lead is {h_len} characters (limit {limit})"
                ));
            }
        }
    }

    let mut dial_html_paths = Vec::new();
    if Path::new("dial.html").exists() {
        dial_html_paths.push(PathBuf::from("dial.html"));
    }
    if let Ok(entries) = fs::read_dir(".") {
        for entry in entries.flatten() {
            let p = entry.path().join("dial.html");
            if p.exists() {
                dial_html_paths.push(p);
            }
        }
    }
    for path in dial_html_paths {
        let content = v.read(&path);
        let desc = front_matter_scalar(&content, "description").unwrap_or_default();
        let d_len = desc.encode_utf16().count();
        if d_len > 155 {
            copy_issues.push(format!(
                "{} description is {d_len} characters (limit 155)",
                path.display()
            ));
        }
    }
    for issue in copy_issues {
        if strict_copy {
            v.check(false, issue);
        } else {
            v.warn(issue);
        }
    }

    let not_found = v.read(Path::new(OUTPUT_DIR).join("404.html"));
    let re_noindex = Regex::new(r#"<meta name="robots" content="noindex, nofollow"\s*/>"#).unwrap();
    v.check(re_noindex.is_match(&not_found), "404 page must be noindex");
    v.check(
        !sitemap_urls.iter().any(|u| u == &format!("{SITE_ORIGIN}/404.html")),
        "404 page must not appear in the sitemap",
    );

    v.check(!has_googleapis, "Generated HTML requests fonts.googleapis.com");
    v.check(!has_gstatic, "Generated HTML requests fonts.gstatic.com");
    for font_asset in [
        "assets/fonts.css",
        "assets/fonts/inter-tight-latin-v9.woff2",
        "assets/fonts/jetbrains-mono-latin-v24.woff2",
    ] {
        v.check(
            Path::new(font_asset).exists(),
            format!("Missing self-hosted font asset: {font_asset}"),
        );
    }

    let mac_badge = "assets/download-on-the-mac-app-store.svg";
    let mac_badge_hash = "15111cd04380b58d95307dcb07f0b6b06304dbc7504c57fd9cdbf0a2f78e3a92";
    v.check(
        Path::new(mac_badge).exists(),
        format!("Missing official Mac App Store badge: {mac_badge}"),
    );
    if let Ok(bytes) = fs::read(mac_badge) {
        let digest = Sha256::digest(&bytes);
        let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
        v.check(
            hex == mac_badge_hash,
            "Official Mac App Store badge must remain unmodified",
        );
    }

    let press_page = v.read(Path::new(OUTPUT_DIR).join("press/index.html"));
    let re_press_badge =
        Regex::new(r#"(?s)<a[^>]*class="app-store-badge-link"[^>]*>.*?</a>"#).unwrap();
    let press_badges: Vec<&str> = re_press_badge
        .find_iter(&press_page)
        .map(|m| m.as_str())
        .collect();
    if !press_badges.is_empty() {
        v.check(
            press_badges.len() == 1,
            format!(
                "Press must contain at most one official App Store badge, found {}",
                press_badges.len()
            ),
        );
        v.check(
            press_badges[0].contains(&format!(r#"src="/{mac_badge}""#)),
            "Official Mac App Store badge must use the root-relative self-hosted asset",
        );
        v.check(
            press_page
                .contains("Apple, the Apple logo, Mac, and macOS are trademarks of Apple Inc."),
            "Press footer must include the Apple trademark credit required with the badge",
        );
        let press_css = v.read("press.css");
        let re_h40 = Regex::new(r"(?s)\.app-store-badge-link img\s*\{.*?height:\s*40px;").unwrap();
        let re_p10 = Regex::new(r"(?s)\.app-store-badge-link\s*\{.*?padding:\s*10px;").unwrap();
        v.check(
            re_h40.is_match(&press_css),
            "Official Mac App Store badge must render at least 40 CSS pixels high",
        );
        v.check(
            re_p10.is_match(&press_css),
            "Official Mac App Store badge must preserve one-quarter-height clear space",
        );
    }

    v.check(
        !has_stale_copy,
        "Generated HTML contains stale app launch copy",
    );

    let redirects = v.read(Path::new(OUTPUT_DIR).join("_redirects"));
    for line in redirects.lines() {
        let mut parts = line.trim().split_whitespace();
        let _src = parts.next();
        if let Some(dest) = parts.next() {
            v.check(
                !dest.ends_with(".html"),
                format!("Redirect destination is not extensionless: {line}"),
            );
        }
    }

    if !v.errors.is_empty() {
        for err in &v.errors {
            eprintln!("- {err}");
        }
        return ExitCode::FAILURE;
    }

    for w in &v.warnings {
        eprintln!("- {w}");
    }

    println!(
        "Validated {} canonical URLs, {} HTML files, {} localized pages, and the custom 404.",
        sitemap_urls.len(),
        html_files.len(),
        localized_pages.len()
    );
    ExitCode::SUCCESS
}

fn is_route_relative(url: &str) -> bool {
    !url.is_empty()
        && !url.starts_with('/')
        && !url.starts_with('#')
        && !url.starts_with("https://")
        && !url.starts_with("http://")
        && !url.starts_with("mailto:")
        && !url.starts_with("tel:")
        && !url.starts_with("data:")
}
