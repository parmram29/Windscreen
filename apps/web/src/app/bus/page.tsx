import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JourneyPlanner } from '@/components/journey-planner';
import { gtfsFiles } from '@/lib/network';

export const metadata: Metadata = { title: 'Bus: which bus to take' };

export default function BusPage() {
  return (
    <Suspense
      fallback={
        <p className="mx-auto w-full max-w-6xl px-5 pt-8 text-muted">Loading the bus network…</p>
      }
    >
      <JourneyPlanner files={gtfsFiles()} kind="bus" />
    </Suspense>
  );
}
