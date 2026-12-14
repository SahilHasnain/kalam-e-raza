import { normalizeText } from "@/src/search/normalize";
import type { Kalam, Lang, Sher } from "@/src/types";
import type { SearchAlias } from "@/src/search/types";

export type RomanDictionaries = {
  hindi: Map<string, string>;
  urdu: Map<string, string>;
};

const DEVANAGARI_ROMAN: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au",
  क: "k", "क़": "q", ख: "kh", "ख़": "kh", ग: "g", "ग़": "gh", घ: "gh", ङ: "ng",
  च: "ch", छ: "chh", ज: "j", "ज़": "z", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", "ड़": "r", ढ: "dh", "ढ़": "rh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", "फ़": "f",
  ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h",
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
  "ं": "n", "ँ": "n", "ः": "h",
};

const URDU_ROMAN: Record<string, string> = {
  "ا": "a", "آ": "aa", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ث": "s", "ج": "j", "چ": "ch", "ح": "h",
  "خ": "kh", "د": "d", "ڈ": "d", "ذ": "z", "ر": "r", "ڑ": "r", "ز": "z", "ژ": "zh", "س": "s", "ش": "sh",
  "ص": "s", "ض": "z", "ط": "t", "ظ": "z", "ع": "", "غ": "gh", "ف": "f", "ق": "q", "ک": "k", "گ": "g",
  "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "o", "ہ": "h", "ھ": "h", "ی": "y", "ے": "e", "ئ": "i",
  "ؤ": "o", "ۃ": "h", "\u0670": "a", "\u064E": "a", "\u0650": "i", "\u064F": "u", "\u0651": "",
};

function learnDictionary(pairs: [string, string][]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const [source, roman] of pairs) {
    const key = normalizeText(source).replace(/\s+/g, "");
    const value = normalizeText(roman).replace(/\s+/g, "");
    if (!key || !value || !/[a-z]/i.test(value)) continue;
    const values = counts.get(key) ?? new Map<string, number>();
    values.set(value, (values.get(value) ?? 0) + 1);
    counts.set(key, values);
  }

  const dictionary = new Map<string, string>();
  for (const [key, values] of counts) {
    const preferred = [...values.entries()].sort((a, b) => b[1] - a[1])[0];
    if (preferred) dictionary.set(key, preferred[0]);
  }
  return dictionary;
}

function addAlignedPairs(
  pairs: [string, string][],
  source: Sher,
  roman: Sher,
): void {
  for (const part of ["m1", "m2"] as const) {
    const sourceWords = source[part].split(/\s+/).filter(Boolean);
    const romanWords = roman[part].split(/\s+/).filter(Boolean);
    if (sourceWords.length !== romanWords.length) continue;
    sourceWords.forEach((word, index) => pairs.push([word, romanWords[index]]));
  }
}

export async function createRomanDictionaries(kalams: Kalam[]): Promise<RomanDictionaries> {
  const hindiPairs: [string, string][] = [];
  const urduPairs: [string, string][] = [];

  for (let kalamIndex = 0; kalamIndex < kalams.length; kalamIndex += 1) {
    const kalam = kalams[kalamIndex];
    if (!kalam.versesRo?.length) continue;

    if (kalam.versesHi?.length) {
      for (let index = 0; index < Math.min(kalam.versesHi.length, kalam.versesRo.length); index += 1) {
        const source = kalam.versesHi[index].ur;
        const sourceIndex = kalam.versesUr?.findIndex((sher) => sameSher(sher, source)) ?? -1;
        const alignedIndex = sourceIndex >= 0 && kalam.versesUr?.length === kalam.versesRo.length
          ? sourceIndex
          : kalam.versesHi.length === kalam.versesRo.length
            ? index
            : -1;
        if (alignedIndex >= 0) {
          addAlignedPairs(hindiPairs, kalam.versesHi[index].hi, kalam.versesRo[alignedIndex]);
        }
      }

      if (kalamIndex % 4 === 3) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }

    if (kalam.versesUr?.length === kalam.versesRo.length) {
      for (let index = 0; index < kalam.versesUr.length; index += 1) {
        addAlignedPairs(urduPairs, kalam.versesUr[index], kalam.versesRo[index]);
      }
    }
  }

  return {
    hindi: learnDictionary(hindiPairs),
    urdu: learnDictionary(urduPairs),
  };
}

