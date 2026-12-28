import type { Ref } from "react";

type SearchFieldProps = {
  /** Also the placeholder. */
  label: string;
  value: string;
  onChange: (text: string) => void;
  ref?: Ref<HTMLInputElement>;
};

/** A search box with a button that empties it. */
export function SearchField({ label, value, onChange, ref }: SearchFieldProps) {
  return (
    <div className="search-wrapper">
      <input
        ref={ref}
        type="search"
        placeholder={`${label}...`}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="search-input"
      />
      {value && (
        <button className="search-clear" aria-label="Clear search" onClick={() => onChange("")}>
          &times;
        </button>
      )}
    </div>
  );
}
