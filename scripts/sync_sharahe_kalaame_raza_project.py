#!/usr/bin/env python3
"""Sync the completed Sharahe Kalaame Raza English project into the app."""
from __future__ import annotations
import argparse, json, re, sqlite3, tempfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = ROOT.parent / "islamic-knowledge" / "publishing" / "sharahe-kalaame-raza-english"
DB_PATH = ROOT / "assets" / "sharahe-kalaame-raza-roman-urdu.db"
BOOK_SLUG = "sharahe-kalaame-raza-english"
BOOK_TITLE = "Sharahe Kalaame Raza — English Edition"
AUTHOR = "Al Hafiz Al Qari Ghulam Hasan Qadri"
SEC_RE = re.compile(r"^# Section (\d+)\s+[—-]\s*(.+?)\s*$", re.M)
PAGE_RE = re.compile(r"^## Printed page (\d+)\s*$", re.M)
KALAM_RE = re.compile(r"^### Kalam(?:\s+—.*)?\s*$", re.I)
BOLD_RE = re.compile(r"^\*\*(.+?)\*\*\s*$")

@dataclass
class Block:
    kind: str
    text: str
    printed_page: int

@dataclass
class Section:
    number: int
    title: str
    source: dict
    blocks: list[Block]
    verses: list[list[str]]
    roman_lines: list[str]

def clean_fragment(text: str) -> str:
    text = re.split(r"(?im)^\s*(?:mu+sh?k?il|mu+shk?il)\s+alfaaz?\s*:?\s*$", text, maxsplit=1)[0]
    return " ".join(x.strip() for x in text.splitlines() if x.strip()).strip()

def recover_roman_lines(fragments: list[str], stanza_count: int) -> list[str]:
    fragments = [clean_fragment(x) for x in fragments]
    fragments = [x for x in fragments if x]
    line_count = stanza_count * 2
    if len(fragments) < line_count:
        raise ValueError(f"Not enough Roman Urdu blocks ({len(fragments)}) for {line_count} lines")
    lens = [len(x) for x in fragments]
    target = sum(lens) / line_count
    n = len(fragments)
    inf = float("inf")
    dp = [[inf] * (n + 1) for _ in range(line_count + 1)]
    prev = [[-1] * (n + 1) for _ in range(line_count + 1)]
    dp[0][0] = 0.0
    for used in range(1, line_count + 1):
        for end in range(used, n - (line_count - used) + 1):
            for start in range(max(used - 1, end - 8), end):
                if dp[used - 1][start] == inf:
                    continue
                size = sum(lens[start:end]) + end - start - 1
                cost = ((size - target) / max(target, 1)) ** 2
                if size < target * 0.28:
                    cost += 3
                if end - start > 1 and lens[end - 1] < 5:
                    cost += 0.15
                if dp[used - 1][start] + cost < dp[used][end]:
                    dp[used][end] = dp[used - 1][start] + cost
                    prev[used][end] = start
    if prev[line_count][n] < 0:
        raise ValueError("Could not recover Roman Urdu line boundaries")
    spans = []
    end = n
    for used in range(line_count, 0, -1):
        start = prev[used][end]
        if start < 0:
            raise ValueError("Invalid Roman Urdu line reconstruction")
        spans.append((start, end)); end = start
    spans.reverse()
    return [" ".join(fragments[a:b]) for a, b in spans]

