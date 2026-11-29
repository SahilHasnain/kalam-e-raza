import { kalams } from "@/src/data";
import type { Kalam, Lang, Sher } from "@/src/types";
import { normalizeText } from "@/src/search/normalize";
import type {
  KalamSearchHit,
  SearchDoc,
  SearchResults,
  SearchScope,
  VerseSearchHit,
} from "@/src/search/types";

type SearchIndex = {
  docs: SearchDoc[];
  words: Map<string, number[]>;
  trigrams: Map<string, number[]>;
  kalamById: Map<string, Kalam>;
};

const EMPTY: SearchResults = { kalams: [], verses: [] };
let cachedIndex: SearchIndex | null = null;

function addPosting(map: Map<string, number[]>, key: string, id: number): void {
  const ids = map.get(key);
  if (ids) ids.push(id);
  else map.set(key, [id]);
}

function buildIndex(): SearchIndex {
  const docs: SearchDoc[] = [];
  const words = new Map<string, number[]>();
  const trigrams = new Map<string, number[]>();
  const kalamById = new Map<string, Kalam>();

  const addDoc = (doc: Omit<SearchDoc, "id">): void => {
    const id = docs.length;
    docs.push({ ...doc, id });
    for (const token of doc.norm.split(" ").filter(Boolean)) {
      addPosting(words, token, id);
      const chars = Array.from(token);
      for (let offset = 0; offset <= chars.length - 3; offset += 1) {
        addPosting(trigrams, chars.slice(offset, offset + 3).join(""), id);
      }
    }
  };

  for (const kalam of kalams) {
    kalamById.set(kalam.id, kalam);
    const titles: { lang: Lang; title?: string }[] = [
      { lang: "ur", title: kalam.titleUr },
      { lang: "hi", title: kalam.titleHi },
      { lang: "ro", title: kalam.titleRo },
      { lang: "en", title: kalam.titleEn },
    ];
    for (const { lang, title } of titles) {
      if (!title?.trim()) continue;
      addDoc({
        kind: "kalam",
        kalamId: kalam.id,
        verseIndex: -1,
        lang,
        line: title,
        norm: normalizeText(title),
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
          addDoc({
            kind: "verse",
            kalamId: kalam.id,
            verseIndex,
            lang,
            line,
            companion: sher[part === "m1" ? "m2" : "m1"],
            norm: normalizeText(line),
          });
        });
      });
    }
  }

  return { docs, words, trigrams, kalamById };
}

function getIndex(): SearchIndex {
  if (!cachedIndex) cachedIndex = buildIndex();
  return cachedIndex;
}

function docsForTerm(term: string, index: SearchIndex): Set<number> {
  const chars = Array.from(term);
  if (chars.length >= 3) {
    let result: Set<number> | null = null;
    const seen = new Set<string>();
    for (let offset = 0; offset <= chars.length - 3; offset += 1) {
      const key = chars.slice(offset, offset + 3).join("");
      if (seen.has(key)) continue;
      seen.add(key);
      const posting: Set<number> = new Set<number>(index.trigrams.get(key) ?? []);
      if (result === null) {
        result = posting;
      } else {
        const intersection = new Set<number>();
        for (const id of result) {
          if (posting.has(id)) intersection.add(id);
        }
        result = intersection;
      }
      if (result.size === 0) break;
    }
    return result ?? new Set<number>();
  }

  const result = new Set<number>();
  for (const [word, ids] of index.words) {
    if (!word.startsWith(term)) continue;
    ids.forEach((id) => result.add(id));
  }
  return result;
}

function scoreMatch(text: string, normalizedQuery: string): number {
  const normalized = normalizeText(text);
  if (!normalized) return 0;
  if (normalized === normalizedQuery) return 1000;
  if (normalized.startsWith(normalizedQuery)) return 800;
  if (normalized.includes(normalizedQuery)) return 600;
  return 100;
}

export function searchKalams(query: string, scope: SearchScope = "all"): SearchResults {
  const normalized = normalizeText(query);
  if (!normalized) return EMPTY;
  const terms = normalized.split(" ").filter(Boolean);
  const index = getIndex();
  let ids = docsForTerm(terms[0], index);
  for (let termIndex = 1; termIndex < terms.length; termIndex += 1) {
    const next = docsForTerm(terms[termIndex], index);
    ids = new Set([...ids].filter((id) => next.has(id)));
    if (ids.size === 0) return EMPTY;
  }

  const docs = [...ids].map((id) => index.docs[id]);
  const verseCounts = new Map<string, number>();
  for (const doc of docs) {
    if (doc.kind !== "verse") continue;
    verseCounts.set(doc.kalamId, (verseCounts.get(doc.kalamId) ?? 0) + 1);
  }

  const kalamIds = new Set<string>();
  const kalamHits: KalamSearchHit[] = [];
  const verseHits: VerseSearchHit[] = [];

  for (const doc of docs) {
    const kalam = index.kalamById.get(doc.kalamId);
    if (!kalam) continue;
    if (doc.kind === "kalam") {
      if (kalamIds.has(doc.kalamId)) continue;
      kalamIds.add(doc.kalamId);
      kalamHits.push({
        kind: "kalam",
        id: doc.kalamId,
        kalam,
        lang: doc.lang,
        matchedVerses: verseCounts.get(doc.kalamId) ?? 0,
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
      });
    }
  }

  kalamHits.sort(
    (a, b) =>
      Math.max(...[a.kalam.titleUr, a.kalam.titleRo, a.kalam.titleHi ?? "", a.kalam.titleEn ?? ""].map((value) => scoreMatch(value, normalized))) -
        Math.max(...[b.kalam.titleUr, b.kalam.titleRo, b.kalam.titleHi ?? "", b.kalam.titleEn ?? ""].map((value) => scoreMatch(value, normalized))) ||
      a.id.localeCompare(b.id),
  );
  verseHits.sort(
    (a, b) =>
      scoreMatch(b.line, normalized) - scoreMatch(a.line, normalized) ||
      a.kalamId.localeCompare(b.kalamId) ||
      a.verseIndex - b.verseIndex,
  );

  return {
    kalams: scope === "verses" ? [] : kalamHits.slice(0, 20),
    verses: scope === "kalams" ? [] : verseHits.slice(0, 50),
  };
}
