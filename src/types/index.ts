export type Lang = "ur" | "hi" | "ro" | "en";

export type KalamCategory = "naat" | "manqabat" | "salaam";

/** A YouTube explanation video and its explicit display order within a kalam. */
export type YoutubePart = {
  id: string;
  partNumber: number;
};

/** Mapping from kalam ID to explicitly ordered YouTube explanation parts. */
export type YoutubeMap = Record<string, YoutubePart[]>;

/** A single misra (verse line). */
export type Misra = string;

/** A sher (couplet): two misras. */
export type Sher = {
  m1: Misra;
  m2: Misra;
};

/** A sher with Urdu source and Hindi transliteration. */
export type SherHi = {
  ur: Sher;
  hi: Sher;
};

export type Kalam = {
  id: string;
  poetId: string;
  poetName: string;
  poetNameRo: string;
  poetNameEn: string;
  category?: KalamCategory;
  titleUr: string;
  titleRo: string;
  titleHi?: string;
  titleEn?: string;
  /** Urdu: shers with explicit m1/m2. */
  versesUr?: Sher[];
  /** Roman Urdu: shers with explicit m1/m2. */
  versesRo?: Sher[];
  versesHi?: SherHi[];
  /** English: shers with En translation. */
  versesEn?: Sher[];
};
