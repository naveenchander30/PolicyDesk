import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { LONGEST_TEXT, timeLeft } from "@policydesk/shared/chat";
import { errorMessage } from "@policydesk/shared/errors";
import { Icon } from "@/components/icon";
import { Text } from "@/components/text";
import { NoAnswer } from "@/lib/ask-server";
import { newId } from "@/lib/new-id";
import { COLUMN, EDGE, FONTS, useColors } from "@/theme";
import { sendMessage } from "./message.queries";

type Props = {
  conversationId: string;
  /** Until when WhatsApp accepts a free text. */
  freeUntil: Date;
  /** Shows the message in the chat before the server has it, and takes it away again when it did not go out. */
  onSending: (message: { id: string; text: string } | null) => void;
  /** Reads the chat again. */
  onSent: () => Promise<void>;
};

export function Composer({ conversationId, freeUntil, onSending, onSent }: Props) {
  const colors = useColors();
  const [text, setText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState("");
  // A message keeps its id until its result is known, and the server sends an id only once.
  const waiting = useRef<{ id: string; text: string } | null>(null);
  const now = useTime();
  const canSend = Boolean(text.trim()) && !isSending;

  async function send() {
    const typed = text.trim();
    if (waiting.current?.text !== typed) waiting.current = { id: newId(), text: typed };
    const message = waiting.current;
    setIsSending(true);
    setProblem("");
    setText("");
    onSending(message);

    let failed = "";
    try {
      const answer = await sendMessage(message.id, conversationId, { text: typed });
      waiting.current = null;
      if (answer.status === "failed") failed = answer.problem ?? "Not sent.";
    } catch (error) {
      failed = errorMessage(error);
      if (error instanceof NoAnswer) failed += " The message may have been sent. Press Send again: it goes out only once.";
      else waiting.current = null;
    }
    if (failed) {
      setProblem(failed);
      // What was typed meanwhile stays, below the text that comes back.
      setText((later) => (later.trim() ? `${typed}\n${later}` : typed));
    }
    await onSent();
    onSending(null);
    setIsSending(false);
  }

  return (
    <View style={[styles.bar, { borderTopColor: colors.text }]}>
      {problem ? <Text variant="small" color="lateText" accessibilityRole="alert">{problem}</Text> : null}
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Message"
          placeholder="Write a message"
          placeholderTextColor={colors.dim}
          selectionColor={colors.late}
          cursorColor={colors.text}
          value={text}
          onChangeText={setText}
          maxLength={LONGEST_TEXT}
          multiline
          style={[styles.input, { color: colors.text, borderColor: colors.dim }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend, busy: isSending }}
          disabled={!canSend}
          onPress={send}
          style={[styles.send, { backgroundColor: colors.text }, !canSend && styles.off]}
        >
          <Icon name="send" color={colors.ground} />
        </Pressable>
      </View>
      <Text variant="small" color="dim">{`You can write freely for another ${timeLeft(freeUntil, now)}.`}</Text>
    </View>
  );
}

function useTime(): Date {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return time;
}

const styles = StyleSheet.create({
  bar: { ...COLUMN, gap: 6, paddingHorizontal: EDGE, paddingTop: 10, paddingBottom: 8, borderTopWidth: 1.5 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  // Grows with the text, up to five lines.
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontFamily: FONTS.medium,
    fontSize: 17,
    outlineStyle: "solid",
    outlineWidth: 0,
  },
  send: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.45 },
});
