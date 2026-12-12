import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountPrompt } from '@/components/account-prompt';
import { JourneyPlanner } from '@/components/journey-planner';
import { gtfsFiles } from '@/lib/network';

export const metadata: Metadata = {
  title: 'Taxi',
  description: 'Plan a taxi in Grenada. Drivers keep the whole fare.',
};

export default function TaxiPage() {
  return (
    <>
      <Suspense
        fallback={<p className="mx-auto w-full max-w-6xl px-5 pt-8 text-muted">Loading the map…</p>}
      >
        <JourneyPlanner files={gtfsFiles()} kind="taxi" />
      </Suspense>
      <AccountPrompt returnTo="/taxi" />
    </>
  );
}
