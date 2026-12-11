import { Suspense } from 'react';
import { JourneyPlanner } from '@/components/journey-planner';
import { gtfsFiles } from '@/lib/network';

export default function Home() {
  return (
    <Suspense
      fallback={
        <p className="mx-auto w-full max-w-6xl px-5 pt-8 text-muted">Loading the bus network…</p>
      }
    >
      <JourneyPlanner files={gtfsFiles()} />
    </Suspense>
  );
}
