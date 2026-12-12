use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};

const HELP: &str =
    "Build from the site root with rustc --edition=2024 -O scripts/dial-today.rs -o /tmp/dial-today
/tmp/dial-today INPUT [LANG ...]
/tmp/dial-today --check [LANG ...]

LANG defaults to en. For each site language, supply INPUT/{dark,light}/LANG.png
or its App Store locale name (en-US.png for en). Both must be full 1320x2868
Today screenshots with a red chart. Requires ffmpeg, cwebp and avifenc.
--check only reads assets/dial-web-today-arc-LANG[-light].{webp,avif}.";

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn locale(lang: &str) -> &str {
    match lang {
        "ar" => "ar-SA",
        "de" => "de-DE",
        "en" => "en-US",
        "es" => "es-MX",
        "es-es" => "es-ES",
        "fr" => "fr-FR",
        "nl" => "nl-NL",
        "pt" => "pt-BR",
        "zh" => "zh-Hans",
        "zh-hant" => "zh-Hant",
        _ => lang,
    }
}

fn inspect(path: &Path, light: bool) -> Result<()> {
    let (w, h) = if path.extension().is_some_and(|e| e == "webp") {
        (900, 1956)
    } else {
        (1320, 2868)
    };
    let output = Command::new("ffmpeg")
        .args(["-v", "error", "-i"])
        .arg(path)
        .args([
            "-frames:v",
            "1",
            "-c:v",
            "ppm",
            "-pix_fmt",
            "rgb24",
            "-f",
            "image2pipe",
            "-",
        ])
        .output()?;
    let name = path.display();
    if !output.status.success() {
        return Err(format!("{name}: {}", String::from_utf8_lossy(&output.stderr)).into());
    }
    let rgb = output
        .stdout
        .strip_prefix(format!("P6\n{w} {h}\n255\n").as_bytes())
        .filter(|b| b.len() == 3 * w * h)
        .ok_or_else(|| format!("{name}: expected {w}x{h} RGB"))?;
    let top = &rgb[..3 * w * (h / 10)];
    let bright = top.iter().filter(|&&v| v >= 128).count() > top.len() / 2;
    if bright != light {
        return Err(format!("{name}: unexpected appearance").into());
    }
    let chart = &rgb[3 * w * (h * 70 / 100)..3 * w * (h * 88 / 100)];
    let (mut red, mut teal) = (0, 0);
    for p in chart.chunks_exact(3) {
        let (r, g, b) = (p[0] as i16, p[1] as i16, p[2] as i16);
        if r - g > 32 && r - b > 18 {
            red += 1
        }
        if g - r > 32 && b - r > 24 {
            teal += 1
        }
    }
    let minimum = w * h / 2000;
    println!("{name}  {w}x{h}  red={red} teal={teal}");
    if red < minimum || red <= teal {
        return Err(format!(
            "{name}: expected at least {minimum} red chart pixels and more red than teal"
        )
        .into());
    }
    Ok(())
}

fn encode(src: &Path, out: &Path) -> Result<()> {
    let status = if out.extension().is_some_and(|e| e == "webp") {
        Command::new("cwebp")
            .args(["-quiet", "-resize", "900", "0", "-q", "90"])
            .arg(src)
            .arg("-o")
            .arg(out)
            .status()?
    } else {
        Command::new("avifenc")
            .args(["-j", "3", "-s", "7", "-q", "66", "-y", "444"])
            .arg(src)
            .arg(out)
            .status()?
    };
    if !status.success() {
        return Err(format!("Encoding failed for {}", out.display()).into());
    }
    Ok(())
}

fn main() -> Result<()> {
    let mut args = env::args().skip(1);
    let input = args.next().ok_or(HELP)?;
    if matches!(input.as_str(), "-h" | "--help") {
        println!("{HELP}");
        return Ok(());
    }
    let check = input == "--check";
    let mut langs: Vec<_> = args.collect();
    if langs.is_empty() {
        langs.push("en".to_owned())
    }
    langs.sort();
    langs.dedup();
    let mut jobs = Vec::new();
    for lang in langs {
        if lang.is_empty() || !lang.bytes().all(|c| c.is_ascii_lowercase() || c == b'-') {
            return Err(format!("Invalid site language {lang}").into());
        }
        for (mode, suffix) in [("dark", ""), ("light", "-light")] {
            let light = mode == "light";
            let dir = Path::new(&input).join(mode);
            let mut src = dir.join(format!("{lang}.png"));
            if !check {
                if !src.is_file() {
                    src = dir.join(format!("{}.png", locale(&lang)))
                }
                inspect(&src, light)?;
            }
            for ext in ["webp", "avif"] {
                let file = PathBuf::from(format!("assets/dial-web-today-arc-{lang}{suffix}.{ext}"));
                if check {
                    inspect(&file, light)?
                } else {
                    jobs.push((src.clone(), file, light))
                }
            }
        }
    }
    if check {
        return Ok(());
    }
    let stage = Path::new("assets").join(format!(".dial-today-{}", std::process::id()));
    fs::create_dir(&stage)?;
    let result = (|| -> Result<()> {
        for (src, out, light) in &jobs {
            let tmp = stage.join(out.file_name().unwrap());
            encode(src, &tmp)?;
            inspect(&tmp, *light)?;
        }
        for (_, out, _) in jobs {
            fs::rename(stage.join(out.file_name().unwrap()), out)?;
        }
        Ok(())
    })();
    fs::remove_dir_all(stage)?;
    result
}
