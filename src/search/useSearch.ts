import { useEffect, useState } from "react";
import { searchKalams } from "@/src/search";
import type { SearchResults, SearchScope } from "@/src/search/types";
import type { Lang } from "@/src/types";

const EMPTY: SearchResults = { kalams: [], verses: [] };

export function useSearch(query: string, scope: SearchScope, lang: Lang) {
  const [results, setResults] = useState<SearchResults>(EMPTY);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(EMPTY);
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      searchKalams(q, scope, lang, () => active)
        .then((nextResults) => {
          if (active) setResults(nextResults);
        })
        .catch((error: unknown) => {
          if (active) console.error("Search index could not be built", error);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, scope, lang]);

  return { results, searched: Boolean(query.trim()) };
}
