import { useEffect, useState } from "react";
import { searchKalams } from "@/src/search";
import type { SearchResults, SearchScope } from "@/src/search/types";

const EMPTY: SearchResults = { kalams: [], verses: [] };

export function useSearch(query: string, scope: SearchScope) {
  const [results, setResults] = useState<SearchResults>(EMPTY);

  useEffect(() => {
    const q = query.trim();
    const timer = setTimeout(() => {
      setResults(q ? searchKalams(q, scope) : EMPTY);
    }, q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [query, scope]);

  return { results, searched: Boolean(query.trim()) };
}
