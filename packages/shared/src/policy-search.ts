/** An agent can use the same search on the whole book or on just the active policies. */
export function matchesPolicy(policy: {
  clients: { name: string; customer_id?: string | null };
  insurers?: { name: string } | null;
  insurance_types: { name: string };
  policy_number?: string | null;
  vehicle_number?: string | null;
}, query: string) {
  const key = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\s.()+/-]/g, "");
  const needle = key(query);
  return !needle || policy.clients.name.toLowerCase().includes(query.trim().toLowerCase()) || [policy.clients.customer_id, policy.insurers?.name,
    policy.insurance_types.name, policy.policy_number, policy.vehicle_number].some((value) => value && key(value).includes(needle));
}
