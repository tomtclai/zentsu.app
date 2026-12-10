#!/usr/bin/env python3
"""Register a new Dial guide page in the site data, then validate the site.

Adds the page to its language's guide list in _data/dial_guides.yml (appended
last), to its hreflang group in _data/alternates.yml (a new group goes at the
end of the file), and a new group to dialGuideGroups in
scripts/validate-site.mjs. Edits are text insertions in the files' existing
style, and an entry already present is left alone. Then it runs `npm run build`
and `npm run validate:site` and exits non-zero when either fails.

The group defaults to the page's `alternate_group` front matter, else
dial-<slug>. The CHANGELOG entry stays with the author of the page.

Usage: register-dial-guide.py --lang zh-hant --slug injection-time --title 打針時間與飯前飯後
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
GUIDES = Path("_data/dial_guides.yml")
ALTERNATES = Path("_data/alternates.yml")
VALIDATOR = Path("scripts/validate-site.mjs")
HREFLANG = {"es-es": "es-ES"}
GUIDE_LANGS = ("ja", "ko", "zh-hant", "pt", "es-es", "en")


class RegisterError(Exception):
    pass


def yaml_scalar(text: str) -> str:
    plain = re.fullmatch(r"[^\s\-?:,\[\]{}#&*!|>'\"%@`][^#]*?", text) and ": " not in text and not text.endswith(":")
    return text if plain else "'" + text.replace("'", "''") + "'"


def front_matter_group(page: Path) -> str | None:
    match = re.match(r"---\n(.*?)\n---", page.read_text(encoding="utf-8"), re.S)
    if not match:
        return None
    group = re.search(r"^alternate_group:\s*(\S+)\s*$", match.group(1), re.M)
    return group.group(1).strip("'\"") if group else None


def top_level_block(lines: list[str], key: str) -> tuple[int, int]:
    start = next((i for i, line in enumerate(lines) if line.rstrip() == f"{key}:"), None)
    if start is None:
        raise RegisterError(f"no top-level `{key}:` block")
    end = next((i for i in range(start + 1, len(lines)) if lines[i] and not lines[i].startswith((" ", "#"))), len(lines))
    while end > start + 1 and not lines[end - 1].strip():
        end -= 1
    return start, end


def add_guide_link(text: str, lang: str, url: str, title: str) -> tuple[str, bool]:
    lines = text.split("\n")
    start, end = top_level_block(lines, lang)
    block = lines[start:end]
    if any(line.strip() == f"- url: {url}" for line in block):
        return text, False
    entry = [f"    - url: {url}", f"      title: {yaml_scalar(title)}"]
    links = next((i for i in range(start, end) if lines[i].rstrip() == "  links:"), None)
    if links is None:
        lines[end:end] = ["  links:", *entry]
    else:
        last = links
        for i in range(links + 1, end):
            if lines[i].startswith("    "):
                last = i
            elif lines[i].strip():
                break
        lines[last + 1:last + 1] = entry
    return "\n".join(lines), True


def add_alternate(text: str, group: str, hreflang: str, url: str) -> tuple[str, bool]:
    lines = text.rstrip("\n").split("\n")
    try:
        start, end = top_level_block(lines, group)
    except RegisterError:
        return "\n".join(lines) + f"\n\n{group}:\n  {hreflang}: {url}\n", True
    for line in lines[start + 1:end]:
        match = re.match(rf"\s+{re.escape(hreflang)}:\s*(\S+)", line)
        if match:
            if match.group(1) != url:
                raise RegisterError(f"{group} already maps {hreflang} to {match.group(1)}")
            return text, False
    lines[end:end] = [f"  {hreflang}: {url}"]
    return "\n".join(lines) + "\n", True


def add_validator_group(text: str, group: str) -> tuple[str, bool]:
    match = re.search(r"const dialGuideGroups = \[\n(.*?)\n\];", text, re.S)
    if not match:
        raise RegisterError("scripts/validate-site.mjs has no `const dialGuideGroups = [` array")
    if f"'{group}'" in match.group(1):
        return text, False
    insert_at = match.end(1)
    return text[:insert_at] + f"\n  '{group}'," + text[insert_at:], True


def run(command: list[str], site: Path) -> None:
    env = dict(os.environ, LC_ALL="en_US.UTF-8", LANG="en_US.UTF-8")
    done = subprocess.run(command, cwd=site, capture_output=True, text=True, env=env)
    if done.returncode != 0:
        tail = "\n".join((done.stdout + done.stderr).strip().splitlines()[-30:])
        raise RegisterError(f"`{' '.join(command)}` exit {done.returncode}:\n{tail}")


def register(site: Path, lang: str, slug: str, title: str, group: str | None) -> list[str]:
    page = site / "dial" / f"{slug}.html" if lang == "en" else site / lang / "dial" / f"{slug}.html"
    if not page.exists():
        raise RegisterError(f"no page at {page.relative_to(site)}")
    page_group = front_matter_group(page)
    if group and page_group and group != page_group:
        raise RegisterError(f"--group {group} differs from the page's alternate_group {page_group}")
    group = group or page_group or f"dial-{slug}"
    url = f"/{lang}/dial/{slug}/" if lang != "en" else f"/dial/{slug}/"
    changed = []
    for path, edit in (
        (GUIDES, lambda text: add_guide_link(text, lang, url, title)),
        (ALTERNATES, lambda text: add_alternate(text, group, HREFLANG.get(lang, lang), url)),
        (VALIDATOR, lambda text: add_validator_group(text, group)),
    ):
        target = site / path
        updated, did = edit(target.read_text(encoding="utf-8"))
        if did:
            target.write_text(updated, encoding="utf-8")
            changed.append(str(path))
    return changed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--lang", required=True, choices=GUIDE_LANGS)
    parser.add_argument("--slug", required=True, help="file name of <lang>/dial/<slug>.html without .html")
    parser.add_argument("--title", required=True, help="the guide-list link text, in the page's language")
    parser.add_argument("--group", help="hreflang group (default: the page's alternate_group)")
    parser.add_argument("--site", type=Path, default=SITE, help="site checkout (default: this script's repo)")
    parser.add_argument("--no-validate", action="store_true", help="skip npm run build and npm run validate:site")
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", args.slug):
        print(f"slug must be lowercase words joined by hyphens: {args.slug}", file=sys.stderr)
        return 2
    try:
        changed = register(args.site, args.lang, args.slug, args.title.strip(), args.group)
        print("changed: " + (", ".join(changed) if changed else "nothing, already registered"))
        if not args.no_validate:
            run(["npm", "run", "build"], args.site)
            run(["npm", "run", "validate:site"], args.site)
            print("npm run build and validate:site passed")
    except RegisterError as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
