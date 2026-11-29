import { KalamCard } from "@/src/components/KalamCard";
import { LangSwitcher } from "@/src/components/LangSwitcher";
import { NastaliqText } from "@/src/components/NastaliqText";
import { SearchBar } from "@/src/components/SearchBar";
import { SearchResultsList } from "@/src/components/SearchResultsList";
import { borderRadius, colors, spacing } from "@/src/constants/theme";
import { t } from "@/src/constants/translations";
import { useLang } from "@/src/contexts/LangContext";
import { useRecent } from "@/src/contexts/RecentContext";
import { kalams } from "@/src/data";
import { useKalamText } from "@/src/hooks/useKalamText";
import { useSearch } from "@/src/search/useSearch";
import type { SearchScope } from "@/src/search/types";
import type { KalamCategory } from "@/src/types";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, Text, View } from "react-native";

const CATEGORY_LABELS: Record<KalamCategory | "all", string> = {
  all: "All",
  naat: "Naat",
  manqabat: "Manqabat",
  salaam: "Salaam",
};

const SCOPES: { key: SearchScope; label: string }[] = [
  { key: "all", label: "All" },
  { key: "kalams", label: "Kalams" },
  { key: "verses", label: "Verses" },
];

export default function HomeScreen() {
  const router = useRouter();
  const { lang } = useLang();
  const uiLang = lang === "ro" ? "en" : lang;
  const { availableInLang } = useKalamText();
  const { recent } = useRecent();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [selectedCategory, setSelectedCategory] = useState<KalamCategory | "all">("all");

  const availableKalams = useMemo(
    () => kalams.filter((k) => availableInLang(k)),
    [availableInLang],
  );

  const { results: searchResults, searched } = useSearch(search, scope);

  const filtered = useMemo(
    () =>
      selectedCategory === "all"
        ? availableKalams
        : availableKalams.filter((kalam) => kalam.category === selectedCategory),
    [availableKalams, selectedCategory],
  );

  const filteredSearchResults = useMemo(() => {
    const allowed = (id: string) => {
      const kalam = kalams.find((item) => item.id === id);
      if (!kalam) return false;
      return (
        availableInLang(kalam) &&
        (selectedCategory === "all" || kalam.category === selectedCategory)
      );
    };
    return {
      kalams: searchResults.kalams.filter((hit) => allowed(hit.id)),
      verses: searchResults.verses.filter((hit) => allowed(hit.kalamId)),
    };
  }, [searchResults, availableInLang, selectedCategory]);

  const hasSearchResults =
    filteredSearchResults.kalams.length > 0 || filteredSearchResults.verses.length > 0;

  const recentlyViewed = useMemo(
    () => recent
      .map((id) => availableKalams.find((kalam) => kalam.id === id))
      .filter((kalam): kalam is (typeof availableKalams)[number] => Boolean(kalam)),
    [recent, availableKalams],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream }}>
      {/* Gradient Header */}
      <LinearGradient
        colors={[colors.primaryDark, colors.primary, colors.primaryDark]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          paddingTop: spacing["3xl"],
          paddingHorizontal: spacing.xl,
          paddingBottom: spacing.lg,
        }}
      >
        {/* Decorative circles */}
        <View
          style={{
            position: "absolute",
            width: 120,
            height: 120,
            borderRadius: 60,
            backgroundColor: colors.gold,
            top: -30,
            left: -40,
            opacity: 0.06,
          }}
        />
        <View
          style={{
            position: "absolute",
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: colors.gold,
            top: 20,
            right: -20,
            opacity: 0.05,
          }}
        />

        {/* Top bar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <View style={{ width: 36, height: 36, borderRadius: 10, overflow: "hidden" }}>
              <Image
                source={require("../../assets/images/icon.png")}
                style={{ width: 37, height: 37, position: "absolute", left: -0.5, top: -0.5 }}
              />
            </View>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.gold }}>
              Kalam-e-Raza
            </Text>
          </View>
          <LangSwitcher />
        </View>

        {/* Search bar */}
        <View style={{ marginTop: spacing.md }}>
          <SearchBar
            variant="header"
            value={search}
            onChangeText={setSearch}
            placeholder="Search kalams or verses..."
          />
        </View>
        {searched ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.sm, marginTop: spacing.md }}
          >
            {SCOPES.map((item) => {
              const isSelected = scope === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setScope(item.key)}
                  style={{
                    borderRadius: borderRadius.full,
                    borderWidth: 1,
                    borderColor: isSelected ? colors.gold : colors.surfaceRaised,
                    backgroundColor: isSelected ? colors.gold : colors.surfaceRaised,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs,
                  }}
                >
                  <Text style={{ color: isSelected ? colors.primaryDark : colors.ivory, fontSize: 12, fontWeight: "700" }}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Availability line */}
        {availableKalams.length < kalams.length && (
          <Text style={{ fontSize: 12, color: colors.goldLight, marginTop: spacing.sm, opacity: 0.9 }}>
            {`${availableKalams.length} Kalams · ${t.langName[uiLang]}`}
          </Text>
        )}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm, marginTop: spacing.md }}
        >
          {(["all", "naat", "manqabat", "salaam"] as const).map((category) => {
            const isSelected = selectedCategory === category;
            const label = CATEGORY_LABELS[category];
            return (
              <Pressable
                key={category}
                onPress={() => setSelectedCategory(category)}
                style={{
                  borderRadius: borderRadius.full,
                  borderWidth: 1,
                  borderColor: isSelected ? colors.gold : colors.surfaceRaised,
                  backgroundColor: isSelected ? colors.gold : colors.surfaceRaised,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                }}
              >
                <Text style={{ color: isSelected ? colors.primaryDark : colors.ivory, fontSize: 12, fontWeight: "700" }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </LinearGradient>

      {searched ? (
        hasSearchResults ? (
          <SearchResultsList
            results={filteredSearchResults}
            query={search}
            scope={scope}
            onKalamPress={(kalamId) => router.push(`/kalam/${kalamId}`)}
            onVersePress={(kalamId, verseIndex, matches) =>
              router.push({
                pathname: "/kalam/[id]",
                params: {
                  id: kalamId,
                  verse: String(verseIndex),
                  matches: matches.join(","),
                },
              })
            }
            onSearchInSharah={() =>
              router.push({ pathname: "/(tabs)/sharah", params: { q: search.trim() } })
            }
          />
        ) : (
          <View style={{ alignItems: "center", marginTop: 60, paddingHorizontal: spacing.xl }}>
            <Text style={{ fontSize: 16, color: colors.gray500, textAlign: "center" }}>
              No results for “{search.trim()}”
            </Text>
            <Pressable onPress={() => setSearch("")} hitSlop={8} style={{ marginTop: spacing.md }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: colors.primary }}>
                Clear search
              </Text>
            </Pressable>
          </View>
        )
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: spacing.xl,
            gap: spacing.md,
            paddingBottom: 100,
          }}
          ListHeaderComponent={recentlyViewed.length > 0 && selectedCategory === "all" ? (
            <View style={{ marginBottom: spacing.lg }}>
              <NastaliqText
                isRtl={lang === "ur"}
                style={{ color: colors.ivory, fontSize: 18, fontWeight: "700", marginBottom: spacing.md }}
              >
                Recently viewed
              </NastaliqText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }}>
                {recentlyViewed.map((kalam) => (
                  <View key={kalam.id} style={{ width: 220 }}>
                    <KalamCard compact kalam={kalam} onPress={() => router.push(`/kalam/${kalam.id}`)} />
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}
          ListEmptyComponent={
            <View style={{ alignItems: "center", marginTop: 60, paddingHorizontal: spacing.xl }}>
              <Text style={{ fontSize: 16, color: colors.gray500, textAlign: "center" }}>
                No kalams found
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <KalamCard
              kalam={item}
              onPress={() => router.push(`/kalam/${item.id}`)}
            />
          )}
        />
      )}
    </View>
  );
}
