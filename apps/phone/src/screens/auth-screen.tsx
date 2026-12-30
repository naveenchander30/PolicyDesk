import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Linking, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { errorMessage } from "@policydesk/shared/errors";
import type { PolicyFacts } from "@policydesk/shared/rosette";
import { readSignInWays, type SignInWays } from "@policydesk/shared/sign-in";
import { Brand } from "@/components/brand";
import { Button } from "@/components/button";
import { Loading } from "@/components/loading";
import { Problem } from "@/components/problem";
import { Rosette } from "@/components/rosette";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { finishGoogle, isNewAnswer, openGoogle } from "@/lib/google-sign-in";
import { useInsets } from "@/lib/insets";
import { project, supabase } from "@/lib/supabase";
import { COLUMN, EDGE, useColors } from "@/theme";
import { ForgotPassword } from "./forgot-password";

// Eleven years of one health policy, all paid.
const PAID_UP: PolicyFacts = { years: 11, ring: "paid", daysLate: 0 };

const LONGEST_WAIT_MS = 5_000;

type FormErrors = {
  email?: string;
  password?: string;
  submit?: string;
};

export function AuthScreen({ server }: { server?: ReactNode }) {
  const colors = useColors();
  const { top, bottom } = useInsets();
  const { width } = useWindowDimensions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [hasForgotten, setHasForgotten] = useState(false);
  const goBack = useCallback(() => setHasForgotten(false), []);
  const passwordInput = useRef<TextInput>(null);
  /** How people may sign in. Undefined while the server is asked, and null when it did not answer. */
  const [ways, setWays] = useState<SignInWays | null>();

  useEffect(() => {
    if (ways !== undefined) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LONGEST_WAIT_MS);
    let isCurrent = true;
    readSignInWays(project, { signal: controller.signal }).then((answer) => isCurrent && setWays(answer));
    return () => {
      isCurrent = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [ways]);

  /** Does one step of signing in, and shows what went wrong. When it worked, AuthGate shows the app. */
  const attempt = useCallback(async (step: () => Promise<unknown>) => {
    setErrors({});
    setSubmitting(true);
    try {
      await step();
    } catch (error) {
      setErrors({ submit: errorMessage(error) });
    } finally {
      setSubmitting(false);
    }
  }, []);

  // The browser opens the app again after Google. Android may have closed it meanwhile.
  useEffect(() => {
    const open = (link: string | null) => {
      if (isNewAnswer(link)) void attempt(() => finishGoogle(link));
    };
    Linking.getInitialURL().then(open, () => {});
    const links = Linking.addEventListener("url", ({ url }) => open(url));
    return () => links.remove();
  }, [attempt]);

  async function handleSubmit() {
    if (submitting) return;

    const nextErrors: FormErrors = {};

    if (!email.trim()) {
      nextErrors.email = "Email is required.";
    }

    if (!password) {
      nextErrors.password = "Password is required.";
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;

    await attempt(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    });
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.screen, { backgroundColor: colors.ground }]}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom + 24 }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <View style={[styles.stage, { height: top + 170, paddingTop: top + 18, backgroundColor: colors.stage }]}>
          <View style={[styles.drawing, { left: Math.max(width * 0.3, width - 330), top: top - 80 }]}>
            <Rosette facts={PAID_UP} typeName="Health" size={400} ink={colors.stageText} draws />
          </View>
          <Brand />
        </View>

        <View style={styles.form}>
          {hasForgotten ? (
            <ForgotPassword email={email} onEmail={setEmail} onBack={goBack} />
          ) : (
            <>
              <View>
                <Text variant="title" accessibilityRole="header" style={styles.title}>Log in</Text>
                <Text color="dim">Access your client book and payment dashboard.</Text>
              </View>

              {ways === undefined ? <Loading /> : null}
              {ways === null ? <Problem message="Could not reach PolicyDesk. Check your connection." onRetry={() => setWays(undefined)} /> : null}
              {ways?.password ? (
                <>
                  <TextField
                    label="Email"
                    autoCapitalize="none"
                    autoComplete="username"
                    autoCorrect={false}
                    inputMode="email"
                    onChangeText={setEmail}
                    onSubmitEditing={() => passwordInput.current?.focus()}
                    returnKeyType="next"
                    submitBehavior="submit"
                    textContentType="username"
                    value={email}
                    error={errors.email}
                  />
                  <TextField
                    ref={passwordInput}
                    label="Password"
                    autoCapitalize="none"
                    autoComplete="current-password"
                    onChangeText={setPassword}
                    onSubmitEditing={handleSubmit}
                    returnKeyType="go"
                    secureTextEntry
                    textContentType="password"
                    value={password}
                    error={errors.password}
                  />
                </>
              ) : null}

              {errors.submit ? <Problem message={errors.submit} /> : null}

              {ways?.password ? <Button title="Log in" onPress={handleSubmit} isBusy={submitting} /> : null}
              {ways?.google ? (
                <Button title="Continue with Google" onPress={() => attempt(openGoogle)} isQuiet={ways.password} isBusy={submitting} />
              ) : null}
              {ways?.password ? <Button title="Forgot your password?" onPress={() => setHasForgotten(true)} isQuiet /> : null}
              {ways ? (
                <Text color="dim">
                  {ways.password ? "No account yet? Contact your agency admin." : "Only Google accounts that were added to PolicyDesk get in."}
                </Text>
              ) : null}
              {server}
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: { overflow: "hidden", paddingHorizontal: EDGE },
  drawing: { position: "absolute" },
  form: { ...COLUMN, paddingHorizontal: EDGE, paddingTop: 26, gap: 20 },
  title: { fontSize: 46, lineHeight: 54, letterSpacing: -1.8 },
});
