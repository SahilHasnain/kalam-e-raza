#!/usr/bin/env python3
"""Sync the completed Sharahe Kalaame Raza English project into the app."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sqlite3
import tempfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = ROOT.parent / "islamic-knowledge" / "publishing" / "sharahe-kalaame-raza-english"
DB_PATH = ROOT / "assets" / "sharahe-kalaame-raza-roman-urdu.db"
BOOK_SLUG = "sharahe-kalaame-raza-english"
BOOK_TITLE = "Sharahe Kalaame Raza — English Edition"
AUTHOR = "Al Hafiz Al Qari Ghulam Hasan Qadri"
SECTION_HEADING_RE = re.compile(r"^# Section (\d+)\s+[—-]\s*(.+?)\s*$", re.M)
PAGE_HEADING_RE = re.compile(r"^## Printed page (\d+)\s*$", re.M)
KALAM_RE = re.compile(r"^### Kalam(?:\s+—.*)?\s*$", re.I)
BOLD_HEADING_RE = re.compile(r"^\*\*(.+?)\*\*\s*$")


@dataclass
class ContentBlock:
    kind: str
    text: str
    printed_page: int


@dataclass
class ProjectSection:
    number: int
    title: str
    source: dict
    blocks: list[ContentBlock]
    verses: list[list[str]]
    roman_lines: list[str]


def normalize_poem_fragment(text: str) -> str:
    # Some source poem blocks carry their difficult-word glossary after the verse.
    text = re.split(
        r"(?im)^\s*(?:mu+sh?k?il|mu+shk?il)\s+alfaaz?\s*:?\s*$", text, maxsplit=1
    )[0]
    return " ".join(line.strip() for line in text.splitlines() if line.strip()).strip()


def split_roman_poem_lines(fragments: list[str], stanza_count: int) -> list[str]:
    """Join source block fragments into two ordered Roman Urdu lines per project stanza."""
    fragments = [normalize_poem_fragment(value) for value in fragments]
    fragments = [value for value in fragments if value]
    line_count = stanza_count * 2
    if not fragments or line_count == 0:
        return []
    if len(fragments) < line_count:
        raise ValueError(
            f"Only {len(fragments)} Roman poem fragments for {line_count} lines"
        )

    lengths = [len(value) for value in fragments]
    target = sum(lengths) / line_count
    count = len(fragments)
    infinity = float("inf")
    costs = [[infinity] * (count + 1) for _ in range(line_count + 1)]
    previous = [[-1] * (count + 1) for _ in range(line_count + 1)]
    costs[0][0] = 0.0

    for lines_used in range(1, line_count + 1):
        min_end = lines_used
        max_end = count - (line_count - lines_used)
        for end in range(min_end, max_end + 1):
            for start in range(max(0, end - 8), end):
                if costs[lines_used - 1][start] == infinity:
                    continue
                line_length = sum(lengths[start:end]) + max(0, end - start - 1)
                if line_length < max(8.0, target * 0.28):
                    penalty = 3.0
                else:
                    penalty = 0.0
                # Favor readable line lengths while retaining all source fragments in order.
                line_cost = ((line_length - target) / max(target, 1.0)) ** 2 + penalty
                # Avoid a line ending on an isolated, very short fragment.
                if end - start > 1 and lengths[end - 1] < 5:
                    line_cost += 0.15
                candidate = costs[lines_used - 1][start] + line_cost
                if candidate < costs[lines_used][end]:
                    costs[lines_used][end] = candidate
                    previous[lines_used][end] = start

    if previous[line_count][count] < 0:
        raise ValueError("Unable to recover Roman Urdu line boundaries")

    line_spans: list[tuple[int, int]] = []
    end = count
    for lines_used in range(line_count, 0, -1):
        start = previous[lines_used][end]
        if start < 0:
            raise ValueError("Invalid Roman Urdu line reconstruction")
        line_spans.append((start, end))
        end = start
    line_spans.reverse()
    lines = [" ".join(fragments[start:end]) for start, end in line_spans]
    return lines


def parse_project_sections(project_root: Path) -> tuple[dict, dict[int, ProjectSection]]:
    manifest = json.loads((project_root / "source/roman-urdu/manifest.json").read_text(encoding="utf-8"))
    manuscript_by_section: dict[int, tuple[str, str]] = {}
    for path in sorted((project_root / "manuscript").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        matches = list(SECTION_HEADING_RE.finditer(text))
        for index, match in enumerate(matches):
            stop = matches[index + 1].start() if index + 1 < len(matches) else len(text)
            manuscript_by_section[int(match.group(1))] = (match.group(2), text[match.end():stop])

    source_sections: dict[int, dict] = {}
    for record in manifest["sections"]:
        section_data = json.loads(
            (project_root / "source/roman-urdu" / record["file"]).read_text(encoding="utf-8")
        )
        source_sections[record["sectionNo"]] = section_data

    if len(manuscript_by_section) != 25 or len(source_sections) != 25:
        raise ValueError("Expected all 25 translated and source sections")

    output: dict[int, ProjectSection] = {}
    for number in range(1, 26):
        if number not in manuscript_by_section:
            raise ValueError(f"Missing English manuscript section {number}")
        title, body = manuscript_by_section[number]
        page_matches = list(PAGE_HEADING_RE.finditer(body))
        if not page_matches:
            raise ValueError(f"Section {number} has no printed-page headings")

        page_blocks: list[ContentBlock] = []
        verses: list[list[str]] = []
        for page_index, page_match in enumerate(page_matches):
            printed_page = int(page_match.group(1))
            page_stop = page_matches[page_index + 1].start() if page_index + 1 < len(page_matches) else len(body)
            lines = body[page_match.end():page_stop].splitlines()
            cursor = 0
            while cursor < len(lines):
                current = lines[cursor].strip()
                if KALAM_RE.match(current):
                    cursor += 1
                    poem_lines: list[str] = []
                    while cursor < len(lines):
                        candidate = lines[cursor].strip()
                        if (
                            KALAM_RE.match(candidate)
                            or BOLD_HEADING_RE.match(candidate)
                            or candidate.startswith("## Printed page ")
                            or candidate.startswith("# Section ")
                        ):
                            break
                        if candidate:
                            poem_lines.append(candidate)
                        cursor += 1
                    if not poem_lines:
                        raise ValueError(f"Empty poem in section {number}, page {printed_page}")
                    verses.append(poem_lines)
                    page_blocks.append(ContentBlock("poem", "\n".join(poem_lines), printed_page))
                    continue

                bold = BOLD_HEADING_RE.match(current)
                if bold:
                    label = bold.group(1).strip()
                    cursor += 1
                    content: list[str] = []
                    while cursor < len(lines):
                        candidate = lines[cursor].strip()
                        if (
                            KALAM_RE.match(candidate)
                            or BOLD_HEADING_RE.match(candidate)
                            or candidate.startswith("## Printed page ")
                            or candidate.startswith("# Section ")
                        ):
                            break
                        if candidate:
                            content.append(candidate)
                        cursor += 1
                    if label.lower() == "difficult words":
                        page_blocks.append(ContentBlock("glossary", "Difficult words:", printed_page))
                        entries = [line[2:].strip() for line in content if line.startswith("- ")]
                        if entries:
                            page_blocks.
