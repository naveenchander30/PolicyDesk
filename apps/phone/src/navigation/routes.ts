import { useNavigation, useRoute } from "@react-navigation/native";
import type { NavigationProp, NavigatorScreenParams, RouteProp } from "@react-navigation/native";
import type { PaymentView } from "@/features/payments/payment.queries";
import type { Policy } from "@/features/policies/policy.types";

export type Screens = {
  TodayHome: undefined;
  ClientList: undefined;
  ClientDetail: { id: string };
  ClientCreate: undefined;
  ClientEdit: { id: string };
  PolicyList: { status?: Policy["status"] | "ending" } | undefined;
  PolicyDetail: { id: string };
  PolicyCreate: { clientId: string } | { renews: string } | undefined;
  PolicyEdit: { id: string };
  PaymentList: { view?: PaymentView } | undefined;
  PaymentCreate: { policyId: string } | undefined;
  MessageList: undefined;
  Chat: { id: string };
  TemplateCreate: { conversationId: string; clientId: string };
};

export type Tabs = Record<"Today" | "Clients" | "Policies" | "Payments" | "Messages", NavigatorScreenParams<Screens> | undefined>;

export function useAppNavigation<Name extends keyof Screens>() {
  return useNavigation<NavigationProp<Screens & Tabs, Name>>();
}

export function useAppRoute<Name extends keyof Screens>() {
  return useRoute<RouteProp<Screens, Name>>();
}
