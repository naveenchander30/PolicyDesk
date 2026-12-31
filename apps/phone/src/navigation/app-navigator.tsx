import { useRef, useState } from "react";
import { BlurTargetView } from "expo-blur";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { createMaterialTopTabNavigator } from "@react-navigation/material-top-tabs";
import { createNativeStackNavigator, type NativeStackNavigationOptions } from "@react-navigation/native-stack";
import {
  NavigationContainer,
  type Theme,
  useIsFocused,
  useNavigationContainerRef,
} from "@react-navigation/native";
import { DARK } from "@policydesk/shared/tokens";
import { NoticeProvider } from "@/components/notices";
import TodayScreen from "@/features/dashboard/today-screen";
import ClientListScreen from "@/features/clients/client-list-screen";
import ClientDetailScreen from "@/features/clients/client-detail-screen";
import ClientFormScreen from "@/features/clients/client-form-screen";
import PolicyListScreen from "@/features/policies/policy-list-screen";
import PolicyDetailScreen from "@/features/policies/policy-detail-screen";
import PolicyFormScreen from "@/features/policies/policy-form-screen";
import PaymentListScreen from "@/features/payments/payment-list-screen";
import PaymentFormScreen from "@/features/payments/payment-form-screen";
import ChatScreen from "@/features/messages/chat-screen";
import MessageListScreen from "@/features/messages/message-list-screen";
import TemplateFormScreen from "@/features/messages/template-form-screen";
import { useNotifications } from "@/features/messages/use-notifications";
import { useInsets } from "@/lib/insets";
import { prefersReducedMotion } from "@/lib/motion";
import { FONTS, useColors } from "@/theme";
import { AddButton } from "./add-button";
import type { Screens, Tabs } from "./routes";
import { TopBar } from "./top-bar";

const Tab = createMaterialTopTabNavigator<Tabs>();
const Stack = createNativeStackNavigator<Screens>();

const font = (fontFamily: string) => ({ fontFamily, fontWeight: "normal" }) as const;
const fonts: Theme["fonts"] = {
  regular: font(FONTS.medium),
  medium: font(FONTS.medium),
  bold: font(FONTS.bold),
  heavy: font(FONTS.heavy),
};

/** A form comes up from below, where the button for it is. */
const form = (title: string): NativeStackNavigationOptions => ({
  title,
  animation: prefersReducedMotion() ? "none" : "slide_from_bottom",
});

/** The four parts of the app, below one bar. A swipe leads from one to the next. */
function Home() {
  const page = useRef<View>(null);
  const [isAdding, setIsAdding] = useState(false);
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<keyof Tabs>("TodayHome");

  return (
    <View style={styles.app}>
      {/* The bar is dark in both themes. */}
      {useIsFocused() && !isAdding ? <StatusBar style="light" /> : null}
      <BlurTargetView
        ref={page}
        aria-hidden={isAdding}
        importantForAccessibility={isAdding ? "no-hide-descendants" : "auto"}
        style={styles.app}
      >
        <Tab.Navigator
          // Known before anything is measured, so that the parts lie side by side from the start.
          initialLayout={{ width }}
          screenListeners={({ route }) => ({ focus: () => setTab(route.name) })}
          tabBar={(props) => <TopBar {...props} />}
          // The next part is there before the finger pulls it in. It asks for its records when it opens.
          screenOptions={{ lazy: true, lazyPreloadDistance: 1, animationEnabled: !prefersReducedMotion() }}
        >
          <Tab.Screen name="TodayHome" component={TodayScreen} options={{ title: "Today" }} />
          <Tab.Screen name="ClientList" component={ClientListScreen} options={{ title: "Clients" }} />
          <Tab.Screen name="PolicyList" component={PolicyListScreen} options={{ title: "Policies" }} />
          <Tab.Screen name="PaymentList" component={PaymentListScreen} options={{ title: "Payments" }} />
        </Tab.Navigator>
      </BlurTargetView>
      <AddButton tab={tab} behind={page} isOpen={isAdding} onOpen={setIsAdding} />
    </View>
  );
}

export default function AppNavigator() {
  const navigation = useNavigationContainerRef<Screens>();
  const onReady = useNotifications(navigation);
  const { bottom } = useInsets();
  const colors = useColors();
  const theme: Theme = {
    dark: colors === DARK,
    colors: {
      primary: colors.text,
      background: colors.ground,
      card: colors.ground,
      text: colors.text,
      border: colors.rule,
      notification: colors.late,
    },
    fonts,
  };

  return (
    <NoticeProvider>
      {/* Nothing may lie below the phone's own bar at the bottom. */}
      <View style={[styles.app, { backgroundColor: colors.ground, paddingBottom: bottom }]}>
        <NavigationContainer ref={navigation} theme={theme} onReady={onReady}>
          {/* Records, forms and messages cover the four parts, so that going back returns there. */}
          <Stack.Navigator
            screenOptions={{
              // Records push the page aside, as pages in a book do.
              animation: prefersReducedMotion() ? "none" : "ios_from_right",
              contentStyle: { backgroundColor: colors.ground },
              headerStyle: { backgroundColor: colors.ground },
              headerTitleStyle: { ...font(FONTS.bold), fontSize: 17 },
              headerTintColor: colors.text,
              headerShadowVisible: false,
            }}
          >
            <Stack.Screen name="Home" component={Home} options={{ title: "PolicyDesk", headerShown: false }} />
            <Stack.Screen name="ClientDetail" component={ClientDetailScreen} options={{ title: "Client" }} />
            <Stack.Screen name="ClientCreate" component={ClientFormScreen} options={() => form("New client")} />
            <Stack.Screen name="ClientEdit" component={ClientFormScreen} options={{ title: "Edit client" }} />
            <Stack.Screen name="PolicyDetail" component={PolicyDetailScreen} options={{ title: "Policy" }} />
            <Stack.Screen name="PolicyCreate" component={PolicyFormScreen} options={() => form("New policy")} />
            <Stack.Screen name="PolicyEdit" component={PolicyFormScreen} options={{ title: "Edit policy" }} />
            <Stack.Screen name="PaymentCreate" component={PaymentFormScreen} options={() => form("New payment")} />
            <Stack.Screen name="MessageList" component={MessageListScreen} options={{ title: "Messages" }} />
            <Stack.Screen name="Chat" component={ChatScreen} options={{ title: "Chat" }} />
            <Stack.Screen name="TemplateCreate" component={TemplateFormScreen} options={() => form("Approved message")} />
          </Stack.Navigator>
        </NavigationContainer>
      </View>
    </NoticeProvider>
  );
}

const styles = StyleSheet.create({ app: { flex: 1 } });
