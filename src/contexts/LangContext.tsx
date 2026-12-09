import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Lang } from "@/src/types";

const LANGUAGE_STORAGE_KEY = "@kalam-e-raza/preferred-language";
const SUPPORTED_LANGUAGES: Lang[] = ["ur", "hi", "ro", "en"];

function isLang(value: string | null): value is Lang {
  return value !== null && SUPPORTED_LANGUAGES.includes(value as Lang);
}

type LangContextType = {
  lang: Lang;
  setLang: (lang: Lang) => void;
};

const LangContext = createContext<LangContextType>({
  lang: "ro",
  setLang: () => {},
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setCurrentLang] = useState<Lang>("ro");
  const userChangedLanguage = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((storedLanguage) => {
        if (active && !userChangedLanguage.current && isLang(storedLanguage)) {
          setCurrentLang(storedLanguage);
        }
      })
      .catch((error: unknown) => {
        console.warn("Unable to load the saved language preference", error);
      });

    return () => {
      active = false;
    };
  }, []);

  const setLang = useCallback((nextLanguage: Lang) => {
    userChangedLanguage.current = true;
    setCurrentLang(nextLanguage);
    AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage).catch((error: unknown) => {
      console.warn("Unable to save the language preference", error);
    });
  }, []);

  return (
    <LangContext.Provider value={{ lang, setLang }}>
      {children}
    </LangContext.Provider>
  );
}

export function useLang() {
  return useContext(LangContext);
}
