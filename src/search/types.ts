import type { Kalam, Lang } from "@/src/types";

export type SearchScope = "all" | "kalams" | "verses";

export type KalamSearchHit = {
  kind: "kalam";
  id: string;
  kalam: Kalam;
  matchedVerses: number;
  lang: Lang;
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
};
