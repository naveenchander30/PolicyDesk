import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { contactName, dayLabel, freeTextUntil } from "@policydesk/shared/chat";
import { spacedNumber } from "@policydesk/shared/phone";
import { Button } from "@/components/button";
import { KeyboardSpace } from "@/components/keyboard-space";
import { Loaded, useLoad } from "@/components/load";
import { Loading } from "@/components/loading";
import { Text } from "@/components/text";
import { setOpenChat } from "@/lib/notifications";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { Composer } from "./composer";
import { ContactSheet } from "./contact-sheet";
import { Initials } from "./initials";
import { MessageBubble } from "./message-bubble";
import { fetchChat, markRead } from "./message.queries";
import type { Conversation, Message } from "./message.types";
import { usePulse } from "./use-pulse";

const MESSAGES_AT_ONCE = 50;
// The data API gives at most 1,000 rows at a time.
const MOST_MESSAGES = 1000;

export default function ChatScreen() {
  const { id } = useAppRoute<"Chat">().params;
  const navigation = useAppNavigation<"Chat">();
  const [limit, setLimit] = useState(MESSAGES_AT_ONCE);
  const [outgoing, setOutgoing] = useState<Message | null>(null);
  const load = useLoad(useCallback((signal: AbortSignal) => fetchChat(id, limit, signal), [id, limit]));
  usePulse(id, load.reload);

  // A notification about the chat that is on the screen would say what the agent sees already.
  useFocusEffect(
    useCallback(() => {
      setOpenChat(id);
      return () => setOpenChat(null);
    }, [id]),
  );

  const talk = load.data?.talk;
  const unread = talk?.unread_count;
  useEffect(() => {
    // Without a connection it stays unread, which is no harm.
    if (unread) markRead(id).catch(() => {});
  }, [id, unread]);

  const [isAsking, setIsAsking] = useState(false);
  const name = talk && contactName(talk);
  // The name of somebody without one is the number already.
  const number = talk?.contact_phone && talk.contact_phone !== name ? spacedNumber(talk.contact_phone) : null;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: name ?? "Chat",
      headerTitle: name
        ? () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${name}${number ? `, ${number}` : ""}`}
              accessibilityHint="Shows more about this contact"
              onPress={() => setIsAsking(true)}
              style={({ pressed }) => [styles.who, pressed && styles.pressed]}
            >
              <Initials name={name} size={38} />
              <View style={styles.words}>
                <Text variant="name" numberOfLines={1} maxFontSizeMultiplier={1.2}>{name}</Text>
                {number ? <Text variant="small" color="dim" numberOfLines={1} maxFontSizeMultiplier={1.2}>{number}</Text> : null}
              </View>
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, name, number]);

  const loaded = load.data?.messages;
  const messages = useMemo(() => {
    if (!loaded) return [];
    return outgoing && !loaded.some((message) => message.id === outgoing.id) ? [outgoing, ...loaded] : loaded;
  }, [loaded, outgoing]);

  return (
    <KeyboardSpace>
      <Loaded load={load}>
        {({ talk, connectedNumber, mayHaveMore }) => (
          <>
            <FlatList
              // The newest message is the first of the list, and is at the bottom.
              inverted
              data={messages}
              keyExtractor={(message) => message.id}
              style={styles.chat}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              onEndReached={() => mayHaveMore && setLimit((limit) => Math.min(limit + MESSAGES_AT_ONCE, MOST_MESSAGES))}
              ListFooterComponent={mayHaveMore && limit < MOST_MESSAGES ? <Loading /> : null}
              renderItem={({ item, index }) => {
                const earlier = messages[index + 1];
                const day = dayLabel(item.sent_at);
                const isNewDay = !earlier || dayLabel(earlier.sent_at) !== day;
                return (
                  <MessageBubble
                    message={item}
                    conversationId={id}
                    day={isNewDay ? day : undefined}
                    isFirst={isNewDay || earlier.direction !== item.direction}
                  />
                );
              }}
            />
            <Writing
              talk={talk}
              connectedNumber={connectedNumber}
              onSending={(message) => setOutgoing(message && asMessage(message))}
              onSent={load.reload}
            />
          </>
        )}
      </Loaded>
      {isAsking && talk ? <ContactSheet talk={talk} onClose={() => setIsAsking(false)} /> : null}
    </KeyboardSpace>
  );
}

const asMessage = ({ id, text }: { id: string; text: string }): Message => ({
  id, body: text, direction: "out", kind: "text", status: "pending", problem: null,
  media_id: null, media_type: null, media_name: null, sent_at: new Date().toISOString(),
});

type WritingProps = {
  talk: Conversation;
  connectedNumber: string | null;
  onSending: (message: { id: string; text: string } | null) => void;
  onSent: () => Promise<void>;
};

/** The place to write, or why only an approved message can be sent now. */
function Writing({ talk, connectedNumber, onSending, onSent }: WritingProps) {
  const navigation = useAppNavigation<"Chat">();
  const colors = useColors();
  const freeUntil = connectedNumber ? freeTextUntil(talk, connectedNumber) : null;
  if (freeUntil) return <Composer conversationId={talk.id} freeUntil={freeUntil} onSending={onSending} onSent={onSent} />;

  const why = !connectedNumber
    ? "To write from here, connect a WhatsApp Business number on the PolicyDesk website, under Settings."
    : talk.client_id
      ? "The client has not written in the last 24 hours, so WhatsApp allows only an approved message now."
      : "The client has not written in the last 24 hours. To send an approved message, first choose on the PolicyDesk website which client this is.";
  return (
    <View style={[styles.note, { borderTopColor: colors.text }]}>
      <Text color="dim">{why}</Text>
      {connectedNumber && talk.client_id ? (
        <Button title="Choose a message" onPress={() => navigation.navigate("TemplateCreate", { conversationId: talk.id, clientId: talk.client_id! })} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 48, maxWidth: 280 },
  words: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
  chat: { flex: 1 },
  content: { ...COLUMN, paddingHorizontal: EDGE, paddingVertical: 12 },
  note: { ...COLUMN, gap: 12, paddingHorizontal: EDGE, paddingVertical: 14, borderTopWidth: 1.5 },
});
