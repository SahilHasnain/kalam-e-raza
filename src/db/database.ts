import type { SQLiteDatabase } from "expo-sqlite";
import { normalizeText } from "@/src/search/normalize";
import type { BlockRow, Book, SearchResult, SectionInfo, TocEntry } from "./types";

// Content ships in the bundled asset; a versioned filename seeds the expanded library
// for existing installs without replacing or mutating their previous local database.
export const DB_NAME = "kalam-e-raza-library-v6.db";

export async function initSharahDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync("PRAGMA journal_mode = WAL;");
}

export async function getBook(db: SQLiteDatabase): Promise<Book | null> {
  return db.getFirstAsync<Book>(
    `SELECT
       id,
       slug,
       title,
       author,
       language,
       source_file AS sourceFile,
       schema_version AS schemaVersion,
       page_count AS pageCount,
       front_matter_pdf_pages AS frontMatterPdfPages,
       extracted_at AS extractedAt
     FROM book
     LIMIT 1`,
  );
}

export async function getToc(db: SQLiteDatabase): Promise<TocEntry[]> {
  return db.getAllAsync<TocEntry>(
    `SELECT
       bk.slug AS bookSlug,
       bk.title AS bookTitle,
       bk.language AS bookLanguage,
       t.section_no AS sectionNo,
       t.title,
       t.printed_page AS printedPage,
       t.pdf_page AS pdfPage,
       (SELECT COUNT(*) FROM block b WHERE b.section_id = s.id) AS blockCount
      FROM toc t
      JOIN book bk ON bk.id = t.book_id
      JOIN section s ON s.book_id = t.book_id AND s.section_no = t.section_no
      ORDER BY bk.id, t.section_no`,
  );
}

export async function getSharahBookSlug(
  db: SQLiteDatabase,
  sectionNo: number,
  preferredLanguage: string,
): Promise<string | null> {
  const fallbackLanguages = preferredLanguage === "English"
    ? ["Roman Urdu", "Urdu", "Hindi"]
    : preferredLanguage === "Roman Urdu"
      ? ["English", "Hindi", "Urdu"]
      : preferredLanguage === "Hindi"
        ? ["Roman Urdu", "English", "Urdu"]
        : ["Roman Urdu", "English"];
  const languagePriority = [preferredLanguage, ...fallbackLanguages];
  const rows = await db.getAllAsync<{ slug: string; language: string | null }>(
    `SELECT bk.slug, bk.language
       FROM section s
       JOIN book bk ON bk.id = s.book_id
      WHERE s.section_no = ?
        AND bk.slug IN (
          'sharahe-kalaame-raza-roman-urdu',
          'sharahe-kalaame-raza-english',
          'sharahe-kalaame-raza-hindi'
        )`,
    [sectionNo],
  );
  for (const language of languagePriority) {
    const match = rows.find((row) => row.language === language);
    if (match) return match.slug;
  }
  return rows[0]?.slug ?? null;
}

export async function getSectionInfo(db: SQLiteDatabase, bookSlug: string, sectionNo: number): Promise<SectionInfo | null> {
  return db.getFirstAsync<SectionInfo>(
    `SELECT
        bk.slug AS bookSlug,
        bk.title AS bookTitle,
        bk.language AS bookLanguage,
        section_no AS sectionNo,
        s.title,
        s.start_printed_page AS startPrintedPage,
        s.end_printed_page AS endPrintedPage
      FROM section s
      JOIN book bk ON bk.id = s.book_id
      WHERE bk.slug = ? AND s.section_no = ?`,
    [bookSlug, sectionNo],
  );
}

export async function getBlocksBySectionNo(db: SQLiteDatabase, bookSlug: string, sectionNo: number): Promise<BlockRow[]> {
  return db.getAllAsync<BlockRow>(
    `SELECT
       b.id,
       s.section_no AS sectionNo,
       b.sequence_no AS sequenceNo,
       b.block_type AS blockType,
       b.pdf_page AS pdfPage,
       b.printed_page AS printedPage,
       b.text
      FROM block b
      JOIN section s ON s.id = b.section_id
      JOIN book bk ON bk.id = s.book_id
      WHERE bk.slug = ? AND s.section_no = ?
      ORDER BY b.sequence_no`,
    [bookSlug, sectionNo],
  );
}

function sanitizeSearchTerm(term: string): string {
  return term.replace(/["']/g, "");
}

export function buildFtsQuery(query: string): string {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => {
      const normalized = normalizeText(term);
      return normalized ? `"${sanitizeSearchTerm(normalized)}"*` : "";
    })
    .filter(Boolean)
    .join(" ");
}

export async function searchSharah(
  db: SQLiteDatabase,
  query: string,
  language?: string,
): Promise<SearchResult[]> {
  const match = buildFtsQuery(query);
  if (!match) return [];
  return db.getAllAsync<SearchResult>(
    `SELECT
        b.id AS blockId,
        bk.slug AS bookSlug,
        bk.title AS bookTitle,
        bk.language AS bookLanguage,
        s.section_no AS sectionNo,
       b.block_type AS blockType,
       b.text,
       snippet(block_fts, 0, '[', ']', '...', 10) AS snippet
     FROM block_fts f
      JOIN block b ON b.rowid = f.rowid
      JOIN section s ON s.id = b.section_id
      JOIN book bk ON bk.id = s.book_id
     WHERE block_fts MATCH ?
       AND (? IS NULL OR bk.language = ?)
     ORDER BY b.section_id, b.sequence_no
     LIMIT 60`,
    [match, language ?? null, language ?? null],
  );
}
