import { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";
import { errorMessage } from "@policydesk/shared/errors";
import { supabase } from "@/lib/supabase";

type FormErrors = {
  email?: string;
  password?: string;
  submit?: string;
};

export function AuthScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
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
    <KeyboardAvoidingView behavior="padding" style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.panel, { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant }]}>
          <Text style={[styles.eyebrow, { color: theme.colors.primary }]}>PolicyDesk</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.onSurface }]}>
            Log in
          </Text>
          <Text style={[styles.body, { color: theme.colors.onSurfaceVariant }]}>Access your client book and payment dashboard.</Text>

          <Text style={[styles.label, { color: theme.colors.onSurface }]}>Email</Text>
          <TextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="username"
            autoCorrect={false}
            inputMode="email"
            onChangeText={setEmail}
            onSubmitEditing={() => passwordInput.current?.focus()}
            returnKeyType="next"
            style={[styles.input, { borderColor: theme.colors.outlineVariant, color: theme.colors.onSurface, backgroundColor: theme.colors.background }]}
            submitBehavior="submit"
            textContentType="username"
            value={email}
          />
          {errors.email ? <Text style={[styles.error, { color: theme.colors.error }]}>{errors.email}</Text> : null}

          <Text style={[styles.label, { color: theme.colors.onSurface }]}>Password</Text>
          <TextInput
            ref={passwordInput}
            accessibilityLabel="Password"
            autoCapitalize="none"
            autoComplete="current-password"
            onChangeText={setPassword}
            onSubmitEditing={handleSubmit}
            returnKeyType="go"
            secureTextEntry
            style={[styles.input, { borderColor: theme.colors.outlineVariant, color: theme.colors.onSurface, backgroundColor: theme.colors.background }]}
            textContentType="password"
            value={password}
          />
          {errors.password ? (
            <Text style={[styles.error, { color: theme.colors.error }]}>{errors.password}</Text>
          ) : null}

          {errors.submit ? (
            <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[styles.error, { color: theme.colors.error }]}>
              {errors.submit}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={handleSubmit}
            disabled={submitting}
            style={[styles.button, { backgroundColor: theme.colors.primary }, submitting && styles.buttonDisabled]}
          >
            <Text style={[styles.buttonText, { color: theme.colors.onPrimary }]}>
              {submitting ? "Please wait…" : "Log in"}
            </Text>
          </Pressable>

          <Text style={[styles.help, { color: theme.colors.onSurfaceVariant }]}>
            Forgot your password? Choose a new one in the web app, on its log-in page.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  panel: {
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 28,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
  },
  input: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  error: {
    fontSize: 13,
  },
  button: {
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 8,
    paddingHorizontal: 16,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    fontWeight: "700",
    fontSize: 15,
  },
  help: {
    fontSize: 13,
    lineHeight: 18,
  },
});
