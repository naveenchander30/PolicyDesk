export type InsuranceType = {
  id: string;
  name: string;
  /** Decides how long a premium can usually be paid late. Empty until the agent has said it. */
  category?: string | null;
  created_at: string;
};

export type InsuranceTypeInput = {
  name: string;
  category: string | null;
};
