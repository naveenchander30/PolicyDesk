import { Linking, StyleSheet, View } from "react-native";
import { contactName, dayLabel, timeInIndia } from "@policydesk/shared/chat";
import { spacedNumber } from "@policydesk/shared/phone";
import { Fact } from "@/components/fact";
import { Sheet, SheetRow } from "@/components/sheet";
import { useAppNavigation } from "@/navigation/routes";
import { EDGE } from "@/theme";
import type { Conversation } from "./message.types";

/** Everything that WhatsApp says about who writes, and the ways on from there. */
export function ContactSheet({ talk, onClose }: { talk: Conversation; onClose: () => void }) {
  const navigation = useAppNavigation<"Chat">();
  const { contact_phone: phone, contact_name, client_id: clientId, last_inbound_at: lastWrote } = talk;

  return (
    <Sheet title={contactName(talk)} onClose={onClose}>
      <View style={styles.facts}>
        {phone ? <Fact label="Number" value={spacedNumber(phone)} /> : null}
        {contact_name ? <Fact label="Name in WhatsApp" value={contact_name} /> : null}
        {lastWrote ? <Fact label="Last wrote" value={`${dayLabel(lastWrote)}, ${timeInIndia(lastWrote)}`} /> : null}
        {clientId ? null : <Fact label="Client" value="not linked yet. That is done on the PolicyDesk website." />}
      </View>
      {clientId ? (
        <SheetRow
          title="Open client"
          detail="policies and payments"
          onPress={() => {
            onClose();
            navigation.navigate("ClientDetail", { id: clientId });
          }}
        />
      ) : null}
      {phone ? <SheetRow title="Call" detail={spacedNumber(phone)} onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({ facts: { gap: 3, paddingHorizontal: EDGE, paddingBottom: 16 } });
