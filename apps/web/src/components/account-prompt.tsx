'use client';

import Link from 'next/link';
import { signInHref, useSession } from '@/lib/use-session';

const primary =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90';
const quiet =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] px-6 font-semibold text-ink ring-1 ring-inset ring-ink hover:bg-ink hover:text-salt';

/**
 * The bottom of the taxi page: how to ride or drive. Signed out it offers a rider account, a driver
 * account and sign-in; signed in it says who you are and where to go next.
 */
export function AccountPrompt({ returnTo }: { returnTo: string }) {
  const session = useSession();
  if (session.status === 'loading') return <div className="min-h-64" aria-hidden />;

  if (session.status === 'signed-in') {
    return (
      <section aria-labelledby="account-heading" className="mx-auto w-full max-w-6xl px-5 pb-16">
        <h2 id="account-heading" className="display text-2xl">
          {session.user.name === '' ? 'You are signed in' : `Signed in as ${session.user.name}`}
        </h2>
        <p className="mt-2 mb-5 max-w-[52ch] text-muted">
          Your account shows your driver application and where each document stands.
        </p>
        <Link href="/account" className={primary}>
          Go to your account
        </Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="account-heading" className="mx-auto w-full max-w-6xl px-5 pb-16">
      <h2 id="account-heading" className="display text-2xl sm:text-3xl">
        Ride or drive with Windscreen
      </h2>
      {session.configured ? null : (
        <p className="mt-2 max-w-[56ch] text-muted">
          Accounts are not switched on for this site yet. You can still plan a taxi trip above.
        </p>
      )}
      <ul className="mt-6 grid gap-x-10 gap-y-8 md:grid-cols-2">
        <li className="border-t border-line pt-4">
          <p className="text-lg font-semibold">I want a ride</p>
          <p className="mt-1 mb-4 max-w-[38ch] text-muted">
            Save your trips and share a ride with someone you trust.
          </p>
          {session.configured ? (
            <a href={signInHref({ signUp: true, role: 'rider', returnTo })} className={primary}>
              Create a rider account
            </a>
          ) : null}
        </li>
        <li className="border-t border-line pt-4">
          <p className="text-lg font-semibold">I want to drive</p>
          <p className="mt-1 mb-4 max-w-[38ch] text-muted">
            Keep the whole fare. Your documents are checked before your first ride.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {session.configured ? (
              <a
                href={signInHref({ signUp: true, role: 'driver', returnTo: '/drivers/verify' })}
                className={quiet}
              >
                Create a driver account
              </a>
            ) : null}
            <Link href="/drivers" className="font-semibold underline underline-offset-4">
              How drivers are verified
            </Link>
          </div>
        </li>
      </ul>
      {session.configured ? (
        <p className="mt-8">
          Already have an account?{' '}
          <a href={signInHref({ returnTo })} className="font-semibold underline underline-offset-4">
            Sign in
          </a>
        </p>
      ) : null}
    </section>
  );
}
