import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountView } from '@/components/account-view';

export const metadata: Metadata = {
  title: 'Account',
  description: 'Sign in, create an account, and see where your driver application stands.',
};

export default function AccountPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-5 pt-6 pb-16">
      <Suspense fallback={<div className="min-h-64" aria-hidden />}>
        <AccountView />
      </Suspense>
    </section>
  );
}
