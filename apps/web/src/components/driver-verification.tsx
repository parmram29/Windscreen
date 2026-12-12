'use client';

import {
  DOCUMENT_ORDER,
  DOCUMENT_RULES,
  expiries,
  newCase,
  PROPOSED_VERIFICATION_POLICY,
  requiredDocuments,
  runAutomatedChecks,
  submitCase,
  TIER_PROFILES,
  type DocumentKind,
  type Evidence,
  type Finding,
  type VerificationCase,
} from '@windscreen/domain';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/button';
import { Field, inputClass, Tick } from '@/components/form-fields';
import { useToday } from '@/lib/use-today';
import { useVerifyDraft } from '@/lib/use-verify-draft';
import {
  EMPTY_DOC,
  toCaseInput,
  type DocForm,
  type Photos,
  type VerifyForm,
} from '@/lib/verification-form';

const HINTS: Record<DocumentKind, string> = {
  registration:
    'The registration certificate. Lay it flat in daylight and keep the whole page in view.',
  insurance:
    'The insurance certificate, not the receipt. It must say it covers carrying paying passengers.',
  inspection: 'The current police inspection certificate for the vehicle.',
  licence_decal:
    'The licence decal on the lower left of the windscreen, photographed from outside so the date can be read.',
  driver_licence: 'Your driving licence, front and back. Put both sides in one photo or one PDF.',
  vehicle_photo:
    'The whole vehicle from the front corner, with the number plate sharp enough to read.',
  owner_permission: 'The owner’s signed letter saying you may use the vehicle as a taxi.',
};

const NAME_LABEL: Partial<Record<DocumentKind, string>> = {
  registration: 'Registered owner',
  insurance: 'Name insured',
  driver_licence: 'Name on the licence',
  owner_permission: 'Owner’s name',
};

const ACCEPT = PROPOSED_VERIFICATION_POLICY.allowedMimeTypes.join(',');

