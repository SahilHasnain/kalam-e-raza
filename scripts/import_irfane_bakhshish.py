#!/usr/bin/env python3
"""Import the Irfane Bakhshish OCR JSON into the app's bundled SQLite database."""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "assets" / "sharahe-kalaame-raza-roman-urdu.db"
DEFAULT_SOURCE = Path(__file__).resolve().parents[2] / "islamic-knowledge" / "content" / "books"
BOOK_SLUG = "irfane-bakhshish"
VERSE_HEADING_RE = re.compile(r"^\s*(?:شعر|شحر|شجر|معر|شرر?)")


def load_records(source_root: Path) -> tuple[dict, list[dict]]:
    catalog_path = source_root / f"{BOOK_SLUG}.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    records = []
    for item in catalog["kalams"]:
        data = json.loads((source_root / item["dataFile"]).read_text(encoding="utf-8"))
        record = next(k for k in data["kalams"] if k["kalamOrder"] == item["kalamOrder"])
        records.append(record)
    if len(records) != catalog["kalamCount"]:
        raise ValueError(f"Expected {catalog['kalamCount']} kalams, loaded {len(records)}")
    return catalog, records


def poem_text(text: str) -> str:
    lines = text.splitlines()
    if lines and VERSE_HEADING_RE.match(lines[0]):
        lines = lines[1:]
    return "\n".join(lines).strip()


def import_book(connection: sqlite3.Connection, catalog: dict, records: list[dict]) -> None:
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("BEGIN IMMEDIATE")
    try:
        existing = connection.execute("SELECT id FROM book WHERE slug = ?", (BOOK_SLUG,)).fetchone()
        if existing:
            book_id = existing[0]
            section_ids = [row[0] for row in connection.execute("SELECT id FROM section WHERE book_id = ?", (book_id,))]
            if section_ids:
                marks = ",".join("?" for _ in section_ids)
                connection.execute(f"DELETE FROM block WHERE section_id IN ({marks})", section_ids)
            connection.execute("DELETE FROM toc WHERE book_id = ?", (book_id,))
            connection.execute("DELETE FROM section WHERE book_id = ?", (book_id,))
            connection.execute("DELETE FROM page WHERE book_id = ?", (book_id,))
            connection.execute(
                "UPDATE book SET title=?, author=?, language=?, source_file=?, schema_version=?, page_count=?, front_matter_pdf_pages=?, extracted_at=? WHERE id=?",
                (catalog["title"], "Nawaz Azeemi Misbahi; Zeeshan Raza Amjadi", catalog["language"], catalog["sourceFile"], catalog["schemaVersion"], catalog["pageCount"], catalog.get("frontMatterPdfPages"), catalog["extractedAt"], book_id),
            )
        else:
            cursor = connection.execute(
                "INSERT INTO book (slug,title,author,language,source_file,schema_version,page_count,front_matter_pdf_pages,extracted_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (BOOK_SLUG, catalog["title"], "Nawaz Azeemi Misbahi; Zeeshan Raza Amjadi", catalog["language"], catalog["sourceFile"], catalog["schemaVersion"], catalog["pageCount"], catalog.get("frontMatterPdfPages"), catalog["extractedAt"]),
            )
            book_id = cursor.lastrowid

        for kalam in records:
            order = kalam["kalamOrder"]
            title = kalam.get("title_urdu") or kalam["detectedHeading"]
            cursor = connection.execute(
                "INSERT INTO section (book_id,section_no,title,start_pdf_page,end_pdf_page,start_printed_page,end_printed_page) VALUES (?,?,?,?,?,?,?)",
                (book_id, order, title, kalam["startPdfPage"], kalam["endPdfPage"], None, None),
            )
            section_id = cursor.lastrowid
            connection.execute(
                "INSERT INTO toc (book_id,section_no,title,printed_page,pdf_page) VALUES (?,?,?,?,?)",
                (book_id, order, title, None, kalam["startPdfPage"]),
            )
            sequence = 0
            for page in kalam["pages"]:
                connection.execute(
                    "INSERT OR IGNORE INTO page (book_id,pdf_page,printed_page,kind) VALUES (?,?,?,?)",
                    (book_id, page["pdfPage"], None, kalam["type"]),
                )
                for block in page["blocks"]:
                    text = block["text"].strip()
                    if not text:
                        continue
                    block_type = {
                        "kalam-heading": "heading",
                        "verse": "poem",
                        "glossary": "glossary",
                        "commentary": "explanation",
                    }[block["type"]]
                    if block_type == "poem":
                        text = poem_text(text)
                        if not text:
                            continue
                    sequence += 1
                    connection.execute(
                        "INSERT INTO block (section_id,sequence_no,block_type,pdf_page,printed_page,text) VALUES (?,?,?,?,?,?)",
                        (section_id, sequence, block_type, page["pdfPage"], None, text),
                    )

        connection.execute("INSERT INTO block_fts(block_fts) VALUES ('rebuild')")
        connection.commit()
    except BaseException:
        connection.rollback()
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=Path, default=DEFAULT_SOURCE, help="content/books directory containing the Irfane Bakhshish catalog and records")
    parser.add_argument("--database", type=Path, default=DB_PATH, help="app SQLite asset to update")
    args = parser.parse_args()
    catalog, records = load_records(args.source_root)
    args.database.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.NamedTemporaryFile(prefix="kalameraza-db-", suffix=".sqlite", dir=args.database.parent, delete=False) as temporary:
        temp_path = Path(temporary.name)
    try:
        if args.database.exists():
            source_db = sqlite3.connect(args.database)
            target_db = sqlite3.connect(temp_path)
            source_db.backup(target_db)
            source_db.close()
            target_db.close()
        connection = sqlite3.connect(temp_path)
        try:
            import_book(connection, catalog, records)
            result = connection.execute(
                "SELECT b.slug, COUNT(DISTINCT s.id), COUNT(bl.id) FROM book b LEFT JOIN section s ON s.book_id=b.id LEFT JOIN block bl ON bl.section_id=s.id WHERE b.slug=? GROUP BY b.id",
                (BOOK_SLUG,),
            ).fetchone()
            print(f"Imported {result[1]} kalams and {result[2]} content blocks for {result[0]}.")
        finally:
            connection.close()
        temp_path.replace(args.database)
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    main()
