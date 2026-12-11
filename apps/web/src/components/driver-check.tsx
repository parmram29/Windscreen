'use client';

import {
  assessDriverApplication,
  TIER_PROFILES,
  type DriverApplication,
  type Eligibility,
} from '@windscreen/domain';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useToday } from '@/lib/use-today';

const input = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-semibold">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function text(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

export function DriverCheck() {
  const today = useToday();
  const [result, setResult] = useState<Eligibility | null>(null);
  const [rented, setRented] = useState(false);
  const [formError, setFormError] = useState('');

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const year = Number(text(data, 'year'));
    const regYear = Number(text(data, 'regYear'));
    const seats = Number(text(data, 'seats'));
    const expiresOn = text(data, 'expiresOn');
    if (![year, regYear, seats].every(Number.isInteger) || expiresOn === '') {
      setFormError('Fill in every number and the insurance end date.');
      setResult(null);
      return;
    }
    setFormError('');
    const application: DriverApplication = {
      plateNumber: text(data, 'plate'),
      vehicle: {
        make: text(data, 'make'),
        model: text(data, 'model'),
        year,
        passengerSeats: seats,
        vehicleClass: text(data, 'class') === 'luxury' ? 'luxury' : 'standard',
      },
      registration: {
        plateNumber: text(data, 'regPlate'),
        make: text(data, 'regMake'),
        model: text(data, 'regModel'),
        year: regYear,
      },
      insurance: { coversHire: data.get('coversHire') === 'on', expiresOn },
      ownership: rented ? 'rented' : 'owned',
      ownerPermissionProvided: data.get('permission') === 'on',
    };
    setResult(assessDriverApplication(application, today));
  };

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="space-y-6 rounded-2xl border border-line bg-surface p-4">
        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-bold">Your vehicle</legend>
          <Field label="Plate number">
            <input name="plate" required className={input} autoCapitalize="characters" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Make">
              <input name="make" required className={input} />
            </Field>
            <Field label="Model">
              <input name="model" required className={input} />
            </Field>
            <Field label="Year">
              <input name="year" required inputMode="numeric" className={input} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Passenger seats (not counting you)">
              <input name="seats" required inputMode="numeric" className={input} />
            </Field>
            <Field label="Class">
              <select name="class" className={input} defaultValue="standard">
                <option value="standard">Standard</option>
                <option value="luxury">Luxury</option>
              </select>
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-bold">As printed on the registration</legend>
          <Field label="Plate number">
            <input name="regPlate" required className={input} autoCapitalize="characters" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Make">
              <input name="regMake" required className={input} />
            </Field>
            <Field label="Model">
              <input name="regModel" required className={input} />
            </Field>
            <Field label="Year">
              <input name="regYear" required inputMode="numeric" className={input} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-bold">Insurance and ownership</legend>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="coversHire" className="h-5 w-5 accent-[var(--brand)]" />
            My insurance covers carrying paying passengers (hire)
          </label>
          <Field label="Insurance ends on">
            <input type="date" name="expiresOn" required className={input} />
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={rented}
              onChange={(event) => {
                setRented(event.target.checked);
              }}
              className="h-5 w-5 accent-[var(--brand)]"
            />
            I rent this vehicle
          </label>
          {rented ? (
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="permission" className="h-5 w-5 accent-[var(--brand)]" />I
              have the owner’s written permission to use it as a taxi
            </label>
          ) : null}
        </fieldset>

        {formError !== '' ? (
          <p
            role="alert"
            className="rounded-xl bg-[var(--bad-bg)] px-4 py-3 text-sm text-[var(--bad-fg)]"
          >
            {formError}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={today === ''}
          className="min-h-12 w-full rounded-xl bg-brand px-6 font-semibold text-on-brand disabled:opacity-50"
        >
          Check my vehicle
        </button>
        <p className="text-sm text-muted">
          This check runs in your browser. Nothing is sent or saved, and it does not register you.
        </p>
      </form>

      <div aria-live="polite">
        {result === null ? null : result.eligible && result.tier !== null ? (
          <p className="rounded-2xl bg-[var(--ok-bg)] p-4 text-[var(--ok-fg)]">
            <strong>Your vehicle meets the sign-up rules.</strong> It would join the{' '}
            <strong>{TIER_PROFILES[result.tier].label}</strong> tier. Documents are still checked by
            a person before approval, and sign-up is not open yet.
          </p>
        ) : (
          <div className="rounded-2xl bg-[var(--bad-bg)] p-4 text-[var(--bad-fg)]">
            <p className="font-bold">Fix these before you apply:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {result.problems.map((problem) => (
                <li key={problem.code}>{problem.message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
