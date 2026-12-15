import { kalamTitle, kalamVerseLang, kalamVisibleInLang } from "@/src/constants/languages";
import { normalizeText } from "@/src/search/normalize";
import { createRomanDictionaries, generatedRomanAlias, romanAliasForLine } from "@/src/search/aliases";
import type { SearchAlias, SearchDoc } from "@/src/search/types";
import type { Kalam, Lang, Sher } from "@/src/types";

export type SearchIndexDocument = Omit<SearchDoc, "id"> & {
  id: number;
  visibleIn: Lang[];
};

const LANGUAGES: Lang[] = ["ur", "hi", "ro", "en"];

export async function buildSearchDocuments(kalams: Kalam[]): Promise<SearchIndexDocument[]> {
  const docs: SearchIndexDocument[] = [];
  const dictionaries = await createRomanDictionaries(kalams);

  const addDoc = (doc: Omit<SearchDoc, "id">, visibleIn: Lang[]): void => {
    if (visibleIn.length === 0) return;
    docs.push({ ...doc, id: docs.length, visibleIn });
  };

  for (let kalamIndex = 0; kalamIndex < kalams.length; kalamIndex += 1) {
    const kalam = kalams[kalamIndex];
    for (const lang of LANGUAGES) {
      if (!kalamVisibleInLang(kalam, lang)) continue;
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
      }, [lang]);
    }

    const verseSources: { lang: Lang; shers: Sher[] }[] = [
      { lang: "ur", shers: kalam.versesUr ?? [] },
      { lang: "ro", shers: kalam.versesRo ?? [] },
      { lang: "en", shers: kalam.versesEn ?? [] },
      { lang: "hi", shers: (kalam.versesHi ?? []).map((entry) => entry.hi) },
    ];

    for (const { lang, shers } of verseSources) {
      const visibleIn = LANGUAGES.filter(
        (displayLang) =>
          kalamVisibleInLang(kalam, displayLang) &&
          kalamVerseLang(kalam, displayLang) === lang,
      );
      if (visibleIn.length === 0) continue;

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
          }, visibleIn);
        });
      });
    }

    if (kalamIndex % 2 === 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return docs;
}
