import type { ComponentProps, ComponentType } from "react";
import { useTheme } from "react-native-paper";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { DarkTheme, NavigationContainer } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import DashboardScreen from "@/features/dashboard/dashboard-screen";
import ClientListScreen from "@/features/clients/client-list-screen";
import ClientDetailScreen from "@/features/clients/client-detail-screen";
import ClientFormScreen from "@/features/clients/client-form-screen";
import PolicyListScreen from "@/features/policies/policy-list-screen";
import PolicyDetailScreen from "@/features/policies/policy-detail-screen";
import PolicyFormScreen from "@/features/policies/policy-form-screen";
import PaymentListScreen from "@/features/payments/payment-list-screen";
import PaymentFormScreen from "@/features/payments/payment-form-screen";
import type { Screens, Tabs } from "./routes";

type TabName = keyof Tabs;

const Tab = createBottomTabNavigator<Tabs>();
const Stack = createNativeStackNavigator<Screens>();

const ICONS: Record<TabName, ComponentProps<typeof MaterialCommunityIcons>["name"]> = {
  Dashboard: "view-dashboard",
  Clients: "account-group",
  Policies: "file-document",
  Payments: "currency-inr",
};

/**
 * A tab starts with its own screen. Records and forms can be opened in every tab, on top of the
 * screen the agent was on, so that going back returns there.
 */
function tabStack(name: keyof Screens, component: ComponentType, title: string) {
  return function TabStack() {
    const { colors } = useTheme();
    return (
      <Stack.Navigator
        screenOptions={{
          contentStyle: { backgroundColor: colors.background },
          headerStyle: { backgroundColor: colors.surface },
          headerTitleStyle: { color: colors.onSurface },
          headerTintColor: colors.primary,
        }}
      >
        <Stack.Screen name={name} component={component} options={{ title }} />
        <Stack.Screen name="ClientDetail" component={ClientDetailScreen} options={{ title: "Client" }} />
        <Stack.Screen name="ClientCreate" component={ClientFormScreen} options={{ title: "New Client" }} />
        <Stack.Screen name="ClientEdit" component={ClientFormScreen} options={{ title: "Edit Client" }} />
        <Stack.Screen name="PolicyDetail" component={PolicyDetailScreen} options={{ title: "Policy" }} />
        <Stack.Screen name="PolicyCreate" component={PolicyFormScreen} options={{ title: "New Policy" }} />
        <Stack.Screen name="PolicyEdit" component={PolicyFormScreen} options={{ title: "Edit Policy" }} />
        <Stack.Screen name="PaymentCreate" component={PaymentFormScreen} options={{ title: "New Payment" }} />
      </Stack.Navigator>
    );
  };
}

const DashboardTab = tabStack("DashboardHome", DashboardScreen, "Dashboard");
const ClientsTab = tabStack("ClientList", ClientListScreen, "Clients");
const PoliciesTab = tabStack("PolicyList", PolicyListScreen, "Policies");
const PaymentsTab = tabStack("PaymentList", PaymentListScreen, "Payments");

export default function AppNavigator() {
  const { colors } = useTheme();
  return (
    <NavigationContainer theme={DarkTheme}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name={ICONS[route.name]} size={size} color={color} />,
          headerShown: false,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.outlineVariant },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.outline,
          // In a browser the usual 28 leaves too little height for the label, which is then cut off.
          tabBarIconStyle: { height: 24 },
        })}
      >
        <Tab.Screen name="Dashboard" component={DashboardTab} />
        <Tab.Screen name="Clients" component={ClientsTab} />
        <Tab.Screen name="Policies" component={PoliciesTab} />
        <Tab.Screen name="Payments" component={PaymentsTab} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
