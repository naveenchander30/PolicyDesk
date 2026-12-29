import { useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { whatsAppNumber } from "@policydesk/shared/phone";
import { renewalText } from "@policydesk/shared/renewal";
import { wasRefused } from "@policydesk/shared/safe-save";
import { Button } from "@/components/button";
import { Empty } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { useNotices } from "@/components/notices";
import { Sheet, SheetRow } from "@/components/sheet";
import { Text } from "@/components/text";
import { withinLimit } from "@/lib/within-limit";
import { useAppNavigation } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { closeRenewal, fetchRenewals, type Renewal } from "./renewals";

const nameOf = ({ insurance_type, policy_number }: Renewal) => [insurance_type, policy_number].filter(Boolean).join(" ");

/** Policies that end soon or ended lately, the next one first. */
export function RenewalList() {
  const load = useLoad(fetchRenewals);
  const colors = useColors();
  const [chosen, setChosen] = useState<Renewal | null>(null);
  const { show, save } = useNotices();

  /** Both ways can be repeated without harm. */
  function setClosed(renewal: Renewal, isClosed: boolean) {
    const what = `${nameOf(renewal)} of ${renewal.client_name}`;
    const undo = () => setClosed(renewal, false);

    save(renewal.policy_id, async () => {
      try {
        const isSaved = await withinLimit((signal) => closeRenewal(renewal, isClosed, signal));
        if (!isSaved) return { text: `${what} was changed or deleted in the meantime. Nothing was saved.` };
        if (isClosed) return { text: `${renewal.client_name} does not renew ${nameOf(renewal)}.`, undo };
        return { text: `${what} is on the list again.` };
      } catch (error) {
        const retry = () => setClosed(renewal, isClosed);
        if (wasRefused(error)) return { text: `Could not change ${what}. ${errorMessage(error)}`, retry };
        // It may have left the list, and nothing else in the app would bring it back.
        const unsure = `Not sure whether ${what} ${isClosed ? "left the list" : "is on the list again"}.`;
        return { text: `${unsure} ${errorMessage(error)}`, retry, undo: isClosed ? undo : undefined };
      }
    });
  }

  async function write(renewal: Renewal) {
    const number = whatsAppNumber(renewal.client_phone)!.slice(1);
    try {
      await Linking.openURL(`https://wa.me/${number}?text=${encodeURIComponent(renewalText(renewal))}`);
    } catch {
      show({ text: "WhatsApp could not be opened on this device." });
    }
  }

  return (
    <View style={styles.container}>
      <Loaded load={load}>
        {(renewals) => (
          <FlatList
            data={renewals}
            keyExtractor={({ policy_id }) => policy_id}
            contentContainerStyle={styles.list}
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
            ListEmptyComponent={<Empty text="No policy ends in the next 45 days." />}
            renderItem={({ item }) => <Row renewal={item} onRenew={() => setChosen(item)} />}
          />
        )}
      </Loaded>
      {chosen ? (
        <RenewSheet
          renewal={chosen}
          onClose={() => setChosen(null)}
          onWrite={() => write(chosen)}
          onNotRenewing={() => setClosed(chosen, true)}
        />
      ) : null}
    </View>
  );
}

function Row({ renewal, onRenew }: { renewal: Renewal; onRenew: () => void }) {
  const navigation = useAppNavigation<"PolicyList">();
  const colors = useColors();
  const today = dayInIndia();
  const { policy_id, client_name, expires_on, premium_amount } = renewal;
  const hasEnded = expires_on < today;
  const when = expires_on === today ? "Ends today" : `${hasEnded ? "Ended" : "Ends"} on ${formatDate(expires_on)}`;

  return (
    <View style={[styles.row, { borderBottomColor: colors.rule }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens the policy"
        onPress={() => navigation.navigate("PolicyDetail", { id: policy_id })}
        style={({ pressed }) => [styles.facts, pressed && styles.pressed]}
      >
        <Text variant="name">{client_name}</Text>
        <Text color="dim">{nameOf(renewal)}</Text>
        <Text variant="quiet" color={hasEnded ? "lateText" : "dim"}>{when}</Text>
      </Pressable>
      <View style={styles.side}>
        <Text variant="amount">{formatRupees(premium_amount)}</Text>
        <Button title="Renew" accessibilityLabel={`Renew ${nameOf(renewal)} of ${client_name}`} onPress={onRenew} isQuiet={!hasEnded} />
      </View>
    </View>
  );
}

type SheetProps = { renewal: Renewal; onClose: () => void; onWrite: () => void; onNotRenewing: () => void };

function RenewSheet({ renewal, onClose, onWrite, onNotRenewing }: SheetProps) {
  const navigation = useAppNavigation<"PolicyList">();
  const { policy_id, client_name, client_phone } = renewal;
  const andClose = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <Sheet title={`${client_name}, ${nameOf(renewal)}`} onClose={onClose}>
      {whatsAppNumber(client_phone) ? (
        <SheetRow title="Ask on WhatsApp" detail="with a ready message that you can change" onPress={andClose(onWrite)} />
      ) : null}
      <SheetRow
        title="New policy"
        detail="starts where this one ends"
        onPress={andClose(() => navigation.navigate("PolicyCreate", { renews: policy_id }))}
      />
      <SheetRow
        title="Same policy, new end date"
        detail="when the insurer keeps the policy"
        onPress={andClose(() => navigation.navigate("PolicyEdit", { id: policy_id }))}
      />
      <SheetRow title="Not renewing" detail="takes it off this list" onPress={andClose(onNotRenewing)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Room at the end so that the notice never covers the last policy.
  list: { ...COLUMN, paddingHorizontal: EDGE, paddingBottom: 88 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13, borderBottomWidth: 1 },
  facts: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
  side: { alignItems: "flex-end", gap: 6 },
});
