import { useState } from "react";
import { Platform, StyleSheet, useColorScheme, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { Button } from "./button";
import { FieldButton } from "./field-button";
import { TextField } from "./text-field";

type Props = {
  label: string;
  /** "YYYY-MM-DD", or empty. In a browser it can also be a date that is still being typed: see `isDay`. */
  value: string;
  onChange: (day: string) => void;
  optional?: boolean;
};

// The pickers work with a moment on the phone's own clock. Reading back the year, month and day from
// that same clock gives the day that was picked, wherever the phone is. Noon keeps clear of midnight.
function toMoment(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date, 12);
}

function toDay(moment: Date): string {
  return [moment.getFullYear(), moment.getMonth() + 1, moment.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

/** Whether this is a complete date that exists, such as "2026-02-28" but not "2026-02-30". */
export function isDay(text: string): boolean {
  return toDay(toMoment(text)) === text;
}

export function DateField({ label, value, onChange, optional = false }: Props) {
  const [wheelOpen, setWheelOpen] = useState(false);
  const scheme = useColorScheme();

  if (Platform.OS === "web") {
    return (
      <TextField
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        maxLength={10}
        hint={value && (isDay(value) ? formatDate(value) : "Write the date as YYYY-MM-DD, like 2026-12-31.")}
      />
    );
  }

  function open() {
    const day = value || dayInIndia();

    if (Platform.OS === "android") {
      // As a component, the dialog would come back each time the screen changes after OK or Cancel.
      DateTimePickerAndroid.open({
        value: toMoment(day),
        onValueChange: (_event, moment) => onChange(toDay(moment)),
      });
    } else {
      // The wheel starts on a day without reporting it, so the field has to show that day too.
      onChange(day);
      setWheelOpen(true);
    }
  }

  function clear() {
    onChange("");
    setWheelOpen(false);
  }

  return (
    <View>
      <FieldButton label={label} value={value && formatDate(value)} icon="calendar" onPress={open} />
      {wheelOpen ? (
        <DateTimePicker
          value={toMoment(value)}
          mode="date"
          display="spinner"
          themeVariant={scheme === "dark" ? "dark" : "light"}
          onValueChange={(_event, moment) => onChange(toDay(moment))}
        />
      ) : null}
      {(optional && value) || wheelOpen ? (
        <View style={styles.actions}>
          {optional && value ? <Button title="Clear" onPress={clear} isQuiet /> : null}
          {wheelOpen ? <Button title="Done" onPress={() => setWheelOpen(false)} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 8 },
});
