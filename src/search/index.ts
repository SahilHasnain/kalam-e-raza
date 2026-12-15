import type { SQLiteDatabase } from "expo-sqlite";
import { kalams } from "@/src/data";
import { normalizeText, phoneticNormalizeText } from "@/src/search/normalize";
import type {
  KalamSearchHit,
  SearchAlias,
  SearchDoc,
  SearchMatch,
  SearchResults,
  SearchScope,
  VerseSearchHit,
} from "@/src/search/types";
import type { Kalam, Lang } from "@/src/types";

type SearchDbRow = {
  id: number;
  kind: "kalam" | "verse";
  kalamId: string;
  verseIndex: number;
  lang: Lang;
  line: string;
  companion: string | null;
  norm: string;
  aliasText: string | null;
  aliasKind: SearchAlias["kind"] | null;
};

const EMPTY: SearchResults = { kalams: [], verses: [] };
const kalamById = new Map<string, Kalam>(kalams.map((kalam) => [kalam.id, kalam]));

function textMatchesQuery(text: string, terms: string[], phoneticTerms: string[]): boolean {
  const normalized = normalizeText(text);
  const tokens = normalized.split(" ").filter(Boolean);
  const phoneticTokens = phoneticNormalizeText(text).split(" ").filter(Boolean);

  return terms.every((term, index) => {
    const phoneticTerm = phoneticTerms[index];
    const matches = (word: string, candidate: string) =>
      candidate.length < 3 ? word.startsWith(candidate) : word.includes(candidate);
    return tokens.some((word) => matches(word, term)) ||
      phoneticTokens.some((word) => matches(word, phoneticTerm));
  });
}

function scoreMatch(text: string, normalizedQuery: string, phoneticQuery: string): number {
  const normalized = normalizeText(text);
  if (normalized === normalizedQuery) return 1000;
  if (normalized.startsWith(normalizedQuery)) return 800;
  if (normalized.includes(normalizedQuery)) return 600;
  const phonetic = phoneticNormalizeText(text);
  if (phonetic === phoneticQuery) return 500;
  if (phonetic.startsWith(phoneticQuery)) return 400;
  return 100;
}

function evaluateDoc(
  doc: SearchDoc,
  terms: string[],
  phoneticTerms: string[],
  normalizedQuery: string,
  phoneticQuery: string,
): SearchMatch | null {
  if (textMatchesQuery(doc.norm, terms, phoneticTerms)) {
    return { kind: "native", score: scoreMatch(doc.line, normalizedQuery, phoneticQuery) };
  }

  for (const alias of doc.aliases ?? []) {
    if (textMatchesQuery(alias.text, terms, phoneticTerms)) {
      return {
        kind: "alias",
        score: scoreMatch(alias.text, normalizedQuery, phoneticQuery),
        alias,
      };
    }
  }
  return null;
}

function matchRank(match: SearchMatch): number {
  return match.kind === "native" ? 1 : 0;
}

function nextPrefix(prefix: string): string | null {
  const characters = Array.from(prefix);
  for (let index = characters.length - 1; index >= 0; index -= 1) {
    const codePoint = characters[index].codePointAt(0);
    if (codePoint !== undefined && codePoint < 0x10ffff) {
      return characters
        .slice(0, index)
        .concat(String.fromCodePoint(codePoint + 1))
        .join("");
    }
  }
  return null;
}

async function wordCandidates(
  db: SQLiteDatabase,
  term: string,
  lang: Lang,
): Promise<Set<number>> {
  const upperBound = nextPrefix(term);
  const rows = upperBound
    ? await db.getAllAsync<{ docId: number }>(
        `SELECT w.doc_id AS docId
         FROM search_word AS w
         JOIN search_visibility AS v
           ON v.doc_id = w.doc_id AND v.display_lang = ?
         WHERE w.token >= ? AND w.token < ?`,
        lang,
        term,
        upperBound,
      )
    : await db.getAllAsync<{ docId: number }>(
        `SELECT w.doc_id AS docId
         FROM search_word AS w
         JOIN search_visibility AS v
           ON v.doc_id = w.doc_id AND v.display_lang = ?
         WHERE w.token >= ?`,
        lang,
        term,
      );
  return new Set(rows.map(({ docId }) => docId));
}

async function trigramCandidates(
  db: SQLiteDatabase,
  term: string,
  lang: Lang,
): Promise<Set<number>> {
  const characters = Array.from(term);
  const grams = [...new Set(
    characters.slice(0, -2).map((_, index) => characters.slice(index, index + 3).join("")),
  )];
  let candidates: Set<number> | null = null;

  for (let offset = 0; offset < grams.length; offset += 700) {
    const batch = grams.slice(offset, offset + 700);
    const placeholders = batch.map(() => "?").join(", ");
    const rows = await db.getAllAsync<{ docId: number }>(
      `SELECT t.doc_id AS docId
       FROM search_trigram AS t
       JOIN search_visibility AS v
         ON v.doc_id = t.doc_id AND v.display_lang = ?
       WHERE t.gram IN (${placeholders})
       GROUP BY t.doc_id
       HAVING COUNT(*) = ?`,
      lang,
      ...batch,
      batch.length,
    );
    const batchCandidates = new Set(rows.map(({ docId }) => docId));
    if (candidates === null) {
      candidates = batchCandidates;
    } else {
      for (const id of candidates) {
        if (!batchCandidates.has(id)) candidates.delete(id);
      }
    }
    if (candidates.size === 0) break;
  }

  return candidates ?? new Set<number>();
}

