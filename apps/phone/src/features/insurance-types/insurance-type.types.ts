export interface InsuranceType {
  id: string;
  name: string;
  /** What kind of insurance it is, for the usual time to pay late. */
  category: string | null;
  created_at: string;
}
