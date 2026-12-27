import { useEffect, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { searchKalams } from "@/src/search";
import type { SearchResults, SearchScope } from "@/src/search/types";
import type { Lang } from "@/src/types";

const EMPTY: SearchResults = { kalams: [], verses: [] };

export function useSearch(query: string, scope: SearchScope, lang: Lang) {
  const db = useSQLiteContext();
  const [results, setResults] = useState<SearchResults>(EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(EMPTY);
      setLoading(false);
      return;
    }

    let active = true;
    setResults(EMPTY);
    setLoading(true);
    const timer = setTimeout(() => {
      searchKalams(db, q, scope, lang, () => active)
        .then((nextResults) => {
          if (active) setResults(nextResults);
        })
        .catch((error: unknown) => {
          if (active) console.error("Search query failed", error);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [db, query, scope, lang]);

  return { results, searched: Boolean(query.trim()), loading };
}
