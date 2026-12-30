import { useCallback, useEffect, useState } from "react";
import { Linking, Modal, StyleSheet, View } from "react-native";
import { addressInLink, readAddress } from "@policydesk/shared/connect";
import { getSupabaseEnv } from "@/lib/env";
import { findServer, storedServer, type Server } from "@/lib/server";
import { openProject } from "@/lib/supabase";
import { withinLimit } from "@/lib/within-limit";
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

  /** Goes up with every connection, also to the same server, because each one makes a new client to listen to. */
  const [connection, setConnection] = useState(0);
  /** The server in use, as its address describes it now, when that is no longer what this phone has stored. */
  const [isOutdated, setIsOutdated] = useState(false);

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

  const close = useCallback(() => {
    setOffered(null);
    setIsOutdated(false);
  }, []);

  // A link to the server that is in use changes nothing, unless its key or its project was replaced.
  const isOwn = Boolean(offered && server && isSame(offered, server));
  useEffect(() => {
    if (!isOwn || !server) return;
    let isCurrent = true;
    withinLimit((signal) => findServer(server.address, signal)).then(
      (now) => {
        if (!isCurrent) return;
        if (now.url === server.url && now.anonKey === server.anonKey) setOffered(null);
        else setIsOutdated(true);
      },
      // Without an answer nothing is known to be wrong.
      () => isCurrent && setOffered(null),
    );
    return () => {
      isCurrent = false;
    };
  }, [isOwn, server]);

  function connected(next: Server) {
    setServer(next);
    setConnection((count) => count + 1);
    close();
  }

  if (server === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: colors.ground }]}>
        {isUnreadable ? <Problem message="Could not read what this phone has stored." onRetry={read} /> : <Loading />}
      </View>
    );
  }

  if (!server) return <ConnectScreen key={offered} offered={offered ?? ""} onConnected={connected} />;

  const isOpen = offered !== null && (!isOwn || isOutdated);
  return (
    <>
      <AuthGate
        key={connection}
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
