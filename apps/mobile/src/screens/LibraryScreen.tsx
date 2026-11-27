import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth";
import { api, type Collection, type DocumentListItem } from "../api";
import { useLocale } from "../i18n";
import { colors, spacing } from "../theme";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { useNav } from "../nav/navigation";

type Filter = { kind: "all" } | { kind: "history" } | { kind: "collection"; id: string };

export function LibraryScreen() {
  const { t, isRtl } = useLocale();
  const { refreshProfile, quota } = useAuth();
  const { navigate } = useNav();
  const [query, setQuery] = useState("");
  const [documents, setDocuments] = useState<DocumentListItem[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [newCollection, setNewCollection] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCollections = useCallback(async () => {
    try {
      const data = await api.listCollections();
      setCollections(data.collections);
    } catch {
      setCollections([]);
    }
  }, []);

  const load = useCallback(
    async (search = query, active: Filter = filter) => {
      setLoading(true);
      try {
        const data = await api.listDocuments(
          search.trim().length >= 2 ? search : undefined,
          active.kind === "collection" ? active.id : undefined,
        );
        const filtered =
          active.kind === "history"
            ? data.documents
                .filter((document) => Boolean(document.progress?.chapterId))
                .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
            : data.documents;
        setDocuments(filtered);
      } catch {
        setDocuments([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [query, filter],
  );

  useEffect(() => {
    void load();
    void loadCollections();
    void refreshProfile();
  }, [load, loadCollections, refreshProfile]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  const onSearch = useCallback(
    (text: string) => {
      setQuery(text);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchTimerRef.current = setTimeout(() => {
        void load(text);
        searchTimerRef.current = null;
      }, 250);
    },
    [load],
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
    void loadCollections();
  }, [load, loadCollections]);

  const chooseFilter = useCallback(
    (next: Filter) => {
      setFilter(next);
      void load(query, next);
    },
    [load, query],
  );

  const onCreateCollection = useCallback(async () => {
    const name = newCollection.trim();
    if (!name) return;
    try {
      const created = await api.createCollection(name);
      setNewCollection("");
      await loadCollections();
      chooseFilter({ kind: "collection", id: created.id });
    } catch (error) {
      Alert.alert(t("error"), error instanceof Error ? error.message : String(error));
    }
  }, [chooseFilter, loadCollections, newCollection, t]);

  const onAddToCollection = useCallback(
    async (documentId: string) => {
      if (filter.kind !== "collection") {
        Alert.alert(t("collections"), t("selectCollectionFirst"));
        return;
      }
      try {
        await api.addToCollection(filter.id, documentId);
        Alert.alert(t("collections"), t("addedToCollection"));
        await load(query, filter);
      } catch (error) {
        Alert.alert(t("error"), error instanceof Error ? error.message : String(error));
      }
    },
    [filter, load, query, t],
  );

  const renderItem = ({ item }: { item: DocumentListItem }) => (
    <View style={styles.item}>
      <TouchableOpacity
        style={styles.itemBody}
        accessibilityRole="button"
        accessibilityLabel={item.title || t("document")}
        onPress={() => navigate("document", { documentId: item.id, title: item.title })}
      >
        <Text style={styles.itemTitle} numberOfLines={1}>
          {item.title || t("document")}
        </Text>
        <Text style={styles.itemMeta}>
          {item.chapterCount} {t("chapters")} &middot; {item.language.toUpperCase()}
        </Text>
        {item.progress?.chapterId ? <Text style={styles.progressText}>{t("inProgress")}</Text> : null}
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.addButton}
        accessibilityRole="button"
        accessibilityLabel={t("addToCollection")}
        onPress={() => void onAddToCollection(item.id)}
      >
        <Text style={styles.addButtonText}>+</Text>
      </TouchableOpacity>
    </View>
  );

  const renderEmpty = () => (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{t("libraryEmpty")}</Text>
      <Text style={styles.emptyBody}>{t("libraryEmptyBody")}</Text>
      <Button variant="primary" title={t("importFirst")} onPress={() => navigate("import")} />
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { direction: isRtl ? "rtl" : "ltr" }]}>
      <ScreenHeader
        title={t("library")}
        subTitle={quota ? `${t("remaining")}: ${quota.remainingMinutes} ${t("minutes")}` : undefined}
      />
      <KeyboardAvoidingView behavior="padding" style={styles.content}>
        <View style={styles.searchBar}>
          <TextInput
            value={query}
            onChangeText={onSearch}
            placeholder={t("searchHint")}
            style={styles.searchInput}
            autoCapitalize="none"
            spellCheck={false}
            accessibilityLabel={t("search")}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <TouchableOpacity
            style={[styles.chip, filter.kind === "all" && styles.chipActive]}
            onPress={() => chooseFilter({ kind: "all" })}
          >
            <Text style={[styles.chipText, filter.kind === "all" && styles.chipTextActive]}>{t("allDocs")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, filter.kind === "history" && styles.chipActive]}
            onPress={() => chooseFilter({ kind: "history" })}
          >
            <Text style={[styles.chipText, filter.kind === "history" && styles.chipTextActive]}>{t("history")}</Text>
          </TouchableOpacity>
          {collections.map((collection) => {
            const active = filter.kind === "collection" && filter.id === collection.id;
            return (
              <TouchableOpacity
                key={collection.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => chooseFilter({ kind: "collection", id: collection.id })}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {collection.name} ({collection.documentCount})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.newCollectionRow}>
          <TextInput
            value={newCollection}
            onChangeText={setNewCollection}
            placeholder={t("newCollection")}
            style={styles.collectionInput}
            accessibilityLabel={t("newCollection")}
          />
          <Button variant="outline" title={t("add")} disabled={!newCollection.trim()} onPress={() => void onCreateCollection()} />
        </View>

        <View style={styles.actions}>
          <Button variant="primary" title={t("import")} onPress={() => navigate("import")} />
          <Button variant="outline" title={t("account")} onPress={() => navigate("account")} />
        </View>

        <FlatList
          data={documents}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={renderEmpty}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />

        {loading && <ActivityIndicator style={styles.loading} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { flex: 1 },
  searchBar: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.surface },
  searchInput: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    fontSize: 14,
    color: colors.ink,
    height: 40,
  },
  filters: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.surface },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontSize: 13, color: colors.muted },
  chipTextActive: { color: colors.accentDark, fontWeight: "600" },
  newCollectionRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  collectionInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    height: 40,
    fontSize: 14,
    color: colors.ink,
  },
  actions: { flexDirection: "row", marginHorizontal: spacing.lg, marginVertical: spacing.sm, gap: spacing.sm },
  item: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  itemBody: { flex: 1, padding: spacing.lg },
  itemTitle: { fontSize: 16, fontWeight: "600", color: colors.ink },
  itemMeta: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  progressText: { fontSize: 11, color: colors.accentDark, marginTop: spacing.xs },
  addButton: { width: 44, alignSelf: "stretch", justifyContent: "center", alignItems: "center", backgroundColor: colors.accentSoft },
  addButtonText: { fontSize: 22, color: colors.accentDark, fontWeight: "600" },
  empty: { alignItems: "center", paddingVertical: spacing.xxl },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.ink, marginBottom: spacing.sm },
  emptyBody: { fontSize: 14, color: colors.muted, textAlign: "center", paddingHorizontal: 40, marginBottom: spacing.lg },
  listContent: { paddingBottom: 100 },
  loading: { marginTop: spacing.lg },
});
