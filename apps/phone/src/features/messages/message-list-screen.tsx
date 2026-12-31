import { memo, useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { contactName, dayLabel, isToday, timeInIndia } from "@policydesk/shared/chat";
import { Choices, Empty } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { SearchField } from "@/components/search-field";
import { Text } from "@/components/text";
import { useAppNavigation } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { type ConversationView, fetchConversations, hasConnection } from "./message.queries";
import { Initials } from "./initials";
import type { Conversation } from "./message.types";
import { usePulse } from "./use-pulse";

const VIEWS: { value: ConversationView; label: string }[] = [
  { value: "all", label: "All" },
  { value: "needs-reply", label: "Needs reply" },
];

const ROWS_AT_ONCE = 50;

export default function MessageListScreen() {
  const colors = useColors();
  const [view, setView] = useState<ConversationView>("all");
  const [search, setSearch] = useState("");
  const [wanted, setWanted] = useState("");
  const [limit, setLimit] = useState(ROWS_AT_ONCE);

  useEffect(() => {
    const timer = setTimeout(() => setWanted(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const talks = await fetchConversations(view, wanted, limit, signal);
        // Whoever has messages does not need to be told how to get them.
        const isConnected = talks.length > 0 || (await hasConnection(signal));
        return { of: `${view} ${wanted}`, talks, isConnected, mayHaveMore: talks.length === limit };
      },
      [view, wanted, limit],
    ),
  );
  usePulse(null, load.reload);
  // What belongs to another view or search must not be shown as if it were the answer to this one.
  const data = load.data?.of === `${view} ${wanted}` ? load.data : undefined;

  return (
    <View style={styles.container}>
      <SearchField label="Search messages" placeholder="Name or number" value={search} onChange={setSearch} />
      <Choices choices={VIEWS} value={view} onChange={setView} />
      <Loaded load={{ ...load, data }}>
        {({ talks, isConnected, mayHaveMore }) => (
          <FlatList
            data={talks}
            keyExtractor={(talk) => talk.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
            onEndReached={() => mayHaveMore && setLimit(talks.length + ROWS_AT_ONCE)}
            ListEmptyComponent={
              wanted ? (
                <Empty text="No conversation matches your search" />
              ) : view === "needs-reply" ? (
                <Empty text="Nobody is waiting for a reply" />
              ) : isConnected ? (
                <Empty text="No messages yet">
                  <Text color="dim" style={styles.hint}>To write first, open a client and press Message.</Text>
                </Empty>
              ) : (
                <Empty text="No WhatsApp Business number is connected">
                  <Text color="dim" style={styles.hint}>Connect one on the PolicyDesk website, under Settings.</Text>
                </Empty>
              )
            }
            renderItem={({ item }) => <Row talk={item} />}
          />
        )}
      </Loaded>
    </View>
  );
}

const Row = memo(function Row({ talk }: { talk: Conversation }) {
  const navigation = useAppNavigation<"MessageList">();
  const colors = useColors();
  const name = contactName(talk);
  const isUnread = talk.unread_count > 0;
  const at = talk.last_message_at!;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate("Chat", { id: talk.id })}
      style={({ pressed }) => [styles.row, { borderBottomColor: colors.rule }, pressed && { backgroundColor: colors.panel }]}
    >
      <Initials name={name} />
      <View style={styles.words}>
        <View style={styles.line}>
          <Text variant="name" numberOfLines={1} style={styles.grow}>{name}</Text>
          <Text variant="quiet" color={isUnread ? "text" : "dim"}>{isToday(at) ? timeInIndia(at) : dayLabel(at)}</Text>
        </View>
        <View style={styles.line}>
          <Text variant={isUnread ? "strong" : "body"} color={isUnread ? "text" : "dim"} numberOfLines={1} style={styles.grow}>
            {talk.last_message_direction === "out" ? "You: " : ""}{talk.last_message_text || "File"}
          </Text>
          {isUnread ? (
            <View accessible accessibilityLabel={`${talk.unread_count} unread`} style={[styles.count, { backgroundColor: colors.text }]}>
              <Text variant="small" color="ground" style={styles.number}>{talk.unread_count}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { ...COLUMN, paddingBottom: 24 },
  hint: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 13, minHeight: 74, paddingHorizontal: EDGE, paddingVertical: 12, borderBottomWidth: 1 },
  words: { flex: 1, gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  count: { minWidth: 24, paddingHorizontal: 6, paddingVertical: 2, alignItems: "center" },
  number: { fontVariant: ["tabular-nums"] },
});
