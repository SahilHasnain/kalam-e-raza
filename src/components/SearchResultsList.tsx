import { NastaliqText } from "@/src/components/NastaliqText";
import { borderRadius, colors, spacing } from "@/src/constants/theme";
import { FONT_NASTALIQ, FONT_DEVANAGARI } from "@/src/constants/fonts";
import { kalamTitle } from "@/src/constants/languages";
import { highlightMatch } from "@/src/search/normalize";
import type { KalamSearchHit, SearchResults, SearchScope, VerseSearchHit } from "@/src/search/types";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

type Props = {
  results: SearchResults;
  query: string;
  scope: SearchScope;
  onKalamPress: (id: string) => void;
  onVersePress: (kalamId: string, verseIndex: number, matches: number[]) => void;
  onSearchInSharah: () => void;
};

export function SearchResultsList({
  results,
  query,
  scope,
  onKalamPress,
  onVersePress,
  onSearchInSharah,
}: Props) {
  const matchesByKalam = new Map<string, number[]>();
  for (const hit of results.verses) {
    const matches = matchesByKalam.get(hit.kalamId) ?? [];
    if (matches.length < 12) matches.push(hit.verseIndex);
    matchesByKalam.set(hit.kalamId, matches);
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.xl, gap: spacing.md, paddingBottom: 100 }}
    >
      {scope !== "verses" && results.kalams.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Kalams · {results.kalams.length}</Text>
          {results.kalams.map((hit) => (
            <KalamResultCard key={hit.id} hit={hit} query={query} onPress={onKalamPress} />
          ))}
        </View>
      ) : null}

      {scope !== "kalams" && results.verses.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Verses · {results.verses.length}</Text>
          {results.verses.map((hit) => (
            <VerseResultCard
              key={hit.id}
              hit={hit}
              query={query}
              matches={matchesByKalam.get(hit.kalamId) ?? []}
              onPress={onVersePress}
            />
          ))}
        </View>
      ) : null}

      <Pressable onPress={onSearchInSharah} hitSlop={8} style={styles.sharahLink}>
        <Text style={styles.sharahLinkText}>Search “{query.trim()}” in Sharah →</Text>
      </Pressable>
    </ScrollView>
  );
}

function KalamResultCard({
  hit,
  query,
  onPress,
}: {
  hit: KalamSearchHit;
  query: string;
  onPress: (id: string) => void;
}) {
  return (
    <Pressable onPress={() => onPress(hit.id)} style={styles.card} accessibilityRole="button">
      <NastaliqText style={styles.kalamTitle} numberOfLines={2}>
        {kalamTitle(hit.kalam, hit.lang) || hit.id}
      </NastaliqText>
      {hit.match.alias ? (
        <Text style={styles.aliasMatch} numberOfLines={2}>
          <Text>Matched in Roman: </Text>
          {highlightMatch(hit.match.alias.text, query).map((segment, index) => (
            <Text key={index} style={segment.match ? styles.highlight : undefined}>
              {segment.text}
            </Text>
          ))}
        </Text>
      ) : null}
      <View style={styles.cardFooter}>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {hit.kalam.category ?? "Naat"} · {hit.lang.toUpperCase()}
        </Text>
        <Text style={styles.matchCount}>
          {hit.matchedVerses} {hit.matchedVerses === 1 ? "verse" : "verses"}
        </Text>
      </View>
    </Pressable>
  );
}

function VerseResultCard({
  hit,
  query,
  matches,
  onPress,
}: {
  hit: VerseSearchHit;
  query: string;
  matches: number[];
  onPress: (kalamId: string, verseIndex: number, matches: number[]) => void;
}) {
  const isUrdu = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(hit.line);
  const isHindi = /[\u0900-\u097F]/.test(hit.line);
  const segments = highlightMatch(hit.line, query);

  return (
    <Pressable
      onPress={() => onPress(hit.kalamId, hit.verseIndex, matches)}
      style={styles.card}
      accessibilityRole="button"
    >
      <Text
        style={[
          styles.verseLine,
          isUrdu && { fontFamily: FONT_NASTALIQ, lineHeight: 40, textAlign: "right", writingDirection: "rtl" },
          isHindi && { fontFamily: FONT_DEVANAGARI, lineHeight: 30 },
        ]}
      >
        {segments.map((segment, index) =>
          segment.match ? (
            <Text key={index} style={styles.highlight}>
              {segment.text}
            </Text>
          ) : (
            <Text key={index}>{segment.text}</Text>
          ),
        )}
      </Text>
      {hit.companion ? (
        <Text style={styles.companion} numberOfLines={2}>
          {hit.companion}
        </Text>
      ) : null}
      {hit.match.alias ? (
        <Text style={styles.aliasMatch} numberOfLines={2}>
          <Text>Matched in Roman: </Text>
          {highlightMatch(hit.match.alias.text, query).map((segment, index) => (
            <Text key={index} style={segment.match ? styles.highlight : undefined}>
              {segment.text}
            </Text>
          ))}
        </Text>
      ) : null}
      <View style={styles.cardFooter}>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {kalamTitle(hit.kalam, hit.lang) || hit.kalamId} · {hit.lang.toUpperCase()}
        </Text>
        <Text style={styles.verseNumber}>#{hit.verseIndex + 1}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.goldLight,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.gray200,
    padding: spacing.md,
  },
  kalamTitle: {
    color: colors.ivory,
    fontSize: 15,
    fontWeight: "600",
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  cardMeta: {
    flex: 1,
    color: colors.gray400,
    fontSize: 11,
  },
  matchCount: {
    color: colors.goldLight,
    fontSize: 11,
    fontWeight: "700",
  },
  verseLine: {
    color: colors.ivory,
    fontSize: 16,
    lineHeight: 28,
  },
  highlight: {
    color: colors.gold,
    fontWeight: "700",
  },
  companion: {
    color: colors.mist,
    fontSize: 12,
    lineHeight: 20,
    marginTop: spacing.xs,
  },
  aliasMatch: {
    color: colors.gold,
    fontSize: 12,
    lineHeight: 18,
    marginTop: spacing.xs,
  },
  verseNumber: {
    color: colors.goldLight,
    fontSize: 11,
    fontWeight: "700",
  },
  sharahLink: {
    alignSelf: "center",
    paddingVertical: spacing.md,
  },
  sharahLinkText: {
    color: colors.goldLight,
    fontSize: 13,
    fontWeight: "600",
  },
});
