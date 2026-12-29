import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { errorMessage } from "@policydesk/shared/errors";
import { readAddress } from "@policydesk/shared/connect";
import { Brand } from "@/components/brand";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useInsets } from "@/lib/insets";
import { findServer, moveTo, type Server } from "@/lib/server";
import { withinLimit } from "@/lib/within-limit";
import { COLUMN, EDGE, useColors } from "@/theme";

type Props = {
  /** The address a link has brought, or nothing. */
  offered: string;
  /** The server this phone is connected to now. */
  current?: Server;
  onConnected: (server: Server) => void;
  onCancel?: () => void;
};

/** Asks where the agent's PolicyDesk is. An address from a link is only looked up: nothing is saved without a yes. */
export function ConnectScreen({ offered, current, onConnected, onCancel }: Props) {
  const colors = useColors();
  const { top, bottom } = useInsets();
  const [address, setAddress] = useState(offered);
  const [found, setFound] = useState<Server | null>(null);
  const [problem, setProblem] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const look = useCallback(async (typed: string) => {
    setProblem("");
    setIsBusy(true);
    try {
      setFound(await withinLimit((signal) => findServer(typed, signal)));
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (offered) look(offered);
  }, [offered, look]);

  async function connect(server: Server) {
    setProblem("");
    setIsBusy(true);
    try {
      await moveTo(server, Boolean(current));
      onConnected(server);
    } catch (error) {
      setProblem(errorMessage(error));
      setIsBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.screen, { backgroundColor: colors.ground }]}>
      <StatusBar style="light" />
      <View style={[styles.stage, { paddingTop: top + 18, backgroundColor: colors.stage }]}>
        <Brand />
      </View>
      <ScrollView contentContainerStyle={[styles.form, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {found ? (
          <>
            <View style={styles.words}>
              <Text variant="heading" accessibilityRole="header">Connect to this address?</Text>
              <Text variant="title" style={styles.host}>{readAddress(found.address).host}</Text>
              <Text color="dim">
                Say yes only if you know it. Whoever runs it can read the password and the clients you enter.
              </Text>
            </View>
            {current ? (
              <Text>
                {`This phone is connected to ${readAddress(current.address).host} now. It is signed out there first, and everything the app has stored on this phone is removed. Your records there stay as they are.`}
              </Text>
            ) : null}
            {found.address.startsWith("http:") || found.url.startsWith("http:") ? (
              <Text variant="strong" color="lateText">
                This connection is not encrypted. Others in the same network could read everything, so use it only to try things out.
              </Text>
            ) : null}
            {problem ? <Problem message={problem} /> : null}
            <Button title="Yes, connect" onPress={() => connect(found)} isBusy={isBusy} />
            <Button title="No" onPress={onCancel ?? (() => setFound(null))} disabled={isBusy} isQuiet />
          </>
        ) : (
          <>
            <View style={styles.words}>
              <Text variant="title" accessibilityRole="header">Connect</Text>
              <Text color="dim">
                Enter the address at which you open PolicyDesk in the browser. Or open the page “Phone” there and scan its code with the camera.
              </Text>
            </View>
            <TextField
              label="Address of your PolicyDesk"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
              inputMode="url"
              onChangeText={setAddress}
              onSubmitEditing={() => look(address)}
              placeholder="policydesk.example.com"
              returnKeyType="go"
              value={address}
            />
            {problem ? <Problem message={problem} /> : null}
            <Button title="Continue" onPress={() => look(address)} isBusy={isBusy} />
            {onCancel ? <Button title="Cancel" onPress={onCancel} isQuiet /> : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: { paddingHorizontal: EDGE, paddingBottom: 18 },
  form: { ...COLUMN, paddingHorizontal: EDGE, paddingTop: 26, gap: 20 },
  words: { gap: 8 },
  host: { flexShrink: 1 },
});
