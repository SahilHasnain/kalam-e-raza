import type { Kalam, Lang } from "@/src/types";

export type SearchScope = "all" | "kalams" | "verses";

export type SearchAlias = {
  text: string;
  kind: "roman" | "generated";
};

export type SearchMatch = {
  kind: "native" | "alias";
  score: number;
  alias?: SearchAlias;
};

export type KalamSearchHit = {
  kind: "kalam";
  id: string;
  kalam: Kalam;
  matchedVerses: number;
  lang: Lang;
  match: SearchMatch;
};

export type VerseSearchHit = {
  kind: "verse";
  id: string;
  kalamId: string;
  verseIndex: number;
  lang: Lang;
  line: string;
  companion?: string;
  kalam: Kalam;
  match: SearchMatch;
};

export type SearchResults = {
  kalams: KalamSearchHit[];
  verses: VerseSearchHit[];
};

export type SearchDoc = {
  id: number;
  kind: "kalam" | "verse";
  kalamId: string;
  verseIndex: number;
  lang: Lang;
  line: string;
  companion?: string;
  norm: string;
  aliases?: SearchAlias[];
};
