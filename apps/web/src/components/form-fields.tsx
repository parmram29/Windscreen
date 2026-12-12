import type { ReactNode } from 'react';

export const inputClass =
  'min-h-12 w-full bg-transparent py-1.5 text-xl font-medium outline-none placeholder:font-normal placeholder:text-edge focus-visible:shadow-none';

/** A text field with its label above and a line below that darkens on focus. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block border-b border-edge focus-within:border-ink focus-within:shadow-[0_1px_0_0_var(--color-ink)]">
      <span className="block text-sm font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Tick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 font-medium">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="size-6 accent-ink"
      />
      {label}
    </label>
  );
}
