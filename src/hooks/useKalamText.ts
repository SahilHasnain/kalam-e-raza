import {
  kalamIsRtl,
  kalamTitle,
  kalamVerses,
  kalamVisibleInLang,
} from "@/src/constants/languages";
import { useLang } from "@/src/contexts/LangContext";
import type { Kalam, Sher } from "@/src/types";

export function useKalamText() {
  const { lang } = useLang();

  function title(kalam: Kalam): string {
    return kalamTitle(kalam, lang);
  }

  function verses(kalam: Kalam): Sher[] {
    return kalamVerses(kalam, lang);
  }

  function poetName(kalam: Kalam): string {
    switch (lang) {
      case "ur": return kalam.poetName;
      case "hi": return kalam.poetName;
      case "ro": return kalam.poetNameRo;
      case "en": return kalam.poetNameEn;
    }
  }

  function isRtl(kalam: Kalam): boolean {
    return kalamIsRtl(kalam, lang);
  }

  /**
   * False when the selected language has no authored text for this kalam,
   * meaning it would render as raw Urdu script. Used to hide Urdu-only
   * naats from lists while browsing in Hindi/roman/english mode.
   */
  function availableInLang(kalam: Kalam): boolean {
    return kalamVisibleInLang(kalam, lang);
  }

  return { title, verses, poetName, isRtl, availableInLang };
}
