'use client';

import { PAPER_RULES } from '@windscreen/domain';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  getMyApplication,
  getMyDocuments,
  type DocumentStatus,
  type MyApplication,
  type MyDocument,
} from '@/lib/drivers-api';
import { signInHref, useSession } from '@/lib/use-session';

const primary =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90';
const quiet =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] px-6 font-semibold text-ink ring-1 ring-inset ring-ink hover:bg-ink hover:text-salt';

const AUTH_PROBLEMS: Record<string, string> = {
  unavailable: 'Accounts are not switched on for this site yet.',
  unreachable: 'The sign-in service did not answer. Try again in a minute.',
  declined: 'Sign-in was cancelled. Nothing was changed.',
  expired: 'That sign-in took too long. Start again.',
  failed: 'Sign-in did not work. Try again.',
};

const DOCUMENT_TEXT: Record<DocumentStatus, string> = {
  awaiting_upload: 'Not finished sending',
  pending_review: 'Waiting for a person to look',
  accepted: 'Accepted',
  rejected: 'Sent back',
};

export function AccountView() {
  const session = useSession();
  const problem = AUTH_PROBLEMS[useSearchParams().get('auth') ?? ''];

  if (session.status === 'loading') return <div className="min-h-64" aria-hidden />;

  if (session.status === 'anonymous') {
    return (
      <>
        <h1 className="display text-4xl sm:text-5xl">Your account</h1>
        {problem === undefined ? null : (
          <p role="alert" className="mt-4 font-semibold text-alert">
            {problem}
          </p>
        )}
        {session.configured ? (
          <div className="mt-8 grid gap-8">
            <div>
              <p className="text-lg font-semibold">New to Windscreen</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <a
                  href={signInHref({ signUp: true, role: 'rider', returnTo: '/account' })}
                  className={primary}
                >
                  Create a rider account
                </a>
                <a
                  href={signInHref({ signUp: true, role: 'driver', returnTo: '/drivers/verify' })}
                  className={quiet}
                >
                  Create a driver account
                </a>
              </div>
            </div>
            <p>
              Already have an account?{' '}
              <a
                href={signInHref({ returnTo: '/account' })}
                className="font-semibold underline underline-offset-4"
              >
                Sign in
              </a>
            </p>
          </div>
        ) : (
          <p className="mt-4 max-w-[52ch] text-muted">
            Accounts are not switched on for this site yet. Planning a taxi or bus trip does not
            need one.
          </p>
        )}
        <p className="mt-10">
          <Link href="/drivers" className="font-semibold underline underline-offset-4">
            How drivers are verified
          </Link>
        </p>
      </>
    );
  }

  const { user } = session;
  const isStaff = user.roles.includes('admin');
  return (
    <>
      <h1 className="display text-4xl sm:text-5xl">
        {user.name === '' ? 'Your account' : user.name}
      </h1>
      <p className="mt-1 text-muted">{user.email}</p>

      {isStaff ? (
        <p className="mt-6">
          <Link href="/review" className="font-semibold underline underline-offset-4">
            Review driver documents
          </Link>
        </p>
      ) : null}

      <DriverStatus />

      <form action="/auth/sign-out" method="post" className="mt-12">
        <button type="submit" className={quiet}>
          Sign out
        </button>
      </form>
    </>
  );
}

type Loaded =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string }
  | {
      readonly state: 'ready';
      readonly application: MyApplication | null;
      readonly documents: MyDocument[];
    };

/** Where the driver application stands, read from the API. Riders see an invitation instead. */
function DriverStatus() {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });

  useEffect(() => {
    let active = true;
    Promise.all([getMyApplication(), getMyDocuments()])
      .then(([application, documents]) => {
        if (active) setLoaded({ state: 'ready', application, documents });
      })
      .catch((error: unknown) => {
        if (active) {
          setLoaded({
            state: 'failed',
            message: error instanceof Error ? error.message : 'Could not load your application',
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (loaded.state === 'loading') return <div className="mt-10 min-h-32" aria-hidden />;
  if (loaded.state === 'failed') {
    return (
      <p role="alert" className="mt-10 font-semibold text-alert">
        {loaded.message}
      </p>
    );
  }

  const { application, documents } = loaded;
  if (application === null) {
    return (
      <section aria-labelledby="driver-status" className="mt-10 border-t border-line pt-6">
        <h2 id="driver-status" className="display text-2xl">
          Drive with Windscreen
        </h2>
        <p className="mt-2 mb-4 max-w-[52ch] text-muted">
          Keep the whole fare. Send your documents and a person will check them before your first
          ride.
        </p>
        <Link href="/drivers/verify" className={primary}>
          Start verifying
        </Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="driver-status" className="mt-10 border-t border-line pt-6">
      <h2 id="driver-status" className="display text-2xl">
        {application.status === 'approved'
          ? 'You are approved to drive'
          : application.status === 'rejected'
            ? 'Your application was not approved'
            : 'Your application is being reviewed'}
      </h2>
      {application.decisionReason === null ? null : (
        <p className="mt-2 max-w-[52ch]">{application.decisionReason}</p>
      )}
      {application.status === 'approved' && application.tier !== null ? (
        <p className="mt-2 text-muted">Your vehicle is in the {application.tier} group.</p>
      ) : null}
      <ul className="mt-4">
        {documents.map((document) => (
          <li key={document.id} className="border-b border-line py-3">
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-semibold">{PAPER_RULES[document.kind].label}</span>
              <span
                className={
                  document.status === 'rejected' ? 'font-semibold text-alert' : 'text-muted'
                }
              >
                {DOCUMENT_TEXT[document.status]}
              </span>
            </div>
            {document.reviewNote === null ? null : (
              <p className="mt-1 text-muted">{document.reviewNote}</p>
            )}
            {document.expiresOn === null ? null : (
              <p className="mt-1 text-muted">Runs out on {document.expiresOn}</p>
            )}
          </li>
        ))}
      </ul>
      {application.status === 'rejected' ||
      documents.some((document) => document.status === 'rejected') ? (
        <p className="mt-6">
          <Link href="/drivers/verify" className={primary}>
            Send documents again
          </Link>
        </p>
      ) : null}
    </section>
  );
}
