import { borderRadius, colors, spacing } from "@/src/constants/theme";
import { useFavorites } from "@/src/contexts/FavoritesContext";
import { useLang } from "@/src/contexts/LangContext";
import { kalams } from "@/src/data";
import { getSharahSectionId } from "@/src/data/sharaheKalam";
import { getVerseReferences, hasVerseReferences } from "@/src/data/verseReferences";
import type { HadithVerseLink, QuranVerseLink } from "@/src/data/verseReferences";
import { kalamVerses, sharahLanguage } from "@/src/constants/languages";
import { SHARAH_VERSE_EXPLANATION_INDEX } from "@/src/data/sharahVerseMap";
import { getBlocksBySectionNo, getSharahBookSlug } from "@/src/db/database";
import { useKalamText } from "@/src/hooks/useKalamText";
import { NastaliqText } from "@/src/components/NastaliqText";
import { queueCategoryReport } from "@/src/services/categoryReports";
import type { KalamCategory, Sher } from "@/src/types";

import { naatRecitationMap, verseClipMap, youtubeMap } from "@/src/data/youtube";
import { useRecent } from "@/src/contexts/RecentContext";

import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import YoutubePlayer from "react-native-youtube-iframe";
import * as Clipboard from "expo-clipboard";
import { useSQLiteContext } from "expo-sqlite";
import { Ionicons } from "@expo/vector-icons";

const CATEGORY_LABELS: Record<KalamCategory, string> = {
  naat: "Naat",
  manqabat: "Manqabat",
  salaam: "Salaam",
};

