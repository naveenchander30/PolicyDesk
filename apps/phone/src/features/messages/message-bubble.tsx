import { memo, useEffect, useState } from "react";
import { Image, Linking, Modal, Pressable, StyleSheet, View } from "react-native";
import { isStuck, previewText, statusText, timeInIndia } from "@policydesk/shared/chat";
import { Text } from "@/components/text";
import { signedIn, webAddress } from "@/lib/ask-server";
import { useColors } from "@/theme";
import type { Message } from "./message.types";
import { Ticks } from "./ticks";

type Props = {
  message: Message;
  conversationId: string;
  /** Above the first message of a day. */
  day?: string;
  /** The first of several in a row points at whoever wrote it. */
  isFirst: boolean;
};

export const MessageBubble = memo(function MessageBubble({ message, conversationId, day, isFirst }: Props) {
  const colors = useColors();
  const { direction, body, problem } = message;
  const isOut = direction === "out";
  const letters = isOut ? "ground" : "text";
  const fill = isOut ? colors.text : colors.panel;

  return (
    <View>
      {day ? <Text variant="quiet" color="dim" style={styles.day}>{day}</Text> : null}
      {direction === "note" ? (
        <Text variant="quiet" color="dim" style={styles.day}>{body}</Text>
      ) : (
        <View style={[styles.bubble, isOut ? styles.out : styles.in, isFirst && styles.first, { backgroundColor: fill }]}>
          {isFirst ? (
            <View style={[styles.point, isOut ? { right: -8, borderLeftColor: fill, borderLeftWidth: 8 } : { left: -8, borderRightColor: fill, borderRightWidth: 8 }]} />
          ) : null}
          {message.media_id ? <ReceivedFile message={message} conversationId={conversationId} /> : null}
          {body ? <Text selectable color={letters} style={styles.text}>{body}</Text> : null}
          <View style={styles.facts}>
            <Text variant="small" color={letters} style={styles.time}>{timeInIndia(message.sent_at)}</Text>
            {isOut ? <Ticks status={isStuck(message) ? "unsure" : message.status} text={statusText(message)} /> : null}
          </View>
          {isOut && problem ? <Text variant="small" color="ground">{problem}</Text> : null}
        </View>
      )}
    </View>
  );
});

function ReceivedFile({ message, conversationId }: { message: Message; conversationId: string }) {
  const { id, kind, body, media_name, media_type, problem } = message;
  const name = media_name || previewText(kind, "");
  if (problem) return <Text>{`${name}. ${problem}`}</Text>;
  if (kind === "image" && /^image\/(jpeg|png|webp)$/.test(media_type ?? "")) return <Picture id={id} label={body || name} />;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => Linking.openURL(`${webAddress()}/messages/${conversationId}`).catch(() => {})}
      style={({ pressed }) => [styles.file, pressed && styles.pressed]}
    >
      <Text variant="strong" style={styles.link}>{name}</Text>
      <Text variant="small" color="dim">Opens on the PolicyDesk website</Text>
    </Pressable>
  );
}

function Picture({ id, label }: { id: string; label: string }) {
  const [headers, setHeaders] = useState<{ Authorization: string }>();
  const [isMissing, setIsMissing] = useState(false);
  const [isLarge, setIsLarge] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    signedIn().then((headers) => isCurrent && setHeaders(headers), () => isCurrent && setIsMissing(true));
    return () => {
      isCurrent = false;
    };
  }, []);

  if (isMissing) return <Text>The picture could not be loaded.</Text>;
  const source = headers && { uri: `${webAddress()}/api/messages/files/${id}`, headers };
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${label}. Opens in full size`} onPress={() => setIsLarge(true)}>
        <Image source={source} onError={() => setIsMissing(true)} resizeMode="cover" style={styles.picture} />
      </Pressable>
      <Modal visible={isLarge} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setIsLarge(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setIsLarge(false)} style={styles.large}>
          <Image source={source} resizeMode="contain" style={styles.whole} />
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  day: { textAlign: "center", paddingVertical: 14 },
  bubble: { maxWidth: "85%", marginTop: 4, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 7 },
  first: { marginTop: 10 },
  in: { alignSelf: "flex-start" },
  out: { alignSelf: "flex-end" },
  point: { position: "absolute", top: 0, borderBottomWidth: 11, borderBottomColor: "transparent" },
  text: { flexShrink: 1 },
  facts: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 },
  time: { opacity: 0.72 },
  picture: { width: 230, height: 230, marginTop: 2, marginBottom: 6 },
  large: { flex: 1, backgroundColor: "#0c0a0d" },
  whole: { flex: 1 },
  file: { minHeight: 44, justifyContent: "center" },
  link: { textDecorationLine: "underline" },
  pressed: { opacity: 0.6 },
});
