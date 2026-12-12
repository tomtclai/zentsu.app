import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).with_name("register-dial-guide.py")
SITE = SCRIPT.parent.parent
spec = importlib.util.spec_from_file_location("register_dial_guide", SCRIPT)
register = importlib.util.module_from_spec(spec)
spec.loader.exec_module(register)

PAGE = "---\ntitle: x\nalternate_group: {group}\n---\n<p>x</p>\n"


@pytest.fixture
def site(tmp_path):
    for relative in ("_data/dial_guides.yml", "_data/alternates.yml", "scripts/dial-guide-groups.json"):
        target = tmp_path / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SITE / relative, target)
    return tmp_path


def page(site, lang, slug, group):
    path = site / lang / "dial" / f"{slug}.html"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(PAGE.format(group=group), encoding="utf-8")


def load_yaml(path):
    if not shutil.which("ruby"):
        pytest.skip("ruby parses the site's YAML")
    done = subprocess.run(["ruby", "-ryaml", "-rjson", "-e", "puts YAML.load_file(ARGV[0]).to_json", str(path)],
                          capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def run(site, *args):
    return register.main(["--site", str(site), "--no-validate", *args])


def test_new_group_registers_list_link_alternate_and_validator(site):
    page(site, "ko", "fasting-test", "dial-fasting-test")
    before = load_yaml(site / "_data/dial_guides.yml")
    assert run(site, "--lang", "ko", "--slug", "fasting-test", "--title", "금식: 공복에 맞아도 되나") == 0
    guides = load_yaml(site / "_data/dial_guides.yml")
    assert guides["ko"]["links"][-1] == {"url": "/ko/dial/fasting-test/", "title": "금식: 공복에 맞아도 되나"}
    assert guides["ko"]["links"][:-1] == before["ko"]["links"]
    assert guides["ja"] == before["ja"]
    alternates = load_yaml(site / "_data/alternates.yml")
    assert alternates["dial-fasting-test"] == {"ko": "/ko/dial/fasting-test/"}
    assert "dial-fasting-test" in json.loads((site / "scripts/dial-guide-groups.json").read_text())


def test_joining_an_existing_group_uses_the_hreflang_code(site):
    page(site, "es-es", "eppe-test", "dial-eppe")
    assert run(site, "--lang", "es-es", "--slug", "eppe-test", "--title", "Eppe") == 0
    alternates = load_yaml(site / "_data/alternates.yml")
    assert alternates["dial-eppe"]["es-ES"] == "/es-es/dial/eppe-test/"
    assert alternates["dial-eppe"]["ko"] == "/ko/dial/eppe/"
    assert json.loads((site / "scripts/dial-guide-groups.json").read_text()).count("dial-eppe") == 1
    guides = load_yaml(site / "_data/dial_guides.yml")
    assert guides["es-es"]["links"][-1]["url"] == "/es-es/dial/eppe-test/"


def test_second_run_changes_nothing(site, capsys):
    page(site, "pt", "new-guide", "dial-new-guide")
    assert run(site, "--lang", "pt", "--slug", "new-guide", "--title", "Guia novo") == 0
    snapshot = {p: (site / p).read_text() for p in ("_data/dial_guides.yml", "_data/alternates.yml", "scripts/dial-guide-groups.json")}
    assert run(site, "--lang", "pt", "--slug", "new-guide", "--title", "Guia novo") == 0
    assert "already registered" in capsys.readouterr().out
    assert snapshot == {p: (site / p).read_text() for p in snapshot}


def test_missing_page_and_conflicting_group_fail(site):
    assert run(site, "--lang", "ja", "--slug", "absent", "--title", "x") == 1
    page(site, "ja", "travel-two", "dial-travel")
    assert run(site, "--lang", "ja", "--slug", "travel-two", "--title", "x", "--group", "dial-storage") == 1
    assert run(site, "--lang", "ja", "--slug", "travel-two", "--title", "x") == 1


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
