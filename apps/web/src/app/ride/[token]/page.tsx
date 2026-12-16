import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Logo } from '@/components/logo';
import { SharedRide } from '@/components/ride/shared-ride';

export const metadata: Metadata = {
  title: 'Follow a trip',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

async function Trip({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SharedRide token={token} />;
}

export default function SharedRidePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <Logo className="h-7 w-10 shrink-0" />
        <span className="display text-xl">Windscreen</span>
      </header>
      <main id="main" className="flex min-h-0 flex-1 flex-col">
        <Suspense fallback={<div className="min-h-64" aria-hidden />}>
          <Trip params={params} />
        </Suspense>
      </main>
    </div>
  );
}
