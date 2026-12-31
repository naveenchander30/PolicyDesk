import { Text } from "./text";

/** "Phone: 98765 43210", with the label in the quiet weight. */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Text selectable>
      <Text variant="quiet" color="dim">{label}: </Text>
      {value}
    </Text>
  );
}
