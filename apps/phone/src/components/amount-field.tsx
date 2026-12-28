import { AMOUNT_HELP, formatRupees, parseRupees } from "@policydesk/shared/money";
import { TextField } from "./text-field";

type Props = {
  label: string;
  value: string;
  onChange: (text: string) => void;
};

/** A text field for rupees that shows how the amount was understood while it is typed. */
export function AmountField({ label, value, onChange }: Props) {
  const amount = parseRupees(value);
  const hint = amount === null ? AMOUNT_HELP : formatRupees(amount);

  return (
    <TextField
      label={label}
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      hint={value.trim() === "" ? undefined : hint}
    />
  );
}
