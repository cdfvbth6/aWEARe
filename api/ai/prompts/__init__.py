"""Prompt templates: one .md file per call, filled with str.format."""

from pathlib import Path

from models import Lang

_DIR = Path(__file__).resolve().parent
LANGUAGE_NAMES: dict[Lang, str] = {"el": "Greek, in Greek script only", "en": "English"}


def load(name: str, lang: Lang, **values: object) -> str:
    template = (_DIR / f"{name}.md").read_text(encoding="utf-8")
    return template.format(language=LANGUAGE_NAMES[lang], **values)
