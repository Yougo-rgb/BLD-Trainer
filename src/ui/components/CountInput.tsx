import { useState } from "react";

/** Keeps a free-text draft so the field can be cleared while typing; only positive integers are committed. */
export function CountInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        value={draft ?? value}
        onChange={(event) => {
          setDraft(event.target.value);
          const parsed = Number(event.target.value);
          if (Number.isInteger(parsed) && parsed >= 1) onCommit(parsed);
        }}
        onBlur={() => setDraft(undefined)}
      />
    </label>
  );
}
