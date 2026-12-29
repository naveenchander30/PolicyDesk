import { useCallback, useEffect, useState } from "react";
import { Linking, Modal, StyleSheet, View } from "react-native";
import { addressInLink, readAddress } from "@policydesk/shared/connect";
import { getSupabaseEnv } from "@/lib/env";
import { storedServer, type Server } from "@/lib/server";
import { openProject } from "@/lib/supabase";
import { ConnectScreen } from "@/screens/connect-screen";
import { EDGE, useColors } from "@/theme";
import { AuthGate } from "./auth-gate";
import { Button } from "./button";
import { Loading } from "./loading";
import { Problem } from "./problem";
import { Text } from "./text";

const hostOf = (server: Server) => readAddress(server.address).host;

/** Lets the app open only when it knows its server. Settings from the build come first, and nothing on the phone changes them. */
export function ServerGate() {
  return getSupabaseEnv() ? <AuthGate /> : <ChosenServer />;
}

function ChosenServer() {
  const colors = useColors();
  // Undefined until the phone's storage has answered.
  const [server, setServer] = useState<Server | null>();
  const [isUnreadable, setIsUnreadable] = useState(false);
  /** What a link has brought, or nothing yet when the agent asked for the form. Null while neither did. */
  const [offered, setOffered] = useState<string | null>(null);

  const read = useCallback(() => {
    setIsUnreadable(false);
    storedServer().then(
      (stored) => {
        if (stored) openProject(stored);
        setServer(stored);
      },
      () => setIsUnreadable(true),
    );
  }, []);

  useEffect(read, [read]);

  useEffect(() => {
    const open = (link: string | null) => {
      const address = link && addressInLink(link);
      if (address) setOffered(address);
    };
    Linking.getInitialURL().then(open, () => {});
    const links = Linking.addEventListener("url", ({ url }) => open(url));
    return () => links.remove();
  }, []);

  const close = useCallback(() => setOffered(null), []);

  function connected(next: Server) {
    setServer(next);
    setOffered(null);
  }

  if (server === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: colors.ground }]}>
        {isUnreadable ? <Problem message="Could not read what this phone has stored." onRetry={read} /> : <Loading />}
      </View>
    );
  }

  if (!server) return <ConnectScreen key={offered} offered={offered ?? ""} onConnected={connected} />;

  // A link to the server that is in use already changes nothing.
  const isOpen = offered !== null && !isSame(offered, server);
  return (
    <>
      <AuthGate
        key={`${server.address} ${server.url}`}
        server={
          <View style={styles.server}>
            <Text color="dim">{`Connected to ${hostOf(server)}`}</Text>
            <Button title="Use another address" onPress={() => setOffered("")} isQuiet />
          </View>
        }
      />
      {/* On top of the app, because a form that is being filled in must survive a link that is turned down. */}
      <Modal visible={isOpen} animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
        <ConnectScreen key={offered} offered={offered ?? ""} current={server} onConnected={connected} onCancel={close} />
      </Modal>
    </>
  );
}

function isSame(address: string, server: Server) {
  try {
    return readAddress(address).origin === server.address;
  } catch {
    return false;
  }
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", padding: EDGE },
  server: { gap: 12, alignItems: "flex-start" },
});
