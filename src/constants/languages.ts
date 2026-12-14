import type { Kalam, Lang } from "@/src/types";

/**
 * Maps a UI language to the language of the Sharah books stored in the app
 * database. There is no Hindi commentary in the database yet, so Hindi falls
 * back to Roman Urdu (Latin script, readable to Hindi readers).
 */
const SHARAH_LANGUAGE: Record<Lang, string> = {
  ur: "Urdu",
  hi: "Roman Urdu",
  ro: "Roman Urdu",
  en: "English",
};

export function sharahLanguage(lang: Lang): string {
  return SHARAH_LANGUAGE[lang];
}

/**
 * Title to display for a kalam in the given language, falling back to the
 * other authored languages when that language has no title.
 */
export function kalamTitle(kalam: Kalam, lang: Lang): string {
  switch (lang) {
    case "ur": return kalam.titleUr || kalam.titleRo || kalam.titleEn || "";
    case "hi": return kalam.titleHi || kalam.titleRo || kalam.titleEn || kalam.titleUr || "";
    case "ro": return kalam.titleRo || kalam.titleUr || kalam.titleEn || "";
    case "en": return kalam.titleEn || kalam.titleRo || kalam.titleUr || "";
  }
}

/**
 * The language whose verses actually render for this kalam in the given UI
 * language. Mirrors the fallback chain used by `useKalamText`: the preferred
 * language when it has verses, then Roman, English, Urdu, Hindi.
 */
export function kalamVerseLang(kalam: Kalam, lang: Lang): Lang {
  const preferred =
    lang === "ur"
      ? kalam.versesUr
      : lang === "hi"
        ? kalam.versesHi
        : lang === "ro"
          ? kalam.versesRo
          : kalam.versesEn;
  if (preferred?.length) return lang;

  if (kalam.versesRo?.length) return "ro";
  if (kalam.versesEn?.length) return "en";
  if (kalam.versesUr?.length) return "ur";
  return "hi";
}

/** Detects Arabic/Urdu script characters across Arabic Unicode blocks. */
const URDU_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const NON_URDU_LETTERS = /[A-Za-z\u0900-\u097F]/g;

function isUrduScript(text: string): boolean {
  const urduCharacters = text.match(URDU_SCRIPT)?.length ?? 0;
  const otherCharacters = text.match(NON_URDU_LETTERS)?.length ?? 0;
  return urduCharacters > otherCharacters * 1.5;
}

/** Verses that will render for this kalam in the given UI language. */
export function kalamVerses(kalam: Kalam, lang: Lang) {
  switch (kalamVerseLang(kalam, lang)) {
    case "ur": return kalam.versesUr ?? [];
    case "hi": return kalam.versesHi?.map((entry) => entry.hi) ?? [];
    case "ro": return kalam.versesRo ?? [];
    case "en": return kalam.versesEn ?? [];
  }
}

/**
 * True when the content that will actually render for this kalam is Urdu
 * script, regardless of the selected language. Urdu-only kalams fall back to
 * Urdu text and must stay RTL.
 */
export function kalamIsRtl(kalam: Kalam, lang: Lang): boolean {
  // Direction must follow the text that actually renders, not the title.
  const firstLine = kalamVerses(kalam, lang).find((sher) => sher.m1 || sher.m2);
  if (firstLine) return isUrduScript(firstLine.m1 || firstLine.m2);
  return isUrduScript(kalamTitle(kalam, lang));
}

/**
 * False when the selected language has no authored text for this kalam,
 * meaning it would render as raw Urdu script. Such kalams are hidden from
 * lists and search while browsing in Hindi/Roman/English mode.
 */
export function kalamVisibleInLang(kalam: Kalam, lang: Lang): boolean {
  if (lang === "ur") return true;
  return !kalamIsRtl(kalam, lang);
}
