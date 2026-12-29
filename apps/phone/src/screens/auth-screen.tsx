import { useCallback, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { errorMessage } from "@policydesk/shared/errors";
import type { PolicyFacts } from "@policydesk/shared/rosette";
import { Brand } from "@/components/brand";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { Rosette } from "@/components/rosette";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useInsets } from "@/lib/insets";
import { supabase } from "@/lib/supabase";
import { COLUMN, EDGE, useColors } from "@/theme";
import { ForgotPassword } from "./forgot-password";

// Eleven years of one health policy, all paid.
const PAID_UP: PolicyFacts = { years: 11, ring: "paid", daysLate: 0 };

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

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });

      if (error) {
        setErrors({ submit: errorMessage(error) });
      }
    } catch (error) {
      setErrors({ submit: errorMessage(error) });
    } finally {
      setSubmitting(false);
    }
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

              {errors.submit ? <Problem message={errors.submit} /> : null}

              <Button title="Log in" onPress={handleSubmit} isBusy={submitting} />
              <Button title="Forgot your password?" onPress={() => setHasForgotten(true)} isQuiet />
              <Text color="dim">No account yet? Contact your agency admin.</Text>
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
