"""Generate src/data/verseReferences.ts from the exported Quran and Hadith link JSON files.

Usage:
    python scripts/sync_verse_references.py \
        --quran ~/Downloads/naghmat-e-raza-quran-links.json \
        --hadith ~/Downloads/naghmat-e-raza-hadith-links.json

Hadith Arabic is enriched with the vocalized with_araab column from hadees_content.db
(the link tool exports without_araab). Hadith translations contain export separator
characters (∞, €, α); those become spaces here so words stay separate, and footnote
markers (۱؎, ۲؎, ...) are rendered as clean superscripts (¹, ², ...).
"""

import argparse
import collections
import json
import re
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src" / "data" / "verseReferences.ts"
DOWNLOADS = Path.home() / "Downloads"
DEFAULT_QURAN = DOWNLOADS / "naghmat-e-raza-quran-links.json"
DEFAULT_HADITH = DOWNLOADS / "naghmat-e-raza-hadith-links.json"
DEFAULT_HADITH_DB = ROOT.parent / "islamic-knowledge" / "db" / "hadees_content.db"

QURAN_FIELDS = (
    "ayatId",
    "surahId",
    "ayatNumber",
    "quranReference",
    "surahRoman",
    "surahName",
    "arabicText",
    "englishTranslation",
    "translationSource",
)
HADITH_FIELDS = (
    "hadithId",
    "hadithNo",
    "bookName",
    "volumeNumber",
    "chapterName",
    "arabic",
    "translation",
    "sourceDatabase",
)


SUPERSCRIPT_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹", "⁰¹²³⁴⁵⁶⁷⁸⁹")


def clean_hadith_text(text: str) -> str:
    # These export markers wrap honorifics and footnotes; replace with spaces so
    # adjacent words never run together, then format ۱؎ as a superscript ¹.
    text = text.replace("∞", " ").replace("€", " ").replace("α", " ").replace("\uf020", " ")
    text = re.sub(
        r"([۰-۹])\s*؎\s*",
        lambda match: match.group(1).translate(SUPERSCRIPT_DIGITS) + " ",
        text,
    )
    return re.sub(r"\s+", " ", text).strip()


def load_vocalized_arabic(db_path: Path) -> dict[int, str]:
    with sqlite3.connect(db_path) as db:
        return {
            int(row_id): text
            for row_id, text in db.execute("SELECT rowid, with_araab FROM hadith")
            if text
        }


def load_links(
    path: Path,
    fields: tuple[str, ...],
    key: str,
    vocalized_arabic: dict[int, str] | None = None,
) -> tuple[dict[str, list[dict]], int]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(rows, list) or not rows:
        raise ValueError(f"Expected a non-empty link list in {path}")
    grouped: dict[str, list[dict]] = collections.defaultdict(list)
    seen: dict[str, set[int]] = collections.defaultdict(set)
    enriched = 0
    for row in rows:
        verse_key = f"{row['kalamId']}:{int(row['kalamVerseNo'])}"
        item = {field: row.get(field, "") for field in fields}
        if vocalized_arabic and "arabic" in item:
            hadith_id = item["hadithId"]
            if hadith_id in vocalized_arabic:
                item["arabic"] = vocalized_arabic[hadith_id]
                enriched += 1
        for field in ("arabic", "translation", "bookName", "chapterName"):
            if field in item:
                item[field] = clean_hadith_text(item[field])
        identifier = item[key]
        if not isinstance(identifier, str):
            if identifier in seen[verse_key]:
                continue
            seen[verse_key].add(identifier)
        grouped[verse_key].append(item)
    return grouped, enriched


def serialize_map(name: str, grouped: dict[str, list[dict]], type_name: str) -> str:
    lines = [f"const {name}: Record<string, {type_name}[]> = {{"]
    for verse_key in sorted(grouped, key=lambda k: (k.rsplit(":", 1)[0], int(k.rsplit(":", 1)[1]))):
        encoded = json.dumps(grouped[verse_key], ensure_ascii=False, separators=(", ", ": "))
        lines.append(f'  "{verse_key}": {encoded},')
    lines.append("};")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quran", type=Path, default=DEFAULT_QURAN)
    parser.add_argument("--hadith", type=Path, default=DEFAULT_HADITH)
    parser.add_argument("--hadith-db", type=Path, default=DEFAULT_HADITH_DB)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    quran, _ = load_links(args.quran, QURAN_FIELDS, "ayatId")
    vocalized = load_vocalized_arabic(args.hadith_db) if args.hadith_db.is_file() else {}
    hadith, enriched = load_links(args.hadith, HADITH_FIELDS, "hadithId", vocalized)

    header = """/** Verse-level Quran ayat and Hadith links curated for Naghmat-e-Raza. */

export type QuranVerseLink = {
  ayatId: number;
  surahId: number;
  ayatNumber: number;
  quranReference: string;
  surahRoman: string;
  surahName: string;
  arabicText: string;
  englishTranslation: string;
  translationSource: string;
};

export type HadithVerseLink = {
  hadithId: number;
  hadithNo: number;
  bookName: string;
  volumeNumber: string;
  chapterName: string;
  arabic: string;
  translation: string;
  sourceDatabase: string;
};

export type VerseReferences = {
  quran: QuranVerseLink[];
  hadith: HadithVerseLink[];
};
"""
    footer = """
export function hasVerseReferences(kalamId: string, verseNo: number): boolean {
  const key = `${kalamId}:${verseNo}`;
  return Boolean(QURAN_LINKS[key]?.length || HADITH_LINKS[key]?.length);
}

export function getVerseReferences(kalamId: string, verseNo: number): VerseReferences {
  const key = `${kalamId}:${verseNo}`;
  return {
    quran: QURAN_LINKS[key] ?? [],
    hadith: HADITH_LINKS[key] ?? [],
  };
}
"""
    content = "\n".join([
        header,
        serialize_map("QURAN_LINKS", quran, "QuranVerseLink"),
        "",
        serialize_map("HADITH_LINKS", hadith, "HadithVerseLink"),
        footer,
    ])
    args.output.write_text(content, encoding="utf-8")
    print(f"Wrote {args.output}: {sum(len(v) for v in quran.values())} Quran links, "
          f"{sum(len(v) for v in hadith.values())} Hadith links "
          f"({enriched} with vocalized Arabic from hadees_content.db)")


if __name__ == "__main__":
    main()
