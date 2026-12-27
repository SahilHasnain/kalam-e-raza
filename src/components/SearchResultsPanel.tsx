import { SearchResultsList } from "@/src/components/SearchResultsList";
import { colors, spacing } from "@/src/constants/theme";
import { KALAM_SEARCH_DB_NAME, KALAM_SEARCH_SCHEMA_VERSION } from "@/src/search/databaseVersion";
import { SQLiteProvider, type SQLiteDatabase } from "expo-sqlite";
import { createContext, useContext, useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSearch } from "@/src/search/useSearch";
import type { SearchScope } from "@/src/search/types";
import type { Lang } from "@/src/types";

type Props = {
  query: string;
  scope: SearchScope;
  lang: Lang;
  allowedKalamIds: Set<string>;
  onKalamPress: (kalamId: string) => void;
  onVersePress: (kalamId: string, verseIndex: number, matches: number[]) => void;
  onSearchInSharah: () => void;
  onClear: () => void;
};

const SearchResultsPropsContext = createContext<Props | null>(null);

const initSearchDatabase = async (db: SQLiteDatabase) => {
  const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  if (version?.user_version !== KALAM_SEARCH_SCHEMA_VERSION) {
    throw new Error(`Unsupported Kalam search database version: ${version?.user_version ?? "unknown"}`);
  }
  await db.execAsync("PRAGMA query_only = ON");
};

export function SearchResultsPanel(props: Props) {
  return (
    <SearchResultsPropsContext.Provider value={props}>
      <SQLiteProvider
        databaseName={KALAM_SEARCH_DB_NAME}
        assetSource={{ assetId: require("../../assets/kalam-search-v1.db") }}
        onInit={initSearchDatabase}
      >
        <SearchResultsContent />
      </SQLiteProvider>
    </SearchResultsPropsContext.Provider>
  );
}

function SearchResultsContent() {
  const props = useContext(SearchResultsPropsContext);
  if (!props) throw new Error("Search results must be inside SearchResultsPanel.");
  const {
    query,
    scope,
    lang,
    allowedKalamIds,
    onKalamPress,
    onVersePress,
    onSearchInSharah,
    onClear,
  } = props;
  const { results, searched, loading } = useSearch(query, scope, lang);
  const filteredResults = useMemo(
    () => ({
      kalams: results.kalams.filter((hit) => allowedKalamIds.has(hit.id)),
      verses: results.verses.filter((hit) => allowedKalamIds.has(hit.kalamId)),
    }),
    [results, allowedKalamIds],
  );
  const hasResults = filteredResults.kalams.length > 0 || filteredResults.verses.length > 0;

  if (!searched) return null;
  if (loading) {
    return (
      <View style={{ alignItems: "center", marginTop: 60, paddingHorizontal: spacing.xl }}>
        <ActivityIndicator size="large" color={colors.gold} />
        <Text style={{ fontSize: 14, color: colors.gray500, marginTop: spacing.md }}>
          Searching...
        </Text>
      </View>
    );
  }
  if (hasResults) {
    return (
      <SearchResultsList
        results={filteredResults}
        query={query}
        scope={scope}
        onKalamPress={onKalamPress}
        onVersePress={onVersePress}
        onSearchInSharah={onSearchInSharah}
      />
    );
  }

  return (
    <View style={{ alignItems: "center", marginTop: 60, paddingHorizontal: spacing.xl }}>
      <Text style={{ fontSize: 16, color: colors.gray500, textAlign: "center" }}>
        No results for “{query.trim()}”
      </Text>
      <Pressable onPress={onClear} hitSlop={8} style={{ marginTop: spacing.md }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: colors.primary }}>
          Clear search
        </Text>
      </Pressable>
    </View>
  );
}
