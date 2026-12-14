export type TextSegment = {
  text: string;
  match: boolean;
};

const FOLD: Record<string, string> = {
  "\u0623": "\u0627",
  "\u0625": "\u0627",
  "\u0622": "\u0627",
  "\u0671": "\u0627",
  "\u0649": "\u064A",
  "\u06CC": "\u064A",
  "\u06D2": "\u064A",
  "\u0643": "\u06A9",
  "\u0629": "\u0647",
};

const FOLD_RE = /[\u0623\u0625\u0622\u0671\u0649\u06CC\u06D2\u0643\u0629]/g;
const MARK_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200D\uFEFF]/g;
const LATIN_MARK_RE = /[\u0300-\u036f]/g;
const DEVANAGARI_MARK_RE = /[\u093C\u0951-\u0957]/g;
const PUNCT_RE = /[\s.,!?;:()[\]{}"'’‘`´\-–—_/\\،؛؟۔]+/g;
const TOKEN_RE = /[^\s.,!?;:()[\]{}"'’‘`´\-–—_/\\،؛؟۔]+/g;

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(FOLD_RE, (char) => FOLD[char] ?? char)
    .replace(MARK_RE, "")
    .replace(DEVANAGARI_MARK_RE, "")
    .replace(LATIN_MARK_RE, "")
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(PUNCT_RE, " ")
    .trim();
}

export function phoneticNormalizeText(value: string): string {
  const normalized = normalizeText(value);
  if (!/[a-z]/i.test(normalized)) return normalized;

  return normalized
    .replace(/chh/g, "c")
    .replace(/ch/g, "c")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/ph/g, "f")
    .replace(/sh/g, "s")
    .replace(/[qx]/g, "k")
    .replace(/z/g, "j")
    .replace(/w/g, "v")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/ai|ei/g, "e")
    .replace(/au/g, "o")
    .replace(/v/g, "u")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/([bcdfghjklmnpqrstvwxyz])a(?=[bcdfghjklmnpqrstvwxyz])/g, "$1")
    .replace(/a(?= |$)/g, "")
    .trim();
}

export function highlightMatch(original: string, query: string): TextSegment[] {
  const normalized = normalizeText(query);
  if (!normalized) return [{ text: original, match: false }];
  const terms = normalized.split(" ").filter(Boolean);
  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const match of original.matchAll(TOKEN_RE)) {
    const start = match.index ?? 0;
    const token = match[0];
    const normalizedToken = normalizeText(token);
    if (!normalizedToken || !terms.every((term) => normalizedToken.includes(term))) continue;
    if (start > cursor) segments.push({ text: original.slice(cursor, start), match: false });
    segments.push({ text: token, match: true });
    cursor = start + token.length;
  }

  if (cursor < original.length) segments.push({ text: original.slice(cursor), match: false });
  return segments.length > 0 ? segments : [{ text: original, match: false }];
}
