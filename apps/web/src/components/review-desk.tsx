'use client';

import { DOCUMENT_LABELS, EXPIRING_DOCUMENTS } from '@windscreen/domain';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Field, inputClass } from '@/components/form-fields';
import {
  decideApplication,
  getReviewApplications,
  getReviewDocuments,
  getViewLink,
  reviewDocument,
  type ReviewApplication,
  type ReviewDocument,
} from '@/lib/drivers-api';
import { signInHref, useSession } from '@/lib/use-session';

const primary =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90 disabled:opacity-60';
const quiet =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] px-6 font-semibold text-ink ring-1 ring-inset ring-ink hover:bg-ink hover:text-salt disabled:opacity-60';

interface Queue {
  readonly applications: ReviewApplication[];
  readonly documents: ReviewDocument[];
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong. Try again';

/** The staff screen: open each original, read it, enter the expiry, accept or send back, then decide. */
export function ReviewDesk() {
  const session = useSession();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([getReviewApplications(), getReviewDocuments()])
      .then(([applications, documents]) => {
        setQueue({ applications, documents });
        setProblem(null);
      })
      .catch((error: unknown) => {
        setProblem(messageOf(error));
      });
  }, []);

  const staff = session.status === 'signed-in' && session.user.roles.includes('admin');
  useEffect(() => {
    if (staff) load();
  }, [staff, load]);

  if (session.status === 'loading') return <div className="min-h-64" aria-hidden />;
  if (session.status === 'anonymous') {
    return (
      <>
        <h1 className="display text-4xl">Review drivers</h1>
        <p className="mt-3 mb-5 text-muted">Sign in with a staff account to see the queue.</p>
        <a href={signInHref({ returnTo: '/review' })} className={primary}>
          Sign in
        </a>
      </>
    );
  }
  if (!staff) {
    return (
      <>
        <h1 className="display text-4xl">Review drivers</h1>
        <p className="mt-3 max-w-[52ch] text-muted">
          This screen is for Windscreen staff. An administrator has to add your account to the staff
          group before you can open it.{' '}
          <Link href="/account" className="font-semibold text-ink underline underline-offset-4">
            Back to your account
          </Link>
        </p>
      </>
    );
  }

  const known = new Set(queue?.applications.map((a) => a.userId));
  const loose = (queue?.documents ?? []).filter((d) => !known.has(d.userId));
  return (
    <>
      <h1 className="display text-4xl">Review drivers</h1>
      <p className="mt-2 max-w-[60ch] text-muted">
        Open each original and compare it with what the driver typed. You enter the expiry date from
        the paper yourself; the driver’s typed date is only a guide. Confirm the insurance with the
        insurer before you approve.
      </p>
      {problem === null ? null : (
        <p role="alert" className="mt-4 font-semibold text-alert">
          {problem}
        </p>
      )}
      {queue === null ? null : queue.applications.length === 0 && loose.length === 0 ? (
        <p className="mt-8 text-lg">Nothing is waiting for review.</p>
      ) : (
        <div className="mt-8 grid gap-12">
          {queue.applications.map((application) => (
            <Applicant
              key={application.id}
              application={application}
              documents={queue.documents.filter((d) => d.userId === application.userId)}
              onChanged={load}
            />
          ))}
          {loose.length === 0 ? null : (
            <section aria-labelledby="loose">
              <h2 id="loose" className="display text-2xl">
                Documents from drivers already approved
              </h2>
              <ul className="mt-3">
                {loose.map((document) => (
                  <DocumentRow key={document.id} document={document} onChanged={load} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}

function Applicant({
  application,
  documents,
  onChanged,
}: {
  application: ReviewApplication;
  documents: ReviewDocument[];
  onChanged: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const a = application.application;

  const decide = (status: 'approved' | 'rejected') => (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    decideApplication(application.id, { status, reason: reason.trim() })
      .then(onChanged)
      .catch((error: unknown) => {
        setProblem(messageOf(error));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <section aria-labelledby={`app-${application.id}`} className="border-t border-line pt-6">
      <h2 id={`app-${application.id}`} className="display text-2xl">
        {a.plateNumber}: {a.vehicle.make} {a.vehicle.model} {String(a.vehicle.year)}
      </h2>
      <p className="mt-1 text-muted">
        {String(a.vehicle.passengerSeats)} seats, {a.ownership}
        {application.tier === null ? '' : `, ${application.tier} group`}. Insurance typed as{' '}
        {a.insurance.coversHire ? 'covering hire' : 'not covering hire'} until{' '}
        {a.insurance.expiresOn}.
      </p>
      <p className="mt-1 text-sm text-muted">
        Registration typed as {a.registration.plateNumber}, {a.registration.make}{' '}
        {a.registration.model} {String(a.registration.year)}.
      </p>

      {documents.length === 0 ? (
        <p className="mt-4 text-muted">No document is waiting. Ask the driver to send them.</p>
      ) : (
        <ul className="mt-4">
          {documents.map((document) => (
            <DocumentRow key={document.id} document={document} onChanged={onChanged} />
          ))}
        </ul>
      )}

      <form className="mt-6 grid max-w-[40rem] gap-4">
        <Field label="Reason for your decision (the driver sees it)">
          <input
            className={inputClass}
            value={reason}
            maxLength={500}
            onChange={(e) => {
              setReason(e.target.value);
            }}
          />
        </Field>
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className={primary}
            disabled={busy || reason.trim() === ''}
            onClick={decide('approved')}
          >
            Approve driver
          </button>
          <button
            type="submit"
            className={quiet}
            disabled={busy || reason.trim() === ''}
            onClick={decide('rejected')}
          >
            Do not approve
          </button>
        </div>
        {problem === null ? null : (
          <p role="alert" className="font-semibold text-alert">
            {problem}
          </p>
        )}
      </form>
    </section>
  );
}

function DocumentRow({ document, onChanged }: { document: ReviewDocument; onChanged: () => void }) {
  const [expiresOn, setExpiresOn] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const expires = EXPIRING_DOCUMENTS.has(document.kind);

  const open = (): void => {
    // Open the window now, while the click still counts, then point it at the one-minute link.
    const view = window.open('', '_blank');
    getViewLink(document.id)
      .then(({ url }) => {
        if (view === null) {
          setProblem('Your browser blocked the new tab. Allow pop-ups for this site and try again');
        } else {
          view.opener = null;
          view.location.href = url;
        }
      })
      .catch((error: unknown) => {
        view?.close();
        setProblem(messageOf(error));
      });
  };

  const decide = (status: 'accepted' | 'rejected'): void => {
    setBusy(true);
    reviewDocument(document.id, {
      status,
      ...(status === 'accepted' && expires ? { expiresOn } : {}),
      note: note.trim(),
    })
      .then(onChanged)
      .catch((error: unknown) => {
        setProblem(messageOf(error));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <li className="grid gap-4 border-b border-line py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{DOCUMENT_LABELS[document.kind]}</span>
        <button type="button" onClick={open} className="font-semibold underline underline-offset-4">
          Open the original
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {expires ? (
          <Field label="Expiry date printed on it">
            <input
              type="date"
              className={inputClass}
              value={expiresOn}
              onChange={(e) => {
                setExpiresOn(e.target.value);
              }}
            />
          </Field>
        ) : null}
        <Field label="Note (the driver sees it)">
          <input
            className={inputClass}
            value={note}
            maxLength={500}
            onChange={(e) => {
              setNote(e.target.value);
            }}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={primary}
          disabled={busy || note.trim() === '' || (expires && expiresOn === '')}
          onClick={() => {
            decide('accepted');
          }}
        >
          Accept
        </button>
        <button
          type="button"
          className={quiet}
          disabled={busy || note.trim() === ''}
          onClick={() => {
            decide('rejected');
          }}
        >
          Send back
        </button>
      </div>
      {problem === null ? null : (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
    </li>
  );
}