function size(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${String(Math.max(1, Math.round(bytes / 1024)))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DriverVerification() {
  const today = useToday();
  const { form, update, clear } = useVerifyDraft();
  const [photos, setPhotos] = useState<Photos>({});
  const [outcome, setOutcome] = useState<VerificationCase | null>(null);
  const [attempts, setAttempts] = useState(0);
  const outcomeRef = useRef<HTMLDivElement>(null);

  const input = useMemo(() => toCaseInput(form, photos), [form, photos]);
  const report = useMemo(
    () => (today === '' ? null : runAutomatedChecks(input, today)),
    [input, today],
  );
  const dates = useMemo(
    () => (today === '' ? [] : expiries(newCase(input), today)),
    [input, today],
  );
  const kinds = requiredDocuments(form.rented ? 'rented' : 'owned');
  const findings = (kind: DocumentKind | null): Finding[] =>
    (report?.findings ?? []).filter((f) => f.kind === kind);

  const set = <K extends keyof VerifyForm>(key: K, value: VerifyForm[K]): void => {
    update({ ...form, [key]: value });
  };
  const setDoc = (kind: DocumentKind, patch: Partial<DocForm>): void => {
    update({
      ...form,
      docs: { ...form.docs, [kind]: { ...(form.docs[kind] ?? EMPTY_DOC), ...patch } },
    });
  };
  const setPhoto = (kind: DocumentKind, evidence: Evidence | null): void => {
    setPhotos((p) => {
      const rest = Object.fromEntries(Object.entries(p).filter(([k]) => k !== kind));
      return evidence === null ? rest : { ...rest, [kind]: evidence };
    });
  };

  useEffect(() => {
    if (attempts > 0) outcomeRef.current?.focus();
  }, [attempts]);

  const submit = (): void => {
    if (today === '') return;
    const result = submitCase(newCase(input), today);
    if (result.ok) setOutcome(result.value);
    setAttempts((n) => n + 1);
  };

  const ready = (kind: DocumentKind): boolean =>
    photos[kind] !== undefined && !findings(kind).some((f) => f.severity === 'blocker');
  const readyCount = kinds.filter(ready).length;
  const generalBlockers = findings(null).filter((f) => f.severity === 'blocker');

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_26rem] lg:items-start">
      <form
        className="grid gap-12"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <fieldset className="grid gap-5">
          <legend className="display mb-4 text-xl">You and your vehicle</legend>
          <Field label="Your full name">
            <input
              className={inputClass}
              autoComplete="name"
              value={form.driverName}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                set('driverName', e.target.value);
              }}
            />
          </Field>
          <Field label="Number plate on your vehicle">
            <input
              className={inputClass}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="H 1234"
              value={form.plateNumber}
              onChange={(e) => {
                set('plateNumber', e.target.value);
              }}
            />
          </Field>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <Field label="Make">
              <input
                className={inputClass}
                placeholder="Toyota"
                value={form.make}
                onChange={(e) => {
                  set('make', e.target.value);
                }}
              />
            </Field>
            <Field label="Model">
              <input
                className={inputClass}
                placeholder="Noah"
                value={form.model}
                onChange={(e) => {
                  set('model', e.target.value);
                }}
              />
            </Field>
            <Field label="Year">
              <input
                className={inputClass}
                inputMode="numeric"
                placeholder="2018"
                value={form.year}
                onChange={(e) => {
                  set('year', e.target.value);
                }}
              />
            </Field>
            <Field label="Passenger seats">
              <input
                className={inputClass}
                inputMode="numeric"
                placeholder="Without you"
                value={form.seats}
                onChange={(e) => {
                  set('seats', e.target.value);
                }}
              />
            </Field>
          </div>
          <Tick
            label="Luxury class"
            checked={form.luxury}
            onChange={(v) => {
              set('luxury', v);
            }}
          />
          <Tick
            label="I rent this vehicle from its owner"
            checked={form.rented}
            onChange={(v) => {
              set('rented', v);
            }}
          />
        </fieldset>

        {DOCUMENT_ORDER.filter((k) => kinds.includes(k)).map((kind) => (
          <DocumentSection
            key={kind}
            kind={kind}
            doc={form.docs[kind] ?? EMPTY_DOC}
            photo={photos[kind] ?? null}
            findings={findings(kind)}
            showProblems={photos[kind] !== undefined || attempts > 0}
            onDoc={(patch) => {
              setDoc(kind, patch);
            }}
            onPhoto={(evidence) => {
              setPhoto(kind, evidence);
            }}
          />
        ))}
      </form>

      <aside aria-labelledby="progress" className="grid gap-6 lg:sticky lg:top-6">
        <div ref={outcomeRef} tabIndex={-1} className="grid gap-6 outline-none">
          {outcome === null ? null : <Outcome result={outcome} dates={dates} />}
        </div>

        <section>
          <h3 id="progress" className="display text-xl">
            {String(readyCount)} of {String(kinds.length)} documents ready
          </h3>
          <div
            role="progressbar"
            aria-label="Documents ready"
            aria-valuemin={0}
            aria-valuemax={kinds.length}
            aria-valuenow={readyCount}
            className="mt-3 flex gap-1"
          >
            {kinds.map((kind) => (
              <span
                key={kind}
                className={`h-1.5 flex-1 rounded-[1px] ${ready(kind) ? 'bg-ink' : 'bg-line'}`}
              />
            ))}
          </div>
          <ul className="mt-2">
            {kinds.map((kind) => (
              <li key={kind} className="flex gap-4 border-b border-line py-3">
                <span aria-hidden className="w-6 shrink-0 text-xl font-bold">
                  {ready(kind) ? '✓' : '○'}
                </span>
                <a
                  href={`#doc-${kind}`}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {DOCUMENT_RULES[kind].label}
                </a>
              </li>
            ))}
          </ul>
          {generalBlockers.length > 0 && attempts > 0 ? (
            <ul className="mt-3 text-alert">
              {generalBlockers.map((f) => (
                <li key={f.message} className="font-semibold">
                  {f.message}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <div className="grid gap-3">
          <Button type="button" onClick={submit} disabled={today === ''}>
            Check my documents
          </Button>
          <p className="text-muted">
            This checks everything a computer can: dates, plates, names and cover. Sign-up is not
            open yet, so nothing is sent. Your typed details stay on this device and the photos are
            not saved at all.
          </p>
          <button
            type="button"
            onClick={() => {
              clear();
              setPhotos({});
              setOutcome(null);
              setAttempts(0);
            }}
            className="justify-self-start text-left font-semibold underline underline-offset-4"
          >
            Clear everything from this device
          </button>
        </div>

        {dates.length > 0 && outcome === null ? <Expiries dates={dates} /> : null}
      </aside>
    </div>
  );
}

function DocumentSection({
  kind,
  doc,
  photo,
  findings,
  showProblems,
  onDoc,
  onPhoto,
}: {
  kind: DocumentKind;
  doc: DocForm;
  photo: Evidence | null;
  findings: readonly Finding[];
  showProblems: boolean;
  onDoc: (patch: Partial<DocForm>) => void;
  onPhoto: (evidence: Evidence | null) => void;
}) {
  const rule = DOCUMENT_RULES[kind];
  const reads = (d: (typeof rule.details)[number]): boolean => rule.details.includes(d);
  const shown = showProblems
    ? findings.filter((f) => f.code !== 'MISSING_DOCUMENT' || photo === null)
    : [];

  return (
    <fieldset id={`doc-${kind}`} className="grid scroll-mt-4 gap-5">
      <legend className="display mb-1 text-xl">{rule.label}</legend>
      <p className="max-w-[56ch] text-muted">{HINTS[kind]}</p>

      {photo === null ? (
        <input
          type="file"
          accept={ACCEPT}
          aria-label={`Photo or PDF of your ${rule.label.toLowerCase()}`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file !== undefined) {
              onPhoto({ fileName: file.name, mimeType: file.type, sizeBytes: file.size });
            }
          }}
          className="max-w-full text-base file:mr-4 file:min-h-12 file:cursor-pointer file:rounded-[4px] file:border-0 file:bg-ink file:px-5 file:font-semibold file:text-salt hover:file:bg-ink/90"
        />
      ) : (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold break-all">{photo.fileName}</span>
          <span className="text-muted">{size(photo.sizeBytes)}</span>
          <button
            type="button"
            onClick={() => {
              onPhoto(null);
            }}
            className="font-semibold underline underline-offset-4"
          >
            Choose a different file
          </button>
        </p>
      )}

      <div className="grid grid-cols-2 gap-x-6 gap-y-5">
        {reads('holderName') ? (
          <div className="col-span-2">
            <Field label={NAME_LABEL[kind] ?? 'Name'}>
              <input
                className={inputClass}
                autoComplete="off"
                value={doc.holderName}
                onChange={(e) => {
                  onDoc({ holderName: e.target.value });
                }}
              />
            </Field>
          </div>
        ) : null}
        {reads('plateNumber') ? (
          <div className="col-span-2">
            <Field label="Plate number on it">
              <input
                className={inputClass}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="H 1234"
                value={doc.plateNumber}
                onChange={(e) => {
                  onDoc({ plateNumber: e.target.value });
                }}
              />
            </Field>
          </div>
        ) : null}
        {reads('vehicle') ? (
          <>
            <Field label="Make">
              <input
                className={inputClass}
                value={doc.make}
                onChange={(e) => {
                  onDoc({ make: e.target.value });
                }}
              />
            </Field>
            <Field label="Model">
              <input
                className={inputClass}
                value={doc.model}
                onChange={(e) => {
                  onDoc({ model: e.target.value });
                }}
              />
            </Field>
            <Field label="Year">
              <input
                className={inputClass}
                inputMode="numeric"
                value={doc.year}
                onChange={(e) => {
                  onDoc({ year: e.target.value });
                }}
              />
            </Field>
          </>
        ) : null}
        {reads('issuedOn') ? (
          <Field label="Issued on">
            <input
              type="date"
              className={inputClass}
              value={doc.issuedOn}
              onChange={(e) => {
                onDoc({ issuedOn: e.target.value });
              }}
            />
          </Field>
        ) : null}
        {reads('expiresOn') ? (
          <Field label="Runs out on">
            <input
              type="date"
              className={inputClass}
              value={doc.expiresOn}
              onChange={(e) => {
                onDoc({ expiresOn: e.target.value });
              }}
            />
          </Field>
        ) : null}
      </div>

      {reads('coversHire') ? (
        <div
          role="radiogroup"
          aria-label="Does the policy cover carrying passengers?"
          className="grid"
        >
          {(
            [
              [true, 'It covers carrying paying passengers (hire)'],
              [false, 'Private use only'],
            ] as const
          ).map(([value, label]) => (
            <label
              key={label}
              className="flex min-h-12 cursor-pointer items-center gap-3 font-medium"
            >
              <input
                type="radio"
                name="covers-hire"
                checked={doc.coversHire === value}
                onChange={() => {
                  onDoc({ coversHire: value });
                }}
                className="size-6 accent-ink"
              />
              {label}
            </label>
          ))}
        </div>
      ) : null}

      {shown.length > 0 ? (
        <ul aria-live="polite" className="grid gap-1">
          {shown.map((f) => (
            <li
              key={`${f.code}-${f.message}`}
              className={f.severity === 'blocker' ? 'font-semibold text-alert' : 'text-muted'}
            >
              {f.severity === 'blocker' ? '' : 'A person will look at this: '}
              {f.message}
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}

function Outcome({
  result,
  dates,
}: {
  result: VerificationCase;
  dates: ReturnType<typeof expiries>;
}) {
  if (result.status === 'needs_changes') {
    const blockers = result.findings.filter((f) => f.severity === 'blocker');
    return (
      <section aria-labelledby="outcome" className="rounded-[4px] border border-alert px-5 py-5">
        <h3 id="outcome" className="display text-2xl text-alert">
          {String(blockers.length)} to fix before a person can look
        </h3>
        <ul className="mt-3 grid gap-2">
          {blockers.map((f) => (
            <li key={`${f.code}-${f.kind ?? ''}-${f.message}`}>
              {f.kind === null ? null : (
                <a href={`#doc-${f.kind}`} className="font-semibold underline underline-offset-4">
                  {DOCUMENT_RULES[f.kind].label}
                </a>
              )}
              {f.kind === null ? '' : ': '}
              {f.message}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted">Fix these, then check again.</p>
      </section>
    );
  }
  const review = result.findings.filter((f) => f.severity === 'review');
  return (
    <>
      <section
        aria-labelledby="outcome"
        className="animate-settle rounded-[4px] bg-ink px-5 py-6 text-salt"
      >
        <h3 id="outcome" className="display text-2xl">
          Passed every automatic check
        </h3>
        {result.tier === null ? null : (
          <p className="mt-1">
            Your vehicle would join <strong>{TIER_PROFILES[result.tier].label}</strong>.
          </p>
        )}
        <ol className="mt-4 grid gap-2">
          <li>1. A person compares your photos with what you typed.</li>
          <li>2. They confirm your insurance with the insurer.</li>
          <li>3. You are approved and can take rides.</li>
        </ol>
        <p className="mt-4 text-sm">
          Sign-up is not open yet, so nothing has been sent and you are not registered.
        </p>
      </section>
      {review.length > 0 ? (
        <section aria-labelledby="review-notes">
          <h3 id="review-notes" className="display text-xl">
            A person will ask about
          </h3>
          <ul className="mt-2 grid gap-1 text-muted">
            {review.map((f) => (
              <li key={f.message}>{f.message}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <Expiries dates={dates} />
    </>
  );
}

function Expiries({ dates }: { dates: ReturnType<typeof expiries> }) {
  const days = PROPOSED_VERIFICATION_POLICY.reminderDays;
  return (
    <section aria-labelledby="expiries">
      <h3 id="expiries" className="display text-xl">
        When your documents run out
      </h3>
      <ul className="mt-2">
        {dates.map((d) => (
          <li
            key={d.kind}
            className="flex items-baseline justify-between gap-4 border-b border-line py-3"
          >
            <span className="font-semibold">{DOCUMENT_RULES[d.kind].label}</span>
            <span className={d.daysLeft < 0 ? 'font-semibold text-alert' : 'text-muted'}>
              {d.expiresOn}
              {d.daysLeft < 0 ? ', ran out' : `, ${String(d.daysLeft)} days`}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-[44ch] text-muted">
        Once sign-up opens you will get a reminder {days.slice(0, -1).join(', ')} and {days.at(-1)}{' '}
        days before one runs out. The day it does, your account is suspended automatically until you
        replace it.{' '}
        <Link href="/drivers" className="font-semibold text-ink underline underline-offset-4">
          Back to driving
        </Link>
      </p>
    </section>
  );
}
