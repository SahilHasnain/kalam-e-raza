import { KalamCard } from "@/src/components/KalamCard";
import { LangSwitcher } from "@/src/components/LangSwitcher";
import { NastaliqText } from "@/src/components/NastaliqText";
import { SearchBar, type SearchSelection } from "@/src/components/SearchBar";
import { SearchResultsList } from "@/src/components/SearchResultsList";
import { borderRadius, colors, spacing } from "@/src/constants/theme";
import { t } from "@/src/constants/translations";
import { useLang } from "@/src/contexts/LangContext";
import { useRecent } from "@/src/contexts/RecentContext";
import { kalams } from "@/src/data";
import { getSharahSectionId } from "@/src/data/sharaheKalam";
import { naatRecitationMap, youtubeMap } from "@/src/data/youtube";
import { useKalamText } from "@/src/hooks/useKalamText";
import { useSearch } from "@/src/search/useSearch";
import { useNavigation } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { SearchScope } from "@/src/search/types";
import type { KalamCategory } from "@/src/types";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState, useEffect } from "react";
import { UrduKeyboard } from "@/src/components/UrduKeyboard";
import { BackHandler, FlatList, Image, Keyboard, Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { TextInput as TextInputType } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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

type ContentFilter = "all" | "sharah" | "recitation" | "explanation";
const CONTENT_FILTERS: { key: ContentFilter; label: string }[] = [
  { key: "all", label: "All content" },
  { key: "sharah", label: "Sharah" },
  { key: "recitation", label: "Naat Recitation" },
  { key: "explanation", label: "Video Explanation" },
];

function matchesContentFilter(kalamId: string, filter: ContentFilter) {
  switch (filter) {
    case "sharah":
      return getSharahSectionId(kalamId) !== null;
    case "recitation":
      return (naatRecitationMap[kalamId]?.length ?? 0) > 0;
    case "explanation":
      return (youtubeMap[kalamId]?.length ?? 0) > 0;
    default:
      return true;
  }
}

export default function HomeScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { lang } = useLang();
  const uiLang = lang === "ro" ? "en" : lang;
  const { availableInLang } = useKalamText();
  const { recent } = useRecent();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [selectedCategory, setSelectedCategory] = useState<KalamCategory | "all">("all");
  const [contentFilter, setContentFilter] = useState<ContentFilter>("all");
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [urduKeyboardOpen, setUrduKeyboardOpen] = useState(false);
  const [romanInputMode, setRomanInputMode] = useState(false);
  const searchInputRef = useRef<TextInputType | null>(null);
  const searchSelectionRef = useRef<SearchSelection>({ start: 0, end: 0 });
  const searchKeyboardVisible = lang === "ur" && urduKeyboardOpen;

  useEffect(() => {
    navigation.setOptions({
      tabBarStyle: {
        backgroundColor: colors.surface,
        borderTopWidth: 1,
        borderTopColor: colors.gray200,
        paddingTop: 4,
        height: 60 + insets.bottom,
        paddingBottom: insets.bottom,
        display: searchKeyboardVisible ? "none" : "flex",
      },
    });
  }, [insets.bottom, navigation, searchKeyboardVisible]);

  useEffect(() => {
    if (!searchKeyboardVisible) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setUrduKeyboardOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [searchKeyboardVisible]);

  useEffect(() => {
    if (lang !== "ur") {
      setUrduKeyboardOpen(false);
      setRomanInputMode(false);
    }
  }, [lang]);

  const toggleUrduInputMode = () => {
    const useRoman = !romanInputMode;
    searchInputRef.current?.blur();
    Keyboard.dismiss();
    setRomanInputMode(useRoman);
    setUrduKeyboardOpen(!useRoman);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const availableKalams = useMemo(
    () => kalams.filter((k) => availableInLang(k)),
    [availableInLang],
  );

  const { results: searchResults, searched } = useSearch(search, scope, lang);

  const filtered = useMemo(
    () =>
      selectedCategory === "all"
        ? availableKalams
        : availableKalams.filter((kalam) => kalam.category === selectedCategory),
    [availableKalams, selectedCategory],
  );

  const filteredByContent = useMemo(
    () => filtered.filter((kalam) => matchesContentFilter(kalam.id, contentFilter)),
    [filtered, contentFilter],
  );

  const filteredSearchResults = useMemo(() => {
    const allowed = (id: string) => {
      const kalam = kalams.find((item) => item.id === id);
      if (!kalam) return false;
      return (
        availableInLang(kalam) &&
        (selectedCategory === "all" || kalam.category === selectedCategory) &&
        matchesContentFilter(kalam.id, contentFilter)
      );
    };
    return {
      kalams: searchResults.kalams.filter((hit) => allowed(hit.id)),
      verses: searchResults.verses.filter((hit) => allowed(hit.kalamId)),
    };
  }, [searchResults, availableInLang, selectedCategory, contentFilter]);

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
        colors={["#17130B", "#30230F", "#5A411C"]}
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
            placeholder={
              lang === "ur"
                ? "کلام یا اشعار تلاش کریں..."
                : lang === "hi"
                  ? "कलाम या शेर खोजें..."
                  : lang === "en"
                    ? "Search kalams or verses..."
                    : "Search kalams or verses..."
            }
            lang={lang}
            romanInput={romanInputMode}
            selectionRef={searchSelectionRef}
            inputRef={searchInputRef}
            onFocus={() => {
              if (lang === "ur" && !romanInputMode) setUrduKeyboardOpen(true);
            }}
          />
          {lang === "ur" ? (
            <Pressable
              onPress={toggleUrduInputMode}
              hitSlop={8}
              style={{ marginLeft: spacing.sm, paddingHorizontal: spacing.sm, height: 40, justifyContent: "center" }}
              accessibilityRole="button"
              accessibilityLabel={romanInputMode ? "Switch to Urdu keyboard" : "Switch to Roman input"}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
                <MaterialCommunityIcons name="keyboard-outline" size={18} color={colors.goldLight} />
                <Text style={{ color: colors.goldLight, fontSize: 12, fontWeight: "700" }}>
                  {romanInputMode ? "اردو" : "Roman"}
                </Text>
              </View>
            </Pressable>
          ) : null}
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
          data={filteredByContent}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: spacing.xl,
            gap: spacing.md,
            paddingBottom: 100,
          }}
          ListHeaderComponent={recentlyViewed.length > 0 && selectedCategory === "all" && contentFilter === "all" ? (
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

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={contentFilter === "all"
          ? "Filters, no content filter applied"
          : `Filters applied: ${CONTENT_FILTERS.find(({ key }) => key === contentFilter)?.label}`}
        onPress={() => setFilterSheetOpen(true)}
        style={{ position: "absolute", right: spacing.lg, bottom: urduKeyboardOpen ? 360 : spacing.xl, borderRadius: borderRadius.full, elevation: 8, shadowColor: colors.black, shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}
      >
        <View>
          <LinearGradient
            colors={[colors.goldLight, colors.gold, "#B8872D"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.45)" }}
          >
            <Text style={{ color: colors.primaryDark, fontSize: 23, fontWeight: "800", lineHeight: 26 }}>☷</Text>
            <Text style={{ color: colors.primaryDark, fontSize: 9, fontWeight: "800", letterSpacing: 0.5 }}>FILTER</Text>
          </LinearGradient>
          <View style={{ position: "absolute", top: -4, right: -7, minWidth: 26, height: 19, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: contentFilter === "all" ? colors.surfaceRaised : colors.primaryDark, borderWidth: 1, borderColor: contentFilter === "all" ? "rgba(255,255,255,0.65)" : colors.gold }}>
            <Text style={{ color: contentFilter === "all" ? colors.ivory : colors.goldLight, fontSize: 8, fontWeight: "800", letterSpacing: 0.3 }}>
              {contentFilter === "all" ? "OFF" : "ON"}
            </Text>
          </View>
        </View>
      </Pressable>

      <Modal
        visible={filterSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterSheetOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.48)" }}>
          <Pressable style={{ flex: 1 }} onPress={() => setFilterSheetOpen(false)} accessibilityLabel="Close filters" />
          <View style={{ backgroundColor: colors.cream, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing["3xl"], borderTopWidth: 1, borderColor: colors.gray200 }}>
            <View style={{ alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.28)", marginBottom: spacing.lg }} />
            <Text style={{ color: colors.primaryDark, fontSize: 19, fontWeight: "700", marginBottom: spacing.xs }}>Filter kalams</Text>
            <Text style={{ color: "rgba(255,255,255,0.58)", fontSize: 13, marginBottom: spacing.md }}>Show kalams with</Text>
            {CONTENT_FILTERS.map(({ key, label }) => {
              const isSelected = contentFilter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => { setContentFilter(key); setFilterSheetOpen(false); }}
                  style={{ minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, marginBottom: spacing.xs, borderRadius: borderRadius.md, backgroundColor: isSelected ? "rgba(212,162,76,0.13)" : colors.surface, borderWidth: 1, borderColor: isSelected ? colors.gold : colors.gray200 }}
                >
                  <Text style={{ color: isSelected ? colors.primaryDark : colors.ivory, fontSize: 15, fontWeight: isSelected ? "700" : "500" }}>{label}</Text>
                  {isSelected && <Text style={{ color: colors.gold, fontSize: 18, fontWeight: "800" }}>✓</Text>}
                </Pressable>
              );
            })}
            <Pressable onPress={() => setFilterSheetOpen(false)} style={{ alignItems: "center", paddingVertical: spacing.md, marginTop: spacing.xs }}>
              <Text style={{ color: "rgba(255,255,255,0.65)", fontSize: 14, fontWeight: "600" }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      {lang === "ur" && urduKeyboardOpen ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom, zIndex: 20, elevation: 20 }}>
          <UrduKeyboard
            value={search}
            selectionRef={searchSelectionRef}
            inputRef={searchInputRef}
            onChangeText={setSearch}
            onClose={() => setUrduKeyboardOpen(false)}
          />
        </View>
      ) : null}
    </View>
  );
}