export default function KalamDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id, verse, matches } = useLocalSearchParams<{
    id: string;
    verse?: string;
    matches?: string;
  }>();
  const router = useRouter();
  const db = useSQLiteContext();
  const { lang } = useLang();
  const { title, verses: getVerses, poetName, isRtl } = useKalamText();
  const { isFavorite, toggleFavorite } = useFavorites();

  const [videoOpen, setVideoOpen] = useState(false);
  const [videoMode, setVideoMode] = useState<"explanation" | "recitation" | "verseClip">("explanation");
  const [activePart, setActivePart] = useState(0);
  const [activeClipVerse, setActiveClipVerse] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [sharahOpen, setSharahOpen] = useState(false);
  const [sharahLoading, setSharahLoading] = useState(false);
  const [sharahText, setSharahText] = useState("");
  const [sharahVerseNo, setSharahVerseNo] = useState<number | null>(null);
  const [refsVerseNo, setRefsVerseNo] = useState<number | null>(null);
  const [refTab, setRefTab] = useState<"quran" | "hadith">("quran");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<KalamCategory | null>(null);
  const [reportNote, setReportNote] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const [copiedVerse, setCopiedVerse] = useState<number | null>(null);
  const { recordRecent } = useRecent();
  const scrollRef = useRef<FlatList<Sher>>(null);
  const scrollRetryIndex = useRef<number | null>(null);
  const copyFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copyFeedbackTimer.current) clearTimeout(copyFeedbackTimer.current);
  }, []);

  const kalam = kalams.find((k) => k.id === id);
  const activeSher = verse !== undefined ? Number(verse) : null;
  const matchedShers = useMemo(
    () =>
      matches
        ? matches
            .split(",")
            .map(Number)
            .filter((value) => Number.isFinite(value) && value >= 0)
        : [],
    [matches],
  );

  useEffect(() => {
    if (
      activeSher === null ||
      !Number.isInteger(activeSher) ||
      activeSher < 0 ||
      !kalam ||
      activeSher >= kalamVerses(kalam, lang).length
    ) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToIndex({
        index: activeSher,
        animated: false,
        viewPosition: 0.1,
        viewOffset: 120,
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [activeSher, kalam, lang, id]);

  useEffect(() => {
    if (kalam) recordRecent(kalam.id);
  }, [kalam, recordRecent]);

  if (!kalam) {
    return (
      <View style={styles.notFoundContainer}>
        <Text style={styles.notFoundText}>Kalam not found</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.notFoundButton}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const favorited = isFavorite(kalam.id);
  const shes = getVerses(kalam);
  const textIsRtl = isRtl(kalam);
  const videoParts = [...(youtubeMap[kalam.id] ?? [])].sort((a, b) => a.partNumber - b.partNumber);
  const recitationIds = naatRecitationMap[kalam.id] ?? [];
  const activeVideoParts = videoMode === "recitation"
    ? recitationIds.map((id, index) => ({ id, partNumber: index + 1 }))
    : videoMode === "verseClip"
      ? (verseClipMap[kalam.id] ?? [])
          .filter((clip) => clip.verseNo === activeClipVerse)
          .map((clip, index) => ({ id: clip.id, partNumber: index + 1 }))
      : videoParts;
  const sharahSectionId = getSharahSectionId(kalam.id);
  const sharahVerseIndexes = SHARAH_VERSE_EXPLANATION_INDEX[kalam.id] ?? [];
  const activeReferences = refsVerseNo === null ? null : getVerseReferences(kalam.id, refsVerseNo);
  const activeReferenceVerse = refsVerseNo === null ? null : shes[refsVerseNo - 1] ?? null;
  const refTabs: ("quran" | "hadith")[] = activeReferences
    ? [
        ...(activeReferences.quran.length > 0 ? ["quran" as const] : []),
        ...(activeReferences.hadith.length > 0 ? ["hadith" as const] : []),
      ]
    : [];
  const activeRefTab = refTabs.includes(refTab) ? refTab : refTabs[0];
  const categories: KalamCategory[] = ["naat", "manqabat", "salaam"];

  const stepMatch = (delta: number) => {
    if (matchedShers.length === 0) return;
    const current = matchedShers.indexOf(activeSher ?? -1);
    const next = (current + delta + matchedShers.length) % matchedShers.length;
    router.setParams({ verse: String(matchedShers[next]) });
  };

  const openSharahVerse = async (verseNo: number) => {
    if (sharahSectionId === null) return;
    setSharahVerseNo(verseNo);
    setSharahText("");
    setSharahLoading(true);
    setSharahOpen(true);
    try {
      const preferredLanguage = sharahLanguage(lang);
      const bookSlug = await getSharahBookSlug(db, sharahSectionId, preferredLanguage);
      const explanationIndex = sharahVerseIndexes[verseNo - 1];
      if (!bookSlug) return;
      const blocks = await getBlocksBySectionNo(db, bookSlug, sharahSectionId);
      if (explanationIndex == null) {
        const poemPair = blocks.filter((block) => block.blockType === "poem").slice((verseNo - 1) * 2, verseNo * 2);
        if (poemPair.length) {
          setSharahText(`${poemPair.map((block) => block.text).join("\n")}\n\nNo separate explanation passage is available for this verse.`);
        }
        return;
      }
      const explanationBlocks = blocks.filter((block) => block.blockType === "explanation");
      const block = explanationBlocks[explanationIndex - 1];
      if (!block) return;
      const lines = block.text.split("\n");
      const isUrdu = bookSlug === "irfane-bakhshish";
      if (isUrdu) {
        while (lines.length > 0 && /^\s*(?:شرح|تشریح|تشریع)\s*[:：]?\s*$/u.test(lines[0])) lines.shift();
        setSharahText(lines.join("\n").trim());
      } else if (/^(?:mafhoom\s*[:-]*|मफ़हूम\s*:?-?)\s*$/iu.test(lines[0]?.trim() ?? "")) {
        setSharahText(lines.slice(1).join("\n").trim());
      } else {
        setSharahText(block.text.trim());
      }
    } catch {
      setSharahText("");
    } finally {
      setSharahLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        ref={scrollRef}
        data={shes}
        keyExtractor={(_, index) => String(index)}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 104 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={7}
        initialScrollIndex={activeSher ?? undefined}
        getItemLayout={(_, index) => ({
          length: 180,
          offset: 180 * index,
          index,
        })}
        ListHeaderComponent={
          <View>
            {/* Title Section with Ornamental Design */}
            <View style={styles.titleSection}>
              <View style={styles.ornamentTop}>
                <View style={styles.ornamentLine} />
                <View style={styles.ornamentDiamond} />
                <View style={styles.ornamentLine} />
              </View>

              <View style={styles.titleRow}>
                <View style={styles.titleTextArea}>
                  <NastaliqText style={[styles.title, textIsRtl && { writingDirection: "rtl" }]}>
                    {title(kalam)}
                  </NastaliqText>
                </View>

                <Pressable onPress={() => toggleFavorite(kalam.id)} hitSlop={12}>
                  <View style={[styles.titleFav, favorited && styles.titleFavFilled]}>
                    <Text style={[styles.titleFavHeart, favorited && styles.titleFavHeartFilled]}>
                      {favorited ? "♥" : "♡"}
                    </Text>
                  </View>
                </Pressable>
              </View>

              <View style={styles.ornamentBottom}>
                <View style={styles.ornamentLine} />
                <View style={styles.ornamentDiamond} />
                <View style={styles.ornamentLine} />
              </View>
            </View>

            <Pressable
              onPress={() => {
                setReportCategory(kalam.category ?? "naat");
                setReportSent(false);
                setReportOpen(true);
              }}
              style={styles.reportButton}
            >
              <Text style={styles.reportButtonText}>Report category</Text>
            </Pressable>

            {matchedShers.length > 1 ? (
              <View style={styles.matchNav}>
                <Pressable onPress={() => stepMatch(-1)} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.matchNavText}>‹ Match</Text>
                </Pressable>
                <Text style={styles.matchNavCount}>
                  {Math.max(1, matchedShers.indexOf(activeSher ?? -1) + 1)} / {matchedShers.length}
                </Text>
                <Pressable onPress={() => stepMatch(1)} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.matchNavText}>Match ›</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => (
          <View style={styles.verseDivider}>
            <View style={styles.verseDividerLine} />
            <View style={styles.verseDividerDot} />
            <View style={styles.verseDividerLine} />
          </View>
        )}
        renderItem={({ item: sher, index: si }) => (
          <View style={[styles.verseCard, activeSher === si && styles.verseCardActive]}>
                <View style={styles.verseCardTop}>
                  <View style={styles.verseActions}>
                    {(verseClipMap[kalam.id] ?? []).some((clip) => clip.verseNo === si + 1) && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Play verse ${si + 1} clip${(verseClipMap[kalam.id] ?? []).filter((clip) => clip.verseNo === si + 1).length > 1 ? `, ${(verseClipMap[kalam.id] ?? []).filter((clip) => clip.verseNo === si + 1).length} videos` : ""}`}
                        hitSlop={8}
                        onPress={() => {
                          setActiveClipVerse(si + 1);
                          setVideoMode("verseClip");
                          setActivePart(0);
                          setPlaying(false);
                          setVideoReady(false);
                          setVideoOpen(true);
                        }}
                        style={styles.copyVerseButton}
                      >
                        <Ionicons name="play" size={14} color={colors.goldLight} />
                      </Pressable>
                    )}
                    {sharahSectionId !== null && sharahVerseIndexes[si] !== undefined && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open Sharah for verse ${si + 1}`}
                        hitSlop={8}
                        onPress={() => void openSharahVerse(si + 1)}
                        style={styles.copyVerseButton}
                      >
                        <Ionicons name="book-outline" size={16} color={colors.goldLight} />
                      </Pressable>
                    )}
                    {hasVerseReferences(kalam.id, si + 1) && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open Quran and Hadith references for verse ${si + 1}`}
                        hitSlop={8}
                        onPress={() => {
                          const refs = getVerseReferences(kalam.id, si + 1);
                          setRefTab(refs.quran.length > 0 ? "quran" : "hadith");
                          setRefsVerseNo(si + 1);
                        }}
                        style={styles.copyVerseButton}
                      >
                        <Ionicons name="link-outline" size={16} color={colors.goldLight} />
                      </Pressable>
                    )}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${copiedVerse === si ? "Copied" : "Copy"} verse ${si + 1}`}
                    hitSlop={8}
                    onPress={async () => {
                      const verseText = [sher.m1, sher.m2].filter(Boolean).join("\n");
                      await Clipboard.setStringAsync(verseText);
                      setCopiedVerse(si);
                      if (copyFeedbackTimer.current) clearTimeout(copyFeedbackTimer.current);
                      copyFeedbackTimer.current = setTimeout(() => setCopiedVerse(null), 1200);
                    }}
                    style={styles.copyVerseButton}
                  >
                    <Ionicons
                      name={copiedVerse === si ? "checkmark" : "copy-outline"}
                      size={17}
                      color={colors.goldLight}
                    />
                  </Pressable>
                </View>
                <View style={styles.verseContent}>
                  <NastaliqText style={[styles.verseText, textIsRtl && { writingDirection: "rtl" }]}>
                    {sher.m1}
                  </NastaliqText>
                  {sher.m2 && (
                    <NastaliqText style={[styles.verseText, styles.verseText2, textIsRtl && { writingDirection: "rtl" }]}>
                      {sher.m2}
                    </NastaliqText>
                  )}
                  {lang === "en" && kalam.versesRo?.[si] ? (
                    <View style={styles.romanContext}>
                      <Text style={styles.romanContextLabel}>Roman Urdu</Text>
                      <Text style={styles.romanContextLine}>{kalam.versesRo[si].m1}</Text>
                      {kalam.versesRo[si].m2 ? (
                        <Text style={styles.romanContextLine}>{kalam.versesRo[si].m2}</Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
          </View>
        )}
        ListFooterComponent={
          <View style={styles.actionButtons}>
          <Pressable
            onPress={async () => {
              const sherText = shes
                .map((s) => [s.m1, s.m2].filter(Boolean).join("\n"))
                .join("\n\n");
              await Share.share({
                message: `${title(kalam)}\n\n${sherText}\n\n— ${poetName(kalam)}`,
              });
            }}
            style={styles.shareButton}
          >
            <LinearGradient
              colors={['#C9A84C', '#E8D48B']}
              style={styles.shareGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              <Text style={styles.shareIcon}>⎙</Text>
              <Text style={styles.shareText}>Share</Text>
            </LinearGradient>
          </Pressable>
          </View>
        }
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          if (scrollRetryIndex.current === index) return;
          scrollRetryIndex.current = index;
          scrollRef.current?.scrollToOffset({
            offset: averageItemLength * index,
            animated: false,
          });
          setTimeout(() => {
            scrollRetryIndex.current = null;
            scrollRef.current?.scrollToIndex({
              index,
              animated: false,
              viewPosition: 0.1,
              viewOffset: 120,
            });
          }, 100);
        }}
      />

      <LinearGradient
        colors={[colors.cream, colors.creamDark]}
        style={[styles.fixedModeBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
      >
        <Text style={styles.modesHeading}>Explore this Kalam</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modePills}>
          {sharahSectionId !== null && (
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                const preferredLanguage = sharahLanguage(lang);
                const bookSlug = await getSharahBookSlug(db, sharahSectionId, preferredLanguage);
                if (bookSlug) {
                  router.push({
                    pathname: "/sharah/[id]",
                    params: { id: String(sharahSectionId), bookSlug },
                  });
                }
              }}
              style={styles.modePill}
            >
              <Text style={styles.modePillIcon}>❦</Text>
              <Text style={styles.modePillLabel}>Sharah</Text>
            </Pressable>
          )}

          {videoParts.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Video explanation, ${videoParts.length} part${videoParts.length > 1 ? "s" : ""}`}
              onPress={() => { setVideoMode("explanation"); setActivePart(0); setPlaying(false); setVideoReady(false); setVideoOpen(true); }}
              style={styles.modePill}
            >
              <Text style={styles.modePillIcon}>▶</Text>
              <Text style={styles.modePillLabel}>Explanation</Text>
              <Text style={styles.modePillCount}>{videoParts.length}</Text>
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={recitationIds.length ? `Naat recitation, ${recitationIds.length} videos` : "Naat recitation, coming soon"}
            disabled={recitationIds.length === 0}
            onPress={() => { setVideoMode("recitation"); setActivePart(0); setPlaying(false); setVideoReady(false); setVideoOpen(true); }}
            style={[styles.modePill, recitationIds.length === 0 && styles.videoButtonDisabled]}
          >
            <Text style={styles.modePillIcon}>♪</Text>
            <Text style={styles.modePillLabel}>Recitation</Text>
            {recitationIds.length > 0 && <Text style={styles.modePillCount}>{recitationIds.length}</Text>}
          </Pressable>
        </ScrollView>
      </LinearGradient>

      <Modal
        visible={reportOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportOpen(false)}
      >
        <View style={styles.reportBackdrop}>
          <View style={styles.reportModal}>
            {reportSent ? (
              <>
                <Text style={styles.reportThanks}>Thank you, your report has been saved.</Text>
                <Pressable onPress={() => setReportOpen(false)} style={styles.reportCloseButton}>
                  <Text style={styles.reportCloseText}>OK</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.reportTitle}>Report category</Text>
                <Text style={styles.reportPrompt}>Choose the correct category</Text>
                <View style={styles.reportOptions}>
                  {categories.map((category) => (
                    <Pressable
                      key={category}
                      onPress={() => setReportCategory(category)}
                      style={[styles.reportOption, reportCategory === category && styles.reportOptionSelected]}
                    >
                      <Text style={[styles.reportOptionText, reportCategory === category && styles.reportOptionTextSelected]}>
                        {CATEGORY_LABELS[category]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={reportNote}
                  onChangeText={setReportNote}
                  placeholder="Optional note"
                  placeholderTextColor={colors.mist}
                  style={styles.reportInput}
                  multiline
                  maxLength={300}
                />
                <View style={styles.reportActions}>
                  <Pressable onPress={() => setReportOpen(false)} style={styles.reportCancelButton}>
                    <Text style={styles.reportCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    disabled={!reportCategory}
                    onPress={async () => {
                      if (!reportCategory || !kalam.category) return;
                      await queueCategoryReport({
                        kalamId: kalam.id,
                        currentCategory: kalam.category,
                        suggestedCategory: reportCategory,
                        note: reportNote.trim(),
                        createdAt: new Date().toISOString(),
                      });
                      setReportSent(true);
                      setReportNote("");
                    }}
                    style={[styles.reportSubmitButton, !reportCategory && styles.reportSubmitDisabled]}
                  >
                    <Text style={styles.reportSubmitText}>Submit report</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal
        visible={sharahOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSharahOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setSharahOpen(false)} />
        <View style={styles.sharahSheetContainer}>
          <View style={styles.sheetHandle}>
            <View style={styles.sheetHandleBar} />
          </View>
          <View style={styles.sharahSheetHeader}>
            <View>
              <Text style={styles.sharahSheetTitle}>Sharah · Verse {sharahVerseNo ?? ""}</Text>
              <NastaliqText compact isRtl={textIsRtl} style={styles.sharahSheetSubtitle}>
                {title(kalam)}
              </NastaliqText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close Sharah" onPress={() => setSharahOpen(false)} hitSlop={10}>
              <Ionicons name="close-circle" size={27} color={colors.gray500} />
            </Pressable>
          </View>
          {sharahLoading ? (
            <View style={styles.sharahLoading}>
              <ActivityIndicator size="large" color={colors.gold} />
            </View>
          ) : (
            <ScrollView style={styles.sharahSheetScroll} contentContainerStyle={styles.sharahSheetContent}>
              {sharahText ? (
                <>
                  <NastaliqText style={styles.sharahSheetText}>{sharahText}</NastaliqText>
                </>
              ) : (
                <Text style={styles.sharahUnavailable}>A separate Sharah passage is not available for this verse.</Text>
              )}
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* Universal Quran & Hadith References Bottom Sheet */}
      <Modal
        visible={refsVerseNo !== null && activeReferences !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setRefsVerseNo(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setRefsVerseNo(null)} />
        <View style={styles.refSheetContainer}>
          <View style={styles.sheetHandle}>
            <View style={styles.sheetHandleBar} />
          </View>
          <View style={styles.sharahSheetHeader}>
            <View>
              <Text style={styles.sharahSheetTitle}>References · Verse {refsVerseNo ?? ""}</Text>
              <NastaliqText compact isRtl={textIsRtl} style={styles.sharahSheetSubtitle}>
                {title(kalam)}
              </NastaliqText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close References" onPress={() => setRefsVerseNo(null)} hitSlop={10}>
              <Ionicons name="close-circle" size={27} color={colors.gray500} />
            </Pressable>
          </View>
          {activeReferenceVerse && (
            <View style={styles.refVersePreview}>
              <NastaliqText style={styles.refVerseLine}>{activeReferenceVerse.m1}</NastaliqText>
              {activeReferenceVerse.m2 ? (
                <NastaliqText style={styles.refVerseLine}>{activeReferenceVerse.m2}</NastaliqText>
              ) : null}
            </View>
          )}
          <View style={styles.refTabs}>
            {refTabs.map((tab) => {
              const active = activeRefTab === tab;
              const count = tab === "quran"
                ? activeReferences?.quran.length ?? 0
                : activeReferences?.hadith.length ?? 0;
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setRefTab(tab)}
                  style={[styles.partTab, active && styles.partTabActive]}
                >
                  <Text style={[styles.partTabText, active && styles.partTabTextActive]}>
                    {tab === "quran" ? "Quran" : "Hadith"} ({count})
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ScrollView style={styles.sharahSheetScroll} contentContainerStyle={styles.sharahSheetContent}>
            {activeRefTab === "quran"
              ? activeReferences?.quran.map((ref) => (
                  <QuranReferenceCard key={ref.ayatId} reference={ref} />
                ))
              : activeReferences?.hadith.map((ref) => (
                  <HadithReferenceCard key={ref.hadithId} hadith={ref} />
                ))}
          </ScrollView>
        </View>
      </Modal>

      {/* Video Bottom Sheet */}
      <Modal
        visible={videoOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setVideoOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setVideoOpen(false)} />
        <View style={styles.sheetContainer}>
          {/* Handle */}
          <View style={styles.sheetHandle}>
            <View style={styles.sheetHandleBar} />
          </View>

          {/* Parts Tabs */}
          {activeVideoParts.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.partTabs}>
                {activeVideoParts.map((part, vi) => (
                  <Pressable
                    key={vi}
                    onPress={() => { setActivePart(vi); setPlaying(false); setVideoReady(false); }}
                    style={[styles.partTab, activePart === vi && styles.partTabActive]}
                  >
                    <Text style={[styles.partTabText, activePart === vi && styles.partTabTextActive]}>
                      {videoMode === "recitation" ? `Type ${vi + 1}` : videoMode === "verseClip" ? `Clip ${vi + 1}` : `Part ${part.partNumber}`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          )}

          {/* Video Player */}
          <View style={styles.sheetPlayerWrapper}>
            {videoOpen && (
              <YoutubePlayer
                key={activePart}
                videoId={activeVideoParts[activePart]?.id}
                height={210}
                play={playing}
                onReady={() => setVideoReady(true)}
                onError={() => setVideoReady(true)}
                onChangeState={(state: string) => {
                  if (state === "playing") setPlaying(true);
                  else if (state === "paused" || state === "ended") setPlaying(false);
                }}
                initialPlayerParams={{
                  controls: true,
                  modestbranding: true,
                  rel: false,
                }}
              />
            )}
            {videoOpen && !videoReady && (
              <View style={styles.playerLoading}>
                <ActivityIndicator size="large" color={colors.gold} />
              </View>
            )}
          </View>

          {/* Close Button */}
          <Pressable onPress={() => setVideoOpen(false)} style={styles.sheetClose}>
            <Text style={styles.sheetCloseText}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

function QuranReferenceCard({ reference }: { reference: QuranVerseLink }) {
  return (
    <View style={styles.refCard}>
      <Text style={styles.refCardMeta}>
        {reference.surahRoman} {reference.quranReference} · {reference.translationSource}
      </Text>
      <NastaliqText arabic style={styles.refArabic}>{reference.arabicText}</NastaliqText>
      <Text style={styles.refTranslation}>{reference.englishTranslation}</Text>
    </View>
  );
}

function HadithReferenceCard({ hadith }: { hadith: HadithVerseLink }) {
  const source = [hadith.bookName, hadith.chapterName].filter(Boolean).join(" · ");
  const number = [
    hadith.volumeNumber ? `Vol. ${hadith.volumeNumber}` : "",
    hadith.hadithNo ? `Hadith ${hadith.hadithNo}` : "",
  ].filter(Boolean).join(" · ");
  return (
    <View style={styles.refCard}>
      <View style={styles.hadithStrip}>
        {number ? <Text style={styles.hadithStripNumber}>{number}</Text> : null}
        {source ? (
          <NastaliqText compact numberOfLines={2} style={styles.hadithStripSource}>
            {source}
          </NastaliqText>
        ) : !number ? (
          <Text style={styles.hadithStripNumber}>Hadith record {hadith.hadithId}</Text>
        ) : null}
      </View>
      <NastaliqText arabic style={styles.refArabic}>{hadith.arabic}</NastaliqText>
      <NastaliqText style={styles.refTranslationUrdu}>{hadith.translation}</NastaliqText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  notFoundContainer: {
    flex: 1,
    backgroundColor: colors.cream,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing["2xl"],
  },
  notFoundText: {
    fontSize: 16,
    color: colors.gray500,
    marginBottom: spacing.lg,
  },
  notFoundButton: {
    color: colors.primary,
    fontWeight: "600",
    fontSize: 16,
  },
  patternOverlay: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.1,
  },
  decorativeCircle1: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: colors.gold,
    top: -100,
    right: -100,
    opacity: 0.15,
  },
  decorativeCircle2: {
    position: "absolute",
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.goldLight,
    bottom: 100,
    left: -50,
    opacity: 0.1,
  },
  decorativeCircle3: {
    position: "absolute",
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: colors.gold,
    top: "40%",
    right: -30,
    opacity: 0.08,
  },

  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing["3xl"],
  },
  titleSection: {
    alignItems: "center",
    marginBottom: spacing.lg,
  },
  ornamentTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  ornamentBottom: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  ornamentLine: {
    width: 40,
    height: 1,
    backgroundColor: colors.gold,
    opacity: 0.6,
  },
  ornamentDiamond: {
    width: 8,
    height: 8,
    backgroundColor: colors.gold,
    transform: [{ rotate: "45deg" }],
    marginHorizontal: spacing.sm,
  },
  title: {
    fontSize: 23,
    lineHeight: 34,
    color: colors.ink,
    textAlign: "center",
    fontWeight: "700",
    letterSpacing: 0.5,
    paddingHorizontal: spacing.md,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
  },
  titleTextArea: {
    flex: 1,
    alignItems: "center",
  },
  titleFav: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  titleFavFilled: {
    backgroundColor: "rgba(225, 29, 72, 0.2)",
    borderColor: colors.favorite,
  },
  titleFavHeart: {
    fontSize: 16,
    color: colors.gray400,
  },
  titleFavHeartFilled: {
    color: colors.favorite,
  },
  matchNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    marginBottom: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  matchNavText: {
    color: colors.primaryDark,
    fontSize: 13,
    fontWeight: "600",
  },
  matchNavCount: {
    color: colors.gray500,
    fontSize: 12,
  },
  versesContainer: {
    marginBottom: spacing.lg,
  },
  verseDivider: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginVertical: spacing.md,
  },
  verseDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.gold,
    opacity: 0.2,
  },
  verseDividerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gold,
    marginHorizontal: spacing.sm,
    opacity: 0.4,
  },
  verseCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray200,
    position: "relative",
  },
  verseCardActive: {
    borderColor: colors.gold,
    backgroundColor: "rgba(212, 162, 76, 0.13)",
  },
  verseCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  copyVerseButtonSpacer: {
    width: 34,
    height: 34,
  },
  verseActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  copyVerseButton: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(212, 162, 76, 0.13)",
  },
  verseContent: {
    marginTop: 0,
  },
  verseText: {
    fontSize: 18,
    lineHeight: 30,
    color: colors.ink,
    textAlign: "center",
    fontWeight: "400",
    letterSpacing: 0.2,
  },
  verseText2: {
    marginTop: 2,
  },
  romanContext: {
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  romanContextLabel: {
    color: colors.primaryDark,
    fontSize: 10,
    fontWeight: "700",
    textAlign: "left",
    marginBottom: spacing.xs,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  romanContextLine: {
    color: colors.gray700,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "left",
  },
  actionButtons: {
    alignItems: "center",
    marginTop: spacing.md,
  },
  shareButton: {
    borderRadius: borderRadius.xl,
    overflow: "hidden",
    shadowColor: colors.gold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  shareGradient: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing["2xl"],
    gap: spacing.xs,
  },
  shareIcon: {
    fontSize: 18,
    color: colors.primaryDark,
  },
  shareText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primaryDark,
    letterSpacing: 0.5,
  },
  reportButton: {
    alignSelf: "center",
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  reportButtonText: {
    color: colors.gray500,
    fontSize: 11,
    fontWeight: "500",
  },
  reportBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
  },
  reportModal: {
    width: "100%",
    maxWidth: 420,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceRaised,
  },
  reportTitle: {
    color: colors.ivory,
    fontSize: 18,
    fontWeight: "700",
  },
  reportPrompt: {
    color: colors.mist,
    fontSize: 13,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  reportOptions: {
    gap: spacing.sm,
  },
  reportOption: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.surfaceRaised,
  },
  reportOptionSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.gold,
  },
  reportOptionText: {
    color: colors.ivory,
    fontSize: 14,
    fontWeight: "600",
  },
  reportOptionTextSelected: {
    color: colors.goldLight,
  },
  reportInput: {
    minHeight: 72,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceRaised,
    color: colors.ivory,
    textAlignVertical: "top",
    borderWidth: 1,
    borderColor: colors.surfaceRaised,
  },
  reportActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  reportCancelButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  reportCancelText: {
    color: colors.mist,
    fontWeight: "600",
  },
  reportSubmitButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.gold,
  },
  reportSubmitDisabled: {
    opacity: 0.5,
  },
  reportSubmitText: {
    color: colors.primaryDark,
    fontWeight: "700",
  },
  reportThanks: {
    color: colors.ivory,
    fontSize: 16,
    lineHeight: 26,
    textAlign: "center",
  },
  reportCloseButton: {
    alignSelf: "center",
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.gold,
  },
  reportCloseText: {
    color: colors.primaryDark,
    fontWeight: "700",
  },
  fixedModeBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: "rgba(201, 168, 76, 0.2)",
    zIndex: 2,
  },
  modesHeading: {
    color: colors.gray500,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  modePills: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingBottom: spacing.xs,
  },
  modePill: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  modePillIcon: {
    fontSize: 13,
    color: colors.gold,
  },
  modePillLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.primaryDark,
  },
  videoButtonDisabled: {
    opacity: 0.55,
  },
  modePillCount: {
    minWidth: 18,
    height: 18,
    overflow: "hidden",
    textAlign: "center",
    textAlignVertical: "center",
    borderRadius: 9,
    backgroundColor: "rgba(201, 168, 76, 0.22)",
    color: colors.goldLight,
    fontSize: 10,
    fontWeight: "700",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  sheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 34,
    maxHeight: "80%",
  },
  sharahSheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: "78%",
    minHeight: 260,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 34,
  },
  refSheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: "85%",
    minHeight: 260,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 34,
  },
  sharahSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray200,
  },
  sharahSheetTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "700",
  },
  sharahSheetSubtitle: {
    color: colors.gray500,
    fontSize: 12,
    marginTop: 2,
  },
  sharahSheetScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  sharahSheetContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  sharahSheetText: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 27,
  },
  sharahUnavailable: {
    color: colors.gray500,
    fontSize: 15,
    lineHeight: 24,
    textAlign: "center",
    paddingVertical: spacing.xl,
  },
  sharahLoading: {
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
  },
  refVersePreview: {
    flexShrink: 0,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceRaised,
    borderLeftWidth: 3,
    borderLeftColor: colors.gold,
  },
  refTabs: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  refVerseLine: {
    color: colors.gray700,
    fontSize: 14,
    lineHeight: 26,
    textAlign: "center",
  },
  refCard: {
    backgroundColor: colors.cream,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.gray200,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  refCardMeta: {
    color: colors.gray500,
    fontSize: 12,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  hadithStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    backgroundColor: colors.creamDark,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.gray200,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    marginBottom: spacing.md,
  },
  hadithStripNumber: {
    color: colors.gray500,
    fontSize: 11,
    fontWeight: "600",
    flexShrink: 0,
  },
  hadithStripSource: {
    color: colors.gray600,
    fontSize: 12,
    textAlign: "right",
    flexShrink: 1,
  },
  refArabic: {
    color: colors.ink,
    fontSize: 19,
    lineHeight: 34,
    textAlign: "right",
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray200,
  },
  refTranslation: {
    color: colors.gray700,
    fontSize: 14,
    lineHeight: 22,
  },
  refTranslationUrdu: {
    color: colors.gray700,
    fontSize: 15,
    textAlign: "right",
  },
  sheetHandle: {
    alignItems: "center",
    flexShrink: 0,
    paddingVertical: spacing.md,
  },
  sheetHandleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gray300,
  },
  partTabs: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  partTab: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  partTabActive: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  partTabText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.gray500,
  },
  partTabTextActive: {
    color: colors.primaryDark,
  },
  sheetPlayerWrapper: {
    marginHorizontal: spacing.lg,
    borderRadius: borderRadius.lg,
    overflow: "hidden",
  },
  playerLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  sheetClose: {
    alignItems: "center",
    paddingVertical: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  sheetCloseText: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.gray400,
  },
});