def parse_project(root: Path) -> tuple[dict, dict[int, Section]]:
    manifest = json.loads((root / "source/roman-urdu/manifest.json").read_text(encoding="utf-8"))
    manuscripts = {}
    for path in sorted((root / "manuscript").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        hits = list(SEC_RE.finditer(text))
        for i, hit in enumerate(hits):
            stop = hits[i + 1].start() if i + 1 < len(hits) else len(text)
            manuscripts[int(hit.group(1))] = (hit.group(2), text[hit.end():stop])
    sources = {}
    for row in manifest["sections"]:
        sources[row["sectionNo"]] = json.loads((root / "source/roman-urdu" / row["file"]).read_text(encoding="utf-8"))
    if len(manuscripts) != 25 or len(sources) != 25:
        raise ValueError("Expected all 25 English and Roman Urdu sections")

    result = {}
    for number in range(1, 26):
        title, body = manuscripts[number]
        pages = list(PAGE_RE.finditer(body))
        blocks, verses = [], []
        for pi, page in enumerate(pages):
            printed = int(page.group(1))
            end = pages[pi + 1].start() if pi + 1 < len(pages) else len(body)
            page_start = body[:page.start()] if pi == 0 else ""
            lines = (page_start + body[page.end():end]).splitlines()
            i = 0
            while i < len(lines):
                line = lines[i].strip()
                if KALAM_RE.match(line):
                    i += 1; verse = []
                    while i < len(lines):
                        value = lines[i].strip()
                        if KALAM_RE.match(value) or BOLD_RE.match(value) or value.startswith("## Printed page ") or value.startswith("# Section "):
                            break
                        if value: verse.append(value)
                        i += 1
                    if not verse: raise ValueError(f"Empty poem in section {number}, page {printed}")
                    verses.append(verse); blocks.append(Block("poem", "\n".join(verse), printed)); continue
                bold = BOLD_RE.match(line)
                if bold:
                    label = bold.group(1).strip(); i += 1; content = []
                    while i < len(lines):
                        value = lines[i].strip()
                        if KALAM_RE.match(value) or BOLD_RE.match(value) or value.startswith("## Printed page ") or value.startswith("# Section "):
                            break
                        if value: content.append(value)
                        i += 1
                    if label.lower() == "difficult words":
                        blocks.append(Block("glossary", "Difficult words:", printed))
                        entries = [x[2:].strip() for x in content if x.startswith("- ")]
                        if entries: blocks.append(Block("glossary_item", "\n".join(entries), printed))
                    else:
                        text = "\n".join(content).strip()
                        if label.lower() != "meaning": text = f"{label}:\n{text}"
                        if text: blocks.append(Block("explanation", text, printed))
                    continue
                i += 1
        if not verses: raise ValueError(f"Section {number} has no translated poem stanzas")
        fragments = [clean_fragment(b["text"]) for b in sources[number]["blocks"] if b["block_type"] == "poem"]
        roman_lines = recover_roman_lines(fragments, len(verses))
        paired_blocks = []
        verse_index = 0
        for block in blocks:
            paired_blocks.append(block)
            if block.kind == "poem":
                roman_couplet = roman_lines[verse_index * 2:verse_index * 2 + 2]
                if len(roman_couplet) != 2:
                    raise ValueError(f"Section {number}: missing Roman Urdu match for verse {verse_index + 1}")
                paired_blocks.append(Block("poem_ro", "\n".join(roman_couplet), block.printed_page))
                verse_index += 1
        if verse_index != len(verses):
            raise ValueError(f"Section {number}: English/Roman Urdu verse counts do not match")
        result[number] = Section(number, title, sources[number], paired_blocks, verses, roman_lines)
    return manifest, result

def section_map() -> dict[int, str]:
    text = (ROOT / "src/data/sharaheKalam.ts").read_text(encoding="utf-8")
    return {int(n): value for n, value in re.findall(r'\s(\d+):\s*"([^"]+)"', text)}

def ts(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)

def write_translations(sections: dict[int, Section], mapping: dict[int, str]) -> None:
    directory = ROOT / "src/data/sharah-project"
    directory.mkdir(parents=True, exist_ok=True)
    for batch in range(5):
        first, last = batch * 5 + 1, batch * 5 + 5
        lines = ['import type { Kalam } from "@/src/types";', '', 'export const translations: Record<string, Pick<Kalam, "titleRo" | "titleEn" | "versesRo" | "versesEn">> = {']
        for number in range(first, last + 1):
            section = sections[number]
            lines += [f'  {ts(mapping[number])}: {{', f'    titleRo: {ts(section.roman_lines[0])},', f'    titleEn: {ts(section.verses[0][0])},', '    versesRo: [']
            for i in range(len(section.verses)):
                lines.append(f'      {{ m1: {ts(section.roman_lines[2*i])}, m2: {ts(section.roman_lines[2*i+1])} }},')
            lines += ['    ],', '    versesEn: [']
            for verse in section.verses:
                lines.append(f'      {{ m1: {ts(verse[0])}, m2: {ts("\n".join(verse[1:]))} }},')
            lines += ['    ],', '  },']
        lines += ['};', '']
        (directory / f"sections-{first:02d}-{last:02d}.ts").write_text("\n".join(lines), encoding="utf-8")
    imports = [f'import {{ translations as group{i} }} from "@/src/data/sharah-project/sections-{i*5-4:02d}-{i*5:02d}";' for i in range(1, 6)]
    lines = ['import type { Kalam } from "@/src/types";', *imports, '', 'export const sharahProjectTranslations: Record<string, Partial<Kalam>> = {', *[f'  ...group{i},' for i in range(1,6)], '};', '']
    (ROOT / "src/data/sharahProjectTranslations.ts").write_text("\n".join(lines), encoding="utf-8")

def update_kalam_index() -> None:
    path = ROOT / "src/data/index.ts"
    text = path.read_text(encoding="utf-8")
    imp = 'import { sharahProjectTranslations } from "@/src/data/sharahProjectTranslations";\n'
    if imp not in text:
        text = text.replace('import type { Kalam, KalamCategory } from "@/src/types";\n', 'import type { Kalam, KalamCategory } from "@/src/types";\n' + imp)
    old = '''export const kalams = rawKalams.map((kalam) => ({
  ...kalam,
  category: kalam.category ?? categoryByKalamId[kalam.id],
}));'''
    new = '''export const kalams = rawKalams.map((kalam) => ({
  ...kalam,
  ...sharahProjectTranslations[kalam.id],
  category: kalam.category ?? categoryByKalamId[kalam.id],
}));'''
    if new not in text:
        if old not in text: raise ValueError("Kalam export overlay point not found")
        text = text.replace(old, new)
    path.write_text(text, encoding="utf-8")

def import_book(manifest: dict, sections: dict[int, Section], database: Path) -> tuple[int, int]:
    with tempfile.NamedTemporaryFile(prefix="sharah-en-", suffix=".db", dir=database.parent, delete=False) as handle:
        temp = Path(handle.name)
    try:
        source_db = sqlite3.connect(database)
        target_db = sqlite3.connect(temp)
        try:
            source_db.backup(target_db)
        finally:
            target_db.close()
            source_db.close()
        db = sqlite3.connect(temp)
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE")
            old = db.execute("SELECT id FROM book WHERE slug=?", (BOOK_SLUG,)).fetchone()
            if old:
                bid = old[0]
                sids = [x[0] for x in db.execute("SELECT id FROM section WHERE book_id=?", (bid,))]
                if sids:
                    marks = ",".join("?" for _ in sids)
                    db.execute(f"DELETE FROM block WHERE section_id IN ({marks})", sids)
                db.execute("DELETE FROM toc WHERE book_id=?", (bid,))
                db.execute("DELETE FROM section WHERE book_id=?", (bid,))
                db.execute("DELETE FROM page WHERE book_id=?", (bid,))
                db.execute("DELETE FROM book WHERE id=?", (bid,))
            cursor = db.execute("INSERT INTO book(slug,title,author,language,source_file,schema_version,page_count,front_matter_pdf_pages,extracted_at) VALUES(?,?,?,?,?,?,?,?,?)", (BOOK_SLUG, BOOK_TITLE, AUTHOR, "English", None, 1, None, None, None))
            bid = cursor.lastrowid
            for number in range(1, 26):
                section = sections[number]
                cur = db.execute("INSERT INTO section(book_id,section_no,title,start_pdf_page,end_pdf_page,start_printed_page,end_printed_page) VALUES(?,?,?,?,?,?,?)", (bid, number, section.title, None, None, None, None))
                sid = cur.lastrowid
                db.execute("INSERT INTO toc(book_id,section_no,title,printed_page,pdf_page) VALUES(?,?,?,?,?)", (bid, number, section.title, None, None))
                for seq, block in enumerate(section.blocks, 1):
                    db.execute("INSERT INTO block(section_id,sequence_no,block_type,pdf_page,printed_page,text) VALUES(?,?,?,?,?,?)", (sid, seq, block.kind, None, None, block.text))
            db.execute("INSERT INTO block_fts(block_fts) VALUES('rebuild')")
            db.commit()
            count = db.execute("SELECT COUNT(DISTINCT s.id),COUNT(b.id) FROM section s JOIN block b ON b.section_id=s.id WHERE s.book_id=?", (bid,)).fetchone()
        finally:
            db.close()
        temp.replace(database)
        return count
    except BaseException:
        temp.unlink(missing_ok=True)
        raise

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, default=PROJECT_ROOT)
    parser.add_argument("--database", type=Path, default=DB_PATH)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    manifest, sections = parse_project(args.project_root)
    mapping = section_map()
    if set(mapping) != set(range(1, 26)):
        raise ValueError("App section map must contain all 25 sections")
    for n, s in sections.items():
        print(f"Section {n:02}: {len(s.verses)} couplets; {len(s.blocks)} English content blocks; {len(s.roman_lines)} Roman Urdu lines")
    if args.dry_run:
        print("Dry run complete; no app files or database changed.")
        return
    write_translations(sections, mapping)
    update_kalam_index()
    sections_count, blocks_count = import_book(manifest, sections, args.database)
    print(f"Imported English sharah: {sections_count} sections, {blocks_count} blocks.")

if __name__ == "__main__":
    main()
