"use client";

import { type ReactNode, useId, useState } from "react";

export interface FieldIds {
  "aria-describedby": string | undefined;
  "aria-invalid": boolean | undefined;
}

export interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** Gets the names that tie the input to its hint and its error. */
  children: (ids: FieldIds) => ReactNode;
}

/** One question of a form: its label, the input, a hint, and what is wrong with the answer. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");

  return (
    <div className="field">
      <label>
        <span>{label}</span>
        {children({ "aria-describedby": described || undefined, "aria-invalid": error ? true : undefined })}
      </label>
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
    </div>
  );
}

export interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "new-password" | "current-password";
  disabled: boolean;
  hint?: string;
  error?: string | null;
}

/** A password that can be shown, because typing it blind twice helps nobody. */
export function PasswordField({ label, value, onChange, autoComplete, disabled, hint, error }: PasswordFieldProps) {
  const [isShown, setIsShown] = useState(false);

  return (
    <div className="password-field">
      <Field label={label} hint={hint} error={error}>
        {(ids) => (
          <input
            {...ids}
            name={autoComplete}
            type={isShown ? "text" : "password"}
            autoComplete={autoComplete}
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
          />
        )}
      </Field>
      <button type="button" className="quiet-button" aria-label={`${isShown ? "Hide" : "Show"} ${label.toLowerCase()}`} onClick={() => setIsShown(!isShown)}>
        {isShown ? "Hide" : "Show"}
      </button>
    </div>
  );
}
