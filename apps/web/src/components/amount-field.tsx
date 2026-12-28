"use client";

import { useId } from "react";
import { AMOUNT_HELP, formatRupees, parseRupees } from "@policydesk/shared/money";

export interface AmountFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

/** A text field for rupees. The line under it shows how the typed text will be read, so 15,000 never turns into 15. */
export function AmountField({ label, name, value, onChange, disabled }: AmountFieldProps) {
  const hintId = useId();
  const amount = parseRupees(value);

  return (
    <div className="amount-field">
      <label>
        <span>{label}</span>
        <input
          name={name}
          onChange={(e) => onChange(e.target.value)}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          disabled={disabled}
          aria-describedby={hintId}
        />
      </label>
      <p id={hintId} className="field-hint" role="status">
        {value.trim() && (amount === null ? AMOUNT_HELP : formatRupees(amount))}
      </p>
    </div>
  );
}