function romanizeHindiWord(word: string): string {
  const chars = Array.from(word);
  let result = "";
  let consonantPending = false;

  for (let index = 0; index < chars.length; index += 1) {
    let char = chars[index];
    if (char === "़") continue;
    if (chars[index + 1] === "़" && DEVANAGARI_ROMAN[char + "़"]) {
      char += "़";
      index += 1;
    }

    const mapped = DEVANAGARI_ROMAN[char];
    if (mapped !== undefined) {
      const isIndependentVowel = "अआइईउऊऋएऐओऔ".includes(char);
      const isMatra = "ािीुूृेैोौॉॅ".includes(char);
      const isConsonant = !isIndependentVowel && !isMatra && !"ंँः".includes(char);
      if (consonantPending && (isIndependentVowel || isConsonant)) result += "a";
      result += mapped;
      consonantPending = isConsonant;
    } else if (char === "्") {
      consonantPending = false;
    } else if (char === "।" || char === "॥") {
      if (consonantPending) result += "a";
      consonantPending = false;
    }
  }

  if (consonantPending) result += "a";
  return result;
}

function romanizeUrduWord(word: string): string {
  return Array.from(word).map((char) => URDU_ROMAN[char] ?? "").join("");
}

function romanizeLine(line: string, lang: "hi" | "ur", dictionary: Map<string, string>): string {
  const parts = line.split(/(\s+|[.,!?;:()[\]{}"'’‘`´\-–—_/\\،؛؟۔]+)/);
  return parts.map((part) => {
    if (!part || /^[\s.,!?;:()[\]{}"'’‘`´\-–—_/\\،؛؟۔]+$/.test(part)) return part;
    const key = normalizeText(part).replace(/\s+/g, "");
    const learned = dictionary.get(key);
    if (learned) return learned;
    return lang === "hi" ? romanizeHindiWord(part) : romanizeUrduWord(part);
  }).join("");
}

function sameSher(left: Sher, right: Sher): boolean {
  return normalizeText(`${left.m1} ${left.m2}`) === normalizeText(`${right.m1} ${right.m2}`);
}

function authoredRomanLine(
  kalam: Kalam,
  lang: Lang,
  verseIndex: number,
  part: "m1" | "m2",
): string | undefined {
  const roman = kalam.versesRo;
  if (!roman?.length) return undefined;

  if (lang === "en" && kalam.versesEn?.length === roman.length) {
    return roman[verseIndex]?.[part];
  }
  if (lang === "ur" && kalam.versesUr?.length === roman.length) {
    return roman[verseIndex]?.[part];
  }
  if (lang !== "hi" || !kalam.versesHi?.[verseIndex]) return undefined;

  const sourceUrdu = kalam.versesHi[verseIndex].ur;
  const urduIndex = kalam.versesUr?.findIndex((sher) => sameSher(sher, sourceUrdu)) ?? -1;
  const alignedIndex = urduIndex >= 0
    ? urduIndex
    : kalam.versesHi.length === kalam.versesUr?.length
      ? verseIndex
      : -1;
  if (alignedIndex < 0 || kalam.versesUr?.length !== roman.length) return undefined;
  return roman[alignedIndex]?.[part];
}

export function romanAliasForLine(
  kalam: Kalam,
  lang: Lang,
  verseIndex: number,
  part: "m1" | "m2",
  line: string,
  dictionaries: RomanDictionaries,
): SearchAlias[] {
  const authored = authoredRomanLine(kalam, lang, verseIndex, part)?.trim();
  if (authored) return [{ text: authored, kind: "roman" }];
  if (lang !== "hi" && lang !== "ur") return [];

  const dictionary = dictionaries[lang === "hi" ? "hindi" : "urdu"];
  const generated = romanizeLine(line, lang, dictionary).trim();
  return generated ? [{ text: generated, kind: "generated" }] : [];
}

export function generatedRomanAlias(
  line: string,
  lang: Lang,
  dictionaries: RomanDictionaries,
): SearchAlias[] {
  if (lang !== "hi" && lang !== "ur") return [];
  const dictionary = dictionaries[lang === "hi" ? "hindi" : "urdu"];
  const generated = romanizeLine(line, lang, dictionary).trim();
  return generated ? [{ text: generated, kind: "generated" }] : [];
}
