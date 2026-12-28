import { memo, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Empty, ListHeader } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { SearchField } from "@/components/search-field";
import { Text } from "@/components/text";
import { useAppNavigation } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { fetchClients } from "./client.queries";
import type { Client } from "./client.types";

export default function ClientListScreen() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const navigation = useAppNavigation<"ClientList">();
  const load = useLoad(fetchClients);
  const colors = useColors();
  const add = { title: "Add client", onPress: () => navigation.navigate("ClientCreate") };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.toLowerCase()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const clients = load.data;
  const matches = useMemo(
    () =>
      clients?.filter(
        ({ name, email }) =>
          name.toLowerCase().includes(debouncedSearch) || email?.toLowerCase().includes(debouncedSearch),
      ),
    [clients, debouncedSearch],
  );

  return (
    <View style={styles.container}>
      <ListHeader title="Clients" action={add} />
      <SearchField placeholder="Search clients" value={search} onChange={setSearch} />
      <Loaded load={load}>
        {(clients) => (
          <FlatList
            data={matches}
            keyExtractor={(client) => client.id}
            style={[styles.list, { borderTopColor: colors.text }]}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            // The line above the list already shows that it is loading.
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
            ListEmptyComponent={
              clients.length > 0 ? (
                <Empty text="No clients match your search" />
              ) : (
                <Empty text="No clients yet" action={add}>
                  <Text color="dim" style={styles.hint}>A name and a phone number are enough.</Text>
                </Empty>
              )
            }
            renderItem={({ item }) => <ClientRow client={item} />}
          />
        )}
      </Loaded>
    </View>
  );
}

const ClientRow = memo(function ClientRow({ client }: { client: Client }) {
  const navigation = useAppNavigation<"ClientList">();
  const colors = useColors();
  const edit = () => navigation.navigate("ClientEdit", { id: client.id });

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
        <Text variant="name">{client.name}</Text>
        <Text variant="quiet" color="dim" numberOfLines={1}>{client.email ?? client.phone}</Text>
      </Pressable>
    </Swipeable>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { ...COLUMN, borderTopWidth: 1.5 },
  content: { paddingBottom: 24 },
  hint: { textAlign: "center" },
  row: { minHeight: 68, justifyContent: "center", paddingHorizontal: EDGE, paddingVertical: 11, borderBottomWidth: 1 },
  swipe: { justifyContent: "center", paddingHorizontal: 26 },
});
