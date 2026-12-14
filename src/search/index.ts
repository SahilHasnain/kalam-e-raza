import { kalamTitle, kalamVerseLang, kalamVisibleInLang } from "@/src/constants/languages";
import { kalams } from "@/src/data";
import { createRomanDictionaries, generatedRomanAlias, romanAliasForLine } from "@/src/search/aliases";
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
import type { Kalam, Lang, Sher } from "@/src/types";

type SearchIndex = {
  docs: SearchDoc[];
  words: Map<string, number[]>;
  trigrams: Map<string, number[]>;
  kalamById: Map<string, Kalam>;
};

const EMPTY: SearchResults = { kalams: [], verses: [] };
const LANGUAGES: Lang[] = ["ur", "hi", "ro", "en"];
let cachedIndex: Promise<SearchIndex> | null = null;

function addPosting(map: Map<string, number[]>, key: string, id: number): void {
  const ids = map.get(key);
  if (ids) ids.push(id);
  else map.set(key, [id]);
}

function addIndexedText(text: string, id: number, words: Map<string, number[]>, trigrams: Map<string, number[]>): void {
  const forms = new Set([normalizeText(text), phoneticNormalizeText(text)]);
  for (const form of forms) {
    for (const token of form.split(" ").filter(Boolean)) {
      addPosting(words, token, id);
      const chars = Array.from(token);
      for (let offset = 0; offset <= chars.length - 3; offset += 1) {
        addPosting(trigrams, chars.slice(offset, offset + 3).join(""), id);
      }
    }
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function buildIndex(): Promise<SearchIndex> {
  const docs: SearchDoc[] = [];
  const words = new Map<string, number[]>();
  const trigrams = new Map<string, number[]>();
  const kalamById = new Map<string, Kalam>();
  const dictionaries = await createRomanDictionaries(kalams);

  const addDoc = (doc: Omit<SearchDoc, "id">): void => {
    const id = docs.length;
    docs.push({ ...doc, id });
    addIndexedText(doc.norm, id, words, trigrams);
    doc.aliases?.forEach((alias) => addIndexedText(alias.text, id, words, trigrams));
  };

  for (let kalamIndex = 0; kalamIndex < kalams.length; kalamIndex += 1) {
    const kalam = kalams[kalamIndex];
    kalamById.set(kalam.id, kalam);

    for (const lang of LANGUAGES) {
      const title = kalamTitle(kalam, lang);
      if (!title.trim()) continue;
      const aliases: SearchAlias[] = kalam.titleRo?.trim() &&
        normalizeText(title) !== normalizeText(kalam.titleRo)
        ? [{ text: kalam.titleRo, kind: "roman" }]
        : generatedRomanAlias(title, lang, dictionaries);
      addDoc({
        kind: "kalam",
        kalamId: kalam.id,
        verseIndex: -1,
        lang,
        line: title,
        norm: normalizeText(title),
        aliases: aliases.length ? aliases : undefined,
      });
    }

    const verseSources: { lang: Lang; shers: Sher[] }[] = [
      { lang: "ur", shers: kalam.versesUr ?? [] },
      { lang: "ro", shers: kalam.versesRo ?? [] },
      { lang: "en", shers: kalam.versesEn ?? [] },
      { lang: "hi", shers: (kalam.versesHi ?? []).map((entry) => entry.hi) },
    ];

    for (const { lang, shers } of verseSources) {
      shers.forEach((sher, verseIndex) => {
        (["m1", "m2"] as const).forEach((part) => {
          const line = sher[part];
          if (!line?.trim()) return;
          const aliases = romanAliasForLine(kalam, lang, verseIndex, part, line, dictionaries);
          addDoc({
            kind: "verse",
            kalamId: kalam.id,
            verseIndex,
            lang,
            line,
            companion: sher[part === "m1" ? "m2" : "m1"],
            norm: normalizeText(line),
            aliases: aliases.length ? aliases : undefined,
          });
        });
      });
    }

    if (kalamIndex % 2 === 1) await yieldToEventLoop();
  }

  return { docs, words, trigrams, kalamById };
}

function getIndex(): Promise<SearchIndex> {
  if (!cachedIndex) {
    cachedIndex = buildIndex().catch((error: unknown) => {
      cachedIndex = null;
      throw error;
    });
  }
  return cachedIndex;
}

function docsForNormalizedTerm(term: string, index: SearchIndex): Set<number> {
  const chars = Array.from(term);
  if (chars.length >= 3) {
    let result: Set<number> | null = null;
    const seen = new Set<string>();
    for (let offset = 0; offset <= chars.length - 3; offset += 1) {
      const key = chars.slice(offset, offset + 3).join("");
      if (seen.has(key)) continue;
      seen.add(key);
      const posting = new Set<number>(index.trigrams.get(key) ?? []);
      if (result === null) {
        result = posting;
      } else {
        const intersection = new Set<number>();
        result.forEach((id) => {
          if (posting.has(id)) intersection.add(id);
        });
        result = intersection;
      }
      if (result.size === 0) break;
    }
    return result ?? new Set<number>();
  }

  const result = new Set<number>();
  for (const [word, ids] of index.words) {
    if (word.startsWith(term)) ids.forEach((id) => result.add(id));
  }
  return result;
}

function docsForTerm(term: string, index: SearchIndex): Set<number> {
  const forms = new Set([term, phoneticNormalizeText(term)].filter(Boolean));
  const result = new Set<number>();
  for (const form of forms) {
    docsForNormalizedTerm(form, index).forEach((id) => result.add(id));
  }
  return result;
}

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

function evaluateDoc(doc: SearchDoc, terms: string[], phoneticTerms: string[], normalizedQuery: string, phoneticQuery: string): SearchMatch | null {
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

export async function searchKalams(
  query: string,
  scope: SearchScope = "all",
  lang: Lang = "ur",
  isCurrent: () => boolean = () => true,
): Promise<SearchResults> {
  const normalized = normalizeText(query);
  if (!normalized) return EMPTY;
  const index = await getIndex();
  if (!isCurrent()) return EMPTY;
  const terms = normalized.split(" ").filter(Boolean);
  const phoneticTerms = terms.map(phoneticNormalizeText);
  const phoneticQuery = phoneticNormalizeText(normalized);
  let ids = docsForTerm(terms[0], index);
  for (let termIndex = 1; termIndex < terms.length; termIndex += 1) {
    const next = docsForTerm(terms[termIndex], index);
    ids = new Set([...ids].filter((id) => next.has(id)));
    if (ids.size === 0) return EMPTY;
  }

  const matchedDocs = [...ids]
    .map((id) => index.docs[id])
    .filter((doc): doc is SearchDoc => {
      const kalam = index.kalamById.get(doc.kalamId);
      if (!kalam || !kalamVisibleInLang(kalam, lang)) return false;
      const renderedLang = doc.kind === "kalam" ? lang : kalamVerseLang(kalam, lang);
      return doc.lang === renderedLang;
    })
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
    const kalam = index.kalamById.get(doc.kalamId);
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
