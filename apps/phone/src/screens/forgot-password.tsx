import { useEffect, useState } from "react";
import { BackHandler, Platform, View } from "react-native";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { errorMessage } from "@policydesk/shared/errors";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { supabase } from "@/lib/supabase";

const LINK_SENT =
  "If there is an account with this email address, a link to choose a new password is on its way. " +
  "If nothing arrives within a few minutes, check the address and the spam folder, then try again.";

type Props = { email: string; onEmail: (email: string) => void; onBack: () => void };

/** Asks for a link by email. The new password is chosen on the page behind it, in the web app. */
export function ForgotPassword({ email, onEmail, onBack }: Props) {
  const [problem, setProblem] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);

  useEffect(() => {
    // A browser has no such button, and would complain.
    if (Platform.OS === "web") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  async function send() {
    setProblem("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setProblem("Enter the email address of your account.");

    setIsSending(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setIsSending(false);
    // Any other refusal, such as "too many requests", comes only for an account that exists, and the screen must not
    // tell whether it does.
    if (isAuthRetryableFetchError(error) && !error.status) return setProblem(errorMessage(error));
    setIsSent(true);
  }

  return (
    <>
      <View>
        <Text variant="title" accessibilityRole="header">New password</Text>
        <Text color="dim">
          {isSent ? LINK_SENT : "Enter your email address. We send you a link to a page where you can choose a new one."}
        </Text>
      </View>
      {isSent ? null : (
        <>
          <TextField
            label="Email"
            autoCapitalize="none"
            autoComplete="username"
            autoCorrect={false}
            inputMode="email"
            onChangeText={onEmail}
            onSubmitEditing={send}
            returnKeyType="send"
            textContentType="username"
            value={email}
          />
          {problem ? <Problem message={problem} /> : null}
          <Button title="Send link" onPress={send} isBusy={isSending} />
        </>
      )}
      <Button title="Back to log in" onPress={onBack} isQuiet />
    </>
  );
}
