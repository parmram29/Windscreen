'use client';

import { TIER_PROFILES } from '@windscreen/domain';
import { useState, type ChangeEvent, type ReactNode } from 'react';
import { checkDriverForm, EMPTY_FORM, type DriverForm, type RuleState } from '@/lib/driver-check';
import { useToday } from '@/lib/use-today';

const input =
  'min-h-12 w-full bg-transparent py-1.5 text-xl font-medium outline-none placeholder:font-normal placeholder:text-edge focus-visible:shadow-none';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block border-b border-edge focus-within:border-ink focus-within:shadow-[0_1px_0_0_var(--color-ink)]">
      <span className="block text-sm font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

function Tick({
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

const STATE: Record<RuleState, { word: string; glyph: string }> = {
  waiting: { word: 'Not checked yet', glyph: '○' },
  pass: { word: 'Passes', glyph: '✓' },
  fail: { word: 'Needs fixing', glyph: '✕' },
};

export function DriverCheck() {
  const today = useToday();
  const [form, setForm] = useState<DriverForm>(EMPTY_FORM);
  const set = <K extends keyof DriverForm>(key: K, value: DriverForm[K]): void => {
    setForm((f) => ({ ...f, [key]: value }));
  };
  const text = (key: keyof DriverForm, extra: Record<string, string> = {}) => ({
    value: form[key] as string,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      set(key, event.target.value as never);
    },
    className: input,
    ...extra,
  });

  const { rules, tier } = checkDriverForm(form, today === '' ? '1970-01-01' : today);
  const passed = rules.filter((r) => r.state === 'pass').length;

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_26rem] lg:items-start">
      <form
        className="grid gap-10"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <fieldset className="grid gap-5">
          <legend className="display mb-4 text-xl">Your vehicle</legend>
          <Field label="Plate number">
            <input
              {...text('plate', { autoCapitalize: 'characters', autoComplete: 'off' })}
              placeholder="H 1234"
            />
          </Field>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <Field label="Make">
              <input {...text('make')} placeholder="Toyota" />
            </Field>
            <Field label="Model">
              <input {...text('model')} placeholder="Noah" />
            </Field>
            <Field label="Year">
              <input {...text('year', { inputMode: 'numeric' })} placeholder="2018" />
            </Field>
            <Field label="Passenger seats">
              <input {...text('seats', { inputMode: 'numeric' })} placeholder="Without you" />
            </Field>
          </div>
          <Tick
            label="Luxury class"
            checked={form.vehicleClass === 'luxury'}
            onChange={(v) => {
              set('vehicleClass', v ? 'luxury' : 'standard');
            }}
          />
        </fieldset>

        <fieldset className="grid gap-5">
          <legend className="display mb-4 text-xl">As printed on the registration</legend>
          <Field label="Plate number">
            <input {...text('regPlate', { autoCapitalize: 'characters', autoComplete: 'off' })} />
          </Field>
          <div className="grid grid-cols-3 gap-x-6">
            <Field label="Make">
              <input {...text('regMake')} />
            </Field>
            <Field label="Model">
              <input {...text('regModel')} />
            </Field>
            <Field label="Year">
              <input {...text('regYear', { inputMode: 'numeric' })} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="grid gap-4">
          <legend className="display mb-4 text-xl">Insurance and ownership</legend>
          <Tick
            label="Covers carrying paying passengers"
            checked={form.coversHire}
            onChange={(v) => {
              set('coversHire', v);
            }}
          />
          <Field label="Insurance ends on">
            <input
              type="date"
              value={form.expiresOn}
              onChange={(e) => {
                set('expiresOn', e.target.value);
              }}
              className={input}
            />
          </Field>
          <Tick
            label="I rent this vehicle"
            checked={form.rented}
            onChange={(v) => {
              set('rented', v);
            }}
          />
          {form.rented ? (
            <Tick
              label="I have the owner’s written permission"
              checked={form.permission}
              onChange={(v) => {
                set('permission', v);
              }}
            />
          ) : null}
        </fieldset>
        <p className="max-w-[56ch] text-muted">
          This runs in your browser. Nothing is sent or saved, and it does not register you.
        </p>
      </form>

      <aside aria-labelledby="checklist" className="lg:sticky lg:top-6">
        <h3 id="checklist" className="display text-xl">
          What the sign-up checks
        </h3>
        <div
          role="progressbar"
          aria-label="Rules passed"
          aria-valuemin={0}
          aria-valuemax={rules.length}
          aria-valuenow={passed}
          className="mt-3 flex gap-1"
        >
          {rules.map((rule) => (
            <span
              key={rule.code}
              className={`h-1.5 flex-1 rounded-[1px] transition-colors duration-300 ${rule.state === 'pass' ? 'bg-ink' : rule.state === 'fail' ? 'bg-alert' : 'bg-line'}`}
            />
          ))}
        </div>
        <ul aria-live="polite" className="mt-2">
          {rules.map((rule) => (
            <li key={rule.code} className="flex gap-4 border-b border-line py-3">
              <span
                aria-hidden
                className={`w-6 shrink-0 text-xl font-bold ${rule.state === 'fail' ? 'text-alert' : ''}`}
              >
                {STATE[rule.state].glyph}
              </span>
              <span>
                <span className="block font-semibold">{rule.title}</span>
                <span
                  className={`block text-sm ${rule.state === 'fail' ? 'font-semibold text-alert' : 'text-muted'}`}
                >
                  {rule.state === 'fail' ? rule.message : STATE[rule.state].word}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <div
          className={`mt-6 px-5 py-6 ${tier === null ? 'rounded-[4px] border border-dashed border-edge text-muted' : 'animate-settle rounded-[4px] bg-ink text-salt'}`}
        >
          {tier === null ? (
            <p className="font-semibold">Pass every rule to see your tier.</p>
          ) : (
            <>
              <p>Your vehicle would join</p>
              <p className="display text-5xl">{TIER_PROFILES[tier].label}</p>
              <p className="mt-2 text-sm">
                A person still checks your documents, and sign-up is not open yet.
              </p>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
