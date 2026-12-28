import { View } from "react-native";
import { HelperText, TextInput } from "react-native-paper";
import { AMOUNT_HELP, formatRupees, parseRupees } from "@policydesk/shared/money";

type Props = {
  label: string;
  value: string;
  onChange: (text: string) => void;
};

/** A text field for rupees that shows how the amount was understood while it is typed. */
export function AmountField({ label, value, onChange }: Props) {
  const amount = parseRupees(value);

  return (
    <View>
      <TextInput
        accessibilityLabel={label}
        label={label}
        value={value}
        onChangeText={onChange}
        mode="outlined"
        keyboardType="decimal-pad"
      />
      <HelperText type="info" visible={value.trim() !== ""}>
        {amount === null ? AMOUNT_HELP : formatRupees(amount)}
      </HelperText>
    </View>
  );
}
