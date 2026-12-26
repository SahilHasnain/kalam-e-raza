#!/usr/bin/env python3
"""Import the Hindi Sharahe Kalaame Raza translation into the app database.

The source export is section-aligned with the Roman Urdu Sharah in
assets/sharahe-kalaame-raza-roman-urdu.db (sections 1-25). Each section's
Hindi markdown is split into poem, glossary, and explanation blocks that match
the app's existing Sharah reader schema. Roman Urdu is not included in the
Hindi edition.
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_PATH = (
    ROOT.parent
    / "islamic-knowledge"
    / "content"
    / "exported"
    / "sharahe-kalaame-raza-roman-urdu-translation.json"
)
DB_PATH = ROOT / "assets" / "sharahe-kalaame-raza-roman-urdu.db"
BOOK_SLUG = "sharahe-kalaame-raza-hindi"
BOOK_TITLE = "Sharahe Kalaame Raza — Hindi Edition"
AUTHOR = "Al Hafiz Al Qari Ghulam Hasan Qadri"
SOURCE_BOOK_SLUG = "sharahe-kalaame-raza-roman-urdu"

GLOSS_RE = re.compile(r"^\*\*मुश्किल(?:\s+अल्फ़ाज़)?\s*:?\-?\*\*\s*$")
MAPHUM_RE = re.compile(r"^\*\*मफ़हूम\s*:?\-?\*\*\s*$")
HEAD_RE = re.compile(r"^(?:##\s+\*\*)?\((\d+)\)(?:\*\*)?\s*$")
LIST_RE = re.compile(r"^(?:[-*]\s+|\d+\s*[\).]\s*)")
DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
ARTIFACT_RE = re.compile(r"(\*\*|^##\s|\\+\s*$)", re.M)


def clean_text(line: str) -> str:
    line = re.sub(r"^#{2,}\s*", "", line.replace("**", "").strip()).strip()
    return re.sub(r"\\+\s*$", "", line).strip()


def parse_hindi_section(translation: str) -> list[dict]:
    """Parse one translated section into ordered couplets."""
    lines = [line.strip() for line in translation.splitlines() if line.strip()]
    couplets: list[dict] = []
    cur = {"poem": [], "glossary": [], "explanation": ""}
    state = "poem"
    i = 0
    while i < len(lines):
        line = lines[i]
        if HEAD_RE.match(line):
            i += 1
            continue
        if GLOSS_RE.match(line):
            state = "glossary"
            i += 1
            continue
        if MAPHUM_RE.match(line):
            state = "explanation"
            i += 1
            continue
        if state == "explanation":
            cur["explanation"] = clean_text(line)
            state = "poem"
            couplets.append(cur)
            cur = {"poem": [], "glossary": [], "explanation": ""}
            i += 1
            continue
        if state == "glossary":
            cur["glossary"].append(clean_text(LIST_RE.sub("", line)))
        else:
            cur["poem"].append(clean_text(line))
        i += 1

    # A trailing prose paragraph without a new couplet extends the last explanation.
    if cur["poem"] or cur["glossary"]:
        extra = "\n\n".join(cur["poem"] + cur["glossary"]).strip()
        if extra and couplets:
            couplets[-1]["explanation"] = (couplets[-1]["explanation"] + "\n\n" + extra).strip()
        else:
            couplets.append(cur)
    return couplets


def roman_couplets_by_explanation(rows: list[dict]) -> list[list[str]]:
    """Group Roman Urdu poem fragments by their explanation boundary."""
    groups: list[list[str]] = []
    current: list[str] = []
    for row in rows:
        if row["blockType"] == "poem":
            current.extend(line.strip() for line in row["text"].splitlines() if line.strip())
        elif row["blockType"] == "explanation":
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def load_source(db: sqlite3.Connection, path: Path) -> tuple[dict, dict[int, dict]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("format") != "book-translation-studio-translation":
        raise ValueError("Unexpected Hindi translation export format")
    sections = {int(s["sectionNo"]): s for s in data["sections"]}
    if set(sections) != set(range(1, 26)):
        raise ValueError("Expected Hindi translation for sections 1 through 25")
    for number, section in sections.items():
        if not section.get("translated") or not section.get("translation"):
            raise ValueError(f"Section {number} is not translated")
    return data, sections


def fetch_section_rows(db: sqlite3.Connection, book_slug: str, section_no: int) -> list[dict]:
    rows = db.execute(
        """SELECT b.block_type AS blockType, b.text
             FROM block b
             JOIN section s ON s.id = b.section_id
             JOIN book bk ON bk.id = s.book_id
            WHERE bk.slug = ? AND s.section_no = ?
            ORDER BY b.sequence_no""",
        (book_slug, section_no),
    ).fetchall()
    return [dict(row) for row in rows]


def fetch_section_metadata(db: sqlite3.Connection, book_slug: str) -> dict[int, dict]:
    rows = db.execute(
        """SELECT s.section_no AS sectionNo,
                  s.title,
                  s.start_pdf_page AS startPdfPage,
                  s.end_pdf_page AS endPdfPage,
                  s.start_printed_page AS startPrintedPage,
                  s.end_printed_page AS endPrintedPage
             FROM section s
             JOIN book bk ON bk.id = s.book_id
            WHERE bk.slug = ?""",
        (book_slug,),
    ).fetchall()
    return {int(row["sectionNo"]): dict(row) for row in rows}


def build_blocks(translation: str, roman_rows: list[dict]) -> list[tuple[str, str]]:
    couplets = parse_hindi_section(translation)
    roman_by_couplet = roman_couplets_by_explanation(roman_rows)
    if len(couplets) != len(roman_by_couplet):
        raise ValueError(
            f"Hindi couplet count ({len(couplets)}) does not match Roman Urdu "
            f"explanation count ({len(roman_by_couplet)})"
        )

    blocks: list[tuple[str, str]] = [("heading", f"({len(couplets)})")]
    for index, couplet in enumerate(couplets):
        if not couplet["poem"] or not couplet["explanation"]:
            raise ValueError(f"Couplet {index + 1} is missing poem lines or explanation")
        for line in couplet["poem"]:
            blocks.append(("poem", line))
        if couplet["glossary"]:
            blocks.append(("glossary", "मुश्किल अल्फ़ाज़"))
            blocks.append(("glossary_item", "\n".join(couplet["glossary"])))
        blocks.append(("explanation", couplet["explanation"]))
    return blocks


def validate(db: sqlite3.Connection, sections: dict[int, dict]) -> None:
    source_honorifics = sum(s["translation"].count("ﷺ") for s in sections.values())
    stored = db.execute(
        """SELECT b.text FROM block b
             JOIN section s ON s.id = b.section_id
             JOIN book bk ON bk.id = s.book_id
            WHERE bk.slug = ?""",
        (BOOK_SLUG,),
    ).fetchall()
    combined = "\n".join(row["text"] for row in stored)
    roman_context = db.execute(
        """SELECT COUNT(*) FROM block b
             JOIN section s ON s.id = b.section_id
             JOIN book bk ON bk.id = s.book_id
            WHERE bk.slug = ? AND b.block_type = 'poem_ro'""",
        (BOOK_SLUG,),
    ).fetchone()[0]
    if roman_context:
        raise ValueError("Hindi edition must not contain Roman Urdu context blocks")
    if combined.count("ﷺ") != source_honorifics:
        raise ValueError(
            f"Prophet honorific mismatch: source {source_honorifics}, stored {combined.count('ﷺ')}"
        )
    if ARTIFACT_RE.search(combined):
        raise ValueError("Markdown or PDF line-continuation artifacts remain in Hindi blocks")
    for number in range(1, 26):
        dev = db.execute(
            """SELECT COUNT(*) FROM block b
                 JOIN section s ON s.id = b.section_id
                 JOIN book bk ON bk.id = s.book_id
                WHERE bk.slug = ? AND s.section_no = ?
                  AND b.text GLOB '*[ऀ-ॿ]*'""",
            (BOOK_SLUG, number),
        ).fetchone()[0]
        if dev == 0:
            raise ValueError(f"Section {number} has no Devanagari content")
        hindi_expl = db.execute(
            """SELECT COUNT(*) FROM block b
                 JOIN section s ON s.id = b.section_id
                 JOIN book bk ON bk.id = s.book_id
                WHERE bk.slug = ? AND s.section_no = ? AND b.block_type = 'explanation'""",
            (BOOK_SLUG, number),
        ).fetchone()[0]
        roman_expl = db.execute(
            """SELECT COUNT(*) FROM block b
                 JOIN section s ON s.id = b.section_id
                 JOIN book bk ON bk.id = s.book_id
                WHERE bk.slug = ? AND s.section_no = ? AND b.block_type = 'explanation'""",
            (SOURCE_BOOK_SLUG, number),
        ).fetchone()[0]
        if hindi_expl != roman_expl:
            raise ValueError(f"Section {number} explanation count mismatch: {hindi_expl} vs {roman_expl}")


def import_book(db: sqlite3.Connection, sections: dict[int, dict], source_meta: dict) -> tuple[int, int]:
    old = db.execute("SELECT id FROM book WHERE slug = ?", (BOOK_SLUG,)).fetchone()
    if old:
        bid = old[0]
        sids = [row[0] for row in db.execute("SELECT id FROM section WHERE book_id = ?", (bid,))]
        if sids:
            marks = ",".join("?" for _ in sids)
            db.execute(f"DELETE FROM block WHERE section_id IN ({marks})", sids)
        db.execute("DELETE FROM toc WHERE book_id = ?", (bid,))
        db.execute("DELETE FROM section WHERE book_id = ?", (bid,))
        db.execute("DELETE FROM page WHERE book_id = ?", (bid,))
        db.execute("DELETE FROM book WHERE id = ?", (bid,))

    cursor = db.execute(
        """INSERT INTO book(slug, title, author, language, source_file, schema_version,
                            page_count, front_matter_pdf_pages, extracted_at)
           VALUES(?,?,?,?,?,?,?,?,?)""",
        (BOOK_SLUG, BOOK_TITLE, AUTHOR, "Hindi", SOURCE_PATH.name, 2, 25, 0, None),
    )
    bid = cursor.lastrowid
    total_blocks = 0
    for number in range(1, 26):
        meta = source_meta[number]
        couplets = parse_hindi_section(sections[number]["translation"])
        title = couplets[0]["poem"][0]
        sec = db.execute(
            """INSERT INTO section(book_id, section_no, title, start_pdf_page, end_pdf_page,
                                   start_printed_page, end_printed_page)
               VALUES(?,?,?,?,?,?,?)""",
            (
                bid,
                number,
                title,
                meta["startPdfPage"],
                meta["endPdfPage"],
                meta["startPrintedPage"],
                meta["endPrintedPage"],
            ),
        )
        sid = sec.lastrowid
        db.execute(
            "INSERT INTO toc(book_id, section_no, title, printed_page, pdf_page) VALUES(?,?,?,?,?)",
            (bid, number, title, meta["startPrintedPage"], meta["startPdfPage"]),
        )
        blocks = build_blocks(
            sections[number]["translation"],
            fetch_section_rows(db, SOURCE_BOOK_SLUG, number),
        )
        for seq, (kind, text) in enumerate(blocks, 1):
            db.execute(
                """INSERT INTO block(section_id, sequence_no, block_type, pdf_page, printed_page, text)
                   VALUES(?,?,?,?,?,?)""",
                (sid, seq, kind, meta["startPdfPage"], meta["startPrintedPage"], text),
            )
        total_blocks += len(blocks)
    db.execute("INSERT INTO block_fts(block_fts) VALUES('rebuild')")
    return 25, total_blocks


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE_PATH)
    parser.add_argument("--database", type=Path, default=DB_PATH)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if not args.source.exists():
        raise FileNotFoundError(f"Hindi translation source not found: {args.source}")
    if not args.database.exists():
        raise FileNotFoundError(f"App database not found: {args.database}")

    with tempfile.NamedTemporaryFile(prefix="sharah-hi-", suffix=".db", dir=args.database.parent, delete=False) as handle:
        temp = Path(handle.name)
    try:
        shutil_backup(args.database, temp)
        db = sqlite3.connect(temp)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE")
            _, sections = load_source(db, args.source)
            source_meta = fetch_section_metadata(db, SOURCE_BOOK_SLUG)
            if set(source_meta) != set(range(1, 26)):
                raise ValueError("Roman Urdu source database must contain sections 1 through 25")
            count, blocks = import_book(db, sections, source_meta)
            validate(db, sections)
            db.commit()
            for number in range(1, 26):
                print(f"Section {number:02}: {len(parse_hindi_section(sections[number]['translation']))} couplets")
            print(f"Prepared Hindi sharah: {count} sections, {blocks} blocks.")
            if args.dry_run:
                db.rollback()
        finally:
            db.close()
        if args.dry_run:
            print("Dry run complete; database unchanged.")
        else:
            temp.replace(args.database)
    finally:
        temp.unlink(missing_ok=True)


def shutil_backup(source: Path, target: Path) -> None:
    src = sqlite3.connect(source)
    dst = sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()


if __name__ == "__main__":
    main()
