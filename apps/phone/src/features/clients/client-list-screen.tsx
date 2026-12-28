import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from "react-native";
import { Button, FAB, List, Searchbar, Text, useTheme } from "react-native-paper";
import { Swipeable } from "react-native-gesture-handler";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Loaded, useLoad } from "@/components/load";
import { useAppNavigation } from "@/navigation/routes";
import { fetchClients } from "./client.queries";

export default function ClientListScreen() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const navigation = useAppNavigation<"ClientList">();
  const load = useLoad(fetchClients);
  const { colors } = useTheme();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.toLowerCase()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  return (
    <View style={styles.container}>
      <Searchbar placeholder="Search clients" value={search} onChangeText={setSearch} style={[styles.search, { backgroundColor: colors.surface }]} />
      <Loaded load={load}>
        {(clients) => (
          <FlatList
            data={clients.filter(
              ({ name, email }) =>
                name.toLowerCase().includes(debouncedSearch) || email?.toLowerCase().includes(debouncedSearch),
            )}
            keyExtractor={(client) => client.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            // The bar above the list already shows that it is loading.
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.primary} />}
            ListEmptyComponent={
              <View style={styles.empty}>
                <MaterialCommunityIcons name="account-search" size={64} color={colors.outline} />
                <Text style={{ color: colors.onSurfaceVariant }}>
                  {clients.length > 0 ? "No clients match your search" : "No clients yet"}
                </Text>
                {clients.length === 0 ? (
                  <Button mode="contained" onPress={() => navigation.navigate("ClientCreate")}>Add Client</Button>
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <Swipeable
                renderRightActions={() => (
                  <TouchableOpacity
                    onPress={() => navigation.navigate("ClientEdit", { id: item.id })}
                    style={[styles.swipeAction, { backgroundColor: colors.primary }]}
                  >
                    <Text style={{ color: colors.onPrimary, fontWeight: "600" }}>Edit</Text>
                  </TouchableOpacity>
                )}
              >
                <List.Item
                  title={item.name}
                  titleStyle={{ color: colors.onSurface }}
                  description={item.email ?? item.phone}
                  descriptionStyle={{ color: colors.onSurfaceVariant }}
                  left={(props) => <List.Icon {...props} icon="account" color={colors.primary} />}
                  onPress={() => navigation.navigate("ClientDetail", { id: item.id })}
                  style={{ borderBottomColor: colors.outlineVariant, borderBottomWidth: 0.5 }}
                />
              </Swipeable>
            )}
          />
        )}
      </Loaded>
      <FAB
        icon="plus"
        accessibilityLabel="Add Client"
        style={[styles.fab, { backgroundColor: colors.primary }]}
        color={colors.onPrimary}
        onPress={() => navigation.navigate("ClientCreate")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  search: { margin: 16 },
  // Room at the end so that the round button never covers the last client.
  list: { paddingBottom: 88 },
  empty: { alignItems: "center", padding: 48, gap: 16 },
  fab: { position: "absolute", right: 16, bottom: 16 },
  swipeAction: { justifyContent: "center", paddingHorizontal: 20 },
});
