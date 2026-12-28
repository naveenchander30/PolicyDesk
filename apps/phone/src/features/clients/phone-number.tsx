import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { whatsAppNumber } from "@policydesk/shared/phone";
import { Fact } from "@/components/fact";
import { Problem } from "@/components/problem";
import { Sheet, SheetRow } from "@/components/sheet";
import { Text } from "@/components/text";
import { EDGE } from "@/theme";

/** A phone number to press, for a call or a chat. */
export function PhoneNumber({ phone, client }: { phone: string; client: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState("");

  // Agents also write "98765 43210 / 98111 22334" or "98765 43210 (son)". A call goes to the first number.
  const toCall = phone.match(/\+?\d[\d\s().-]*/)?.[0].replace(/[^\d+]/g, "");
  if (!toCall) return <Fact label="Phone" value={phone} />;
  const chat = whatsAppNumber(phone);

  function show() {
    setProblem("");
    setIsOpen(true);
  }

  async function open(url: string, app: string) {
    try {
      await Linking.openURL(url);
      setIsOpen(false);
    } catch {
      setProblem(`${app} could not be opened on this device.`);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Phone: ${phone}`}
        accessibilityHint={chat ? "Call or open WhatsApp" : "Call"}
        onPress={show}
        style={({ pressed }) => [styles.number, pressed && styles.pressed]}
      >
        <Text>
          <Text variant="quiet" color="dim">Phone: </Text>
          <Text variant="strong" style={styles.link}>{phone}</Text>
        </Text>
      </Pressable>
      {isOpen ? (
        <Sheet title={client} onClose={() => setIsOpen(false)}>
          <Text selectable color="dim" style={styles.copy}>{phone}</Text>
          <SheetRow title="Call" detail={toCall} onPress={() => open(`tel:${toCall}`, "The phone app")} />
          {chat ? (
            <SheetRow
              title="Open WhatsApp"
              detail={`a chat with ${chat}`}
              onPress={() => open(`https://wa.me/${chat.slice(1)}`, "WhatsApp")}
            />
          ) : null}
          {problem ? <View style={styles.problem}><Problem message={problem} /></View> : null}
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  number: { minHeight: 44, justifyContent: "center" },
  pressed: { opacity: 0.6 },
  link: { textDecorationLine: "underline" },
  copy: { paddingHorizontal: EDGE, paddingBottom: 14 },
  problem: { paddingHorizontal: EDGE, paddingVertical: 14 },
});
