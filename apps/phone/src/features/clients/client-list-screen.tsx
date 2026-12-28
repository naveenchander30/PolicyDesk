import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View, type ViewToken } from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Choices, Empty, ListHeader } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Rosette } from "@/components/rosette";
import { SearchField } from "@/components/search-field";
import { Text } from "@/components/text";
import { withinLimit } from "@/lib/within-limit";
import { useAppNavigation } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { formatRupees } from "@policydesk/shared/money";
import { dueInWords } from "@policydesk/shared/rosette";
import { type ClientRow, fetchClientRows, fetchMarks, type Mark } from "./client-list.queries";
import { searchClients } from "./client-search";

const VIEWS = [
  { value: "all", label: "All" },
  { value: "late", label: "Late" },
];

export default function ClientListScreen() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [view, setView] = useState("all");
  const navigation = useAppNavigation<"ClientList">();
  const load = useLoad(fetchClientRows);
  const { marks, onViewableItemsChanged } = useMarks(load.data);
  const colors = useColors();
  const add = { title: "Add client", onPress: () => navigation.navigate("ClientCreate") };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const clients = load.data;
  const shown = useMemo(() => {
    const found = searchClients(clients ?? [], debouncedSearch);
    if (view === "all") return found;
    const daysLate = ({ owes }: ClientRow) => owes?.daysLate ?? 0;
    return found.filter(daysLate).sort((a, b) => daysLate(b) - daysLate(a));
  }, [clients, debouncedSearch, view]);

  return (
    <View style={styles.container}>
      <ListHeader title="Clients" action={add} />
      <SearchField label="Search clients" placeholder="Name, phone or policy number" value={search} onChange={setSearch} />
      <Choices choices={VIEWS} value={view} onChange={setView} />
      <Loaded load={load}>
        {(clients) => (
          <FlatList
            // Another view or search starts at its top.
            key={`${view} ${debouncedSearch}`}
            data={shown}
            keyExtractor={(client) => client.id}
            style={styles.list}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            onViewableItemsChanged={onViewableItemsChanged}
            // The line above the list already shows that it is loading.
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
            ListEmptyComponent={
              clients.length === 0 ? (
                <Empty text="No clients yet" action={add}>
                  <Text color="dim" style={styles.hint}>A name and a phone number are enough.</Text>
                </Empty>
              ) : debouncedSearch.trim() ? (
                <Empty text={view === "late" ? "No late clients match your search" : "No clients match your search"} />
              ) : (
                <Empty text="No client is late" />
              )
            }
            renderItem={({ item }) => <Row client={item} mark={marks[item.id]} />}
          />
        )}
      </Loaded>
    </View>
  );
}

/** The drawings of the clients on the screen, loaded when the list stands still. */
function useMarks(clients: ClientRow[] | undefined) {
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const onScreen = useRef<string[]>([]);
  const asked = useRef(new Set<string>());
  const run = useRef<AbortController>(null);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);

  const loadMissing = useCallback(async () => {
    const missing = onScreen.current.filter((id) => !asked.current.has(id));
    if (run.current || missing.length === 0) return;

    const current = new AbortController();
    run.current = current;
    const loaded = await withinLimit((signal) => fetchMarks(missing, signal), current).catch(() => null);
    if (run.current !== current) return;
    run.current = null;
    // A row says everything in words, so without a connection it only stays without its drawing.
    if (!loaded) return;

    missing.forEach((id) => asked.current.add(id));
    setMarks((marks) => ({ ...marks, ...loaded }));
    loadMissing();
  }, []);

  // A payment may have changed since. The old drawings stay until the new ones are here.
  useEffect(() => {
    asked.current.clear();
    loadMissing();
    return () => {
      clearTimeout(pause.current);
      run.current?.abort();
      run.current = null;
    };
  }, [clients, loadMissing]);

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ClientRow>[] }) => {
      onScreen.current = viewableItems.map(({ item }) => item.id);
      // An agent who scrolls through hundreds of clients does not need the drawings on the way.
      clearTimeout(pause.current);
      pause.current = setTimeout(loadMissing, 150);
    },
    [loadMissing],
  );

  return { marks, onViewableItemsChanged };
}

const Row = memo(function Row({ client, mark }: { client: ClientRow; mark?: Mark }) {
  const navigation = useAppNavigation<"ClientList">();
  const colors = useColors();
  const edit = () => navigation.navigate("ClientEdit", { id: client.id });
  const { owes } = client;

  return (
    <Swipeable
      renderRightActions={() => (
        <Pressable accessibilityRole="button" onPress={edit} style={[styles.swipe, { backgroundColor: colors.text }]}>
          <Text variant="strong" color="ground">Edit</Text>
        </Pressable>
      )}
    >
      <Pressable
        accessibilityRole="button"
        // The same as swiping, for people who use a screen reader.
        accessibilityActions={[{ name: "edit", label: "Edit" }]}
        onAccessibilityAction={edit}
        onPress={() => navigation.navigate("ClientDetail", { id: client.id })}
        style={({ pressed }) => [
          styles.row,
          { borderBottomColor: colors.rule, backgroundColor: pressed ? colors.panel : colors.ground },
        ]}
      >
        <View style={styles.mark}>{mark ? <Rosette {...mark} size={52} /> : null}</View>
        <View style={styles.who}>
          <Text variant="name">{client.name}</Text>
          <Text color="dim">{client.phone}</Text>
        </View>
        <View style={styles.side}>
          {owes ? <Text variant="amount">{owes.amount ? formatRupees(owes.amount) : "No amount"}</Text> : null}
          <Text variant="quiet" color={owes?.daysLate ? "lateText" : "dim"}>
            {owes ? dueInWords(owes.dueDate) : client.hasPolicy ? "Nothing to pay" : "No policy yet"}
          </Text>
        </View>
      </Pressable>
    </Swipeable>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: COLUMN,
  content: { paddingBottom: 24 },
  hint: { textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    minHeight: 78,
    paddingHorizontal: EDGE,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  mark: { width: 52, height: 52 },
  who: { flex: 1, gap: 1 },
  side: { alignItems: "flex-end" },
  swipe: { justifyContent: "center", paddingHorizontal: 26 },
});
