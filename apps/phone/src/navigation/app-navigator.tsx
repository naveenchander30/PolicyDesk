import type { ComponentType } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { NavigationContainer, type Theme, useNavigationContainerRef } from "@react-navigation/native";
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
import { FONTS, useColors } from "@/theme";
import type { Screens, Tabs } from "./routes";
import { TabBar } from "./tab-bar";

const Tab = createBottomTabNavigator<Tabs>();
const Stack = createNativeStackNavigator<Screens>();

const font = (fontFamily: string) => ({ fontFamily, fontWeight: "normal" }) as const;
const fonts: Theme["fonts"] = {
  regular: font(FONTS.medium),
  medium: font(FONTS.medium),
  bold: font(FONTS.bold),
  heavy: font(FONTS.heavy),
};

/**
 * A tab starts with its own screen. Records and forms can be opened in every tab, on top of the
 * screen the agent was on, so that going back returns there.
 */
function tabStack(name: keyof Screens, component: ComponentType, title: string) {
  return function TabStack() {
    const colors = useColors();
    return (
      <Stack.Navigator
        screenOptions={{
          contentStyle: { backgroundColor: colors.ground },
          headerStyle: { backgroundColor: colors.ground },
          headerTitleStyle: { ...font(FONTS.bold), fontSize: 17 },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      >
        {/* The first screen of a tab has its name in large letters itself. */}
        <Stack.Screen name={name} component={component} options={{ title, headerShown: false }} />
        <Stack.Screen name="ClientDetail" component={ClientDetailScreen} options={{ title: "Client" }} />
        <Stack.Screen name="ClientCreate" component={ClientFormScreen} options={{ title: "New client" }} />
        <Stack.Screen name="ClientEdit" component={ClientFormScreen} options={{ title: "Edit client" }} />
        <Stack.Screen name="PolicyDetail" component={PolicyDetailScreen} options={{ title: "Policy" }} />
        <Stack.Screen name="PolicyCreate" component={PolicyFormScreen} options={{ title: "New policy" }} />
        <Stack.Screen name="PolicyEdit" component={PolicyFormScreen} options={{ title: "Edit policy" }} />
        <Stack.Screen name="PaymentCreate" component={PaymentFormScreen} options={{ title: "New payment" }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ title: "Chat" }} />
        <Stack.Screen name="TemplateCreate" component={TemplateFormScreen} options={{ title: "Approved message" }} />
      </Stack.Navigator>
    );
  };
}

const TodayTab = tabStack("TodayHome", TodayScreen, "Today");
const ClientsTab = tabStack("ClientList", ClientListScreen, "Clients");
const PoliciesTab = tabStack("PolicyList", PolicyListScreen, "Policies");
const PaymentsTab = tabStack("PaymentList", PaymentListScreen, "Payments");
const MessagesTab = tabStack("MessageList", MessageListScreen, "Messages");

export default function AppNavigator() {
  const navigation = useNavigationContainerRef<Tabs>();
  const onReady = useNotifications(navigation);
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
      <NavigationContainer ref={navigation} theme={theme} onReady={onReady}>
        <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
          <Tab.Screen name="Today" component={TodayTab} />
          <Tab.Screen name="Clients" component={ClientsTab} />
          <Tab.Screen name="Policies" component={PoliciesTab} />
          <Tab.Screen name="Payments" component={PaymentsTab} />
          <Tab.Screen name="Messages" component={MessagesTab} />
        </Tab.Navigator>
      </NavigationContainer>
    </NoticeProvider>
  );
}