async function candidatesForTerm(
  db: SQLiteDatabase,
  term: string,
  lang: Lang,
): Promise<Set<number>> {
  const forms = new Set([term, phoneticNormalizeText(term)].filter(Boolean));
  const candidates = new Set<number>();
  for (const form of forms) {
    const formCandidates = Array.from(form).length >= 3
      ? await trigramCandidates(db, form, lang)
      : await wordCandidates(db, form, lang);
    formCandidates.forEach((id) => candidates.add(id));
  }
  return candidates;
}

async function loadDocuments(
  db: SQLiteDatabase,
  ids: number[],
  lang: Lang,
): Promise<SearchDoc[]> {
  const docs = new Map<number, SearchDoc>();
  for (let offset = 0; offset < ids.length; offset += 800) {
    const batch = ids.slice(offset, offset + 800);
    const placeholders = batch.map(() => "?").join(", ");
    const rows = await db.getAllAsync<SearchDbRow>(
      `SELECT d.id, d.kind, d.kalam_id AS kalamId, d.verse_index AS verseIndex,
              d.lang, d.line, d.companion, d.norm,
              a.text AS aliasText, a.kind AS aliasKind
       FROM search_doc AS d
       JOIN search_visibility AS v
         ON v.doc_id = d.id AND v.display_lang = ?
       LEFT JOIN search_alias AS a ON a.doc_id = d.id
       WHERE d.id IN (${placeholders})
       ORDER BY d.id, a.alias_index`,
      lang,
      ...batch,
    );

    for (const row of rows) {
      let doc = docs.get(row.id);
      if (!doc) {
        doc = {
          id: row.id,
          kind: row.kind,
          kalamId: row.kalamId,
          verseIndex: row.verseIndex,
          lang: row.lang,
          line: row.line,
          companion: row.companion ?? undefined,
          norm: row.norm,
        };
        docs.set(row.id, doc);
      }
      if (row.aliasText && row.aliasKind) {
        doc.aliases ??= [];
        doc.aliases.push({ text: row.aliasText, kind: row.aliasKind });
      }
    }
  }
  return [...docs.values()];
}

export async function searchKalams(
  db: SQLiteDatabase,
  query: string,
  scope: SearchScope = "all",
  lang: Lang = "ur",
  isCurrent: () => boolean = () => true,
): Promise<SearchResults> {
  const normalized = normalizeText(query);
  if (!normalized) return EMPTY;
  const terms = normalized.split(" ").filter(Boolean);
  const phoneticTerms = terms.map(phoneticNormalizeText);
  const phoneticQuery = phoneticNormalizeText(normalized);

  let ids = await candidatesForTerm(db, terms[0], lang);
  for (let termIndex = 1; termIndex < terms.length; termIndex += 1) {
    if (!isCurrent()) return EMPTY;
    const next = await candidatesForTerm(db, terms[termIndex], lang);
    ids = new Set([...ids].filter((id) => next.has(id)));
    if (ids.size === 0) return EMPTY;
  }
  if (!isCurrent() || ids.size === 0) return EMPTY;

  const docs = await loadDocuments(db, [...ids].sort((a, b) => a - b), lang);
  if (!isCurrent()) return EMPTY;

  const matchedDocs = docs
    .map((doc) => ({ doc, match: evaluateDoc(doc, terms, phoneticTerms, normalized, phoneticQuery) }))
    .filter((result): result is { doc: SearchDoc; match: SearchMatch } => result.match !== null);

  const verseIndexesByKalam = new Map<string, Set<number>>();
  for (const { doc } of matchedDocs) {
    if (doc.kind !== "verse") continue;
    const verseIndexes = verseIndexesByKalam.get(doc.kalamId) ?? new Set<number>();
    verseIndexes.add(doc.verseIndex);
    verseIndexesByKalam.set(doc.kalamId, verseIndexes);
  }

  const kalamHits: KalamSearchHit[] = [];
  const verseHits: VerseSearchHit[] = [];
  const addedKalams = new Set<string>();

  for (const { doc, match } of matchedDocs) {
    const kalam = kalamById.get(doc.kalamId);
    if (!kalam) continue;

    if (doc.kind === "kalam") {
      if (addedKalams.has(doc.kalamId)) continue;
      addedKalams.add(doc.kalamId);
      kalamHits.push({
        kind: "kalam",
        id: doc.kalamId,
        kalam,
        lang,
        matchedVerses: verseIndexesByKalam.get(doc.kalamId)?.size ?? 0,
        match,
      });
    } else {
      verseHits.push({
        kind: "verse",
        id: `${doc.kalamId}:${doc.lang}:${doc.verseIndex}:${doc.line}`,
        kalamId: doc.kalamId,
        verseIndex: doc.verseIndex,
        lang: doc.lang,
        line: doc.line,
        companion: doc.companion,
        kalam,
        match,
      });
    }
  }

  kalamHits.sort(
    (a, b) =>
      matchRank(b.match) - matchRank(a.match) ||
      b.match.score - a.match.score ||
      a.id.localeCompare(b.id),
  );
  verseHits.sort(
    (a, b) =>
      matchRank(b.match) - matchRank(a.match) ||
      b.match.score - a.match.score ||
      a.kalamId.localeCompare(b.kalamId) ||
      a.verseIndex - b.verseIndex,
  );

  return {
    kalams: scope === "verses" ? [] : kalamHits.slice(0, 20),
    verses: scope === "kalams" ? [] : verseHits.slice(0, 50),
  };
}
