import { TripPlanner } from '@/components/trip-planner';
import { readGtfsFiles } from '@/lib/bus-data';

export default function Home() {
  const files = readGtfsFiles();
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Which bus do I flag?</h1>
        <p className="text-lg text-muted">
          Zone buses, fares and taxi tiers for Grenada and Carriacou, in one search.
        </p>
      </div>
      <TripPlanner files={files} />
    </main>
  );
}
