import { PROPOSED_TIER_POLICY, TIER_PROFILES } from '@windscreen/domain';
import type { Metadata } from 'next';
import { DriverCheck } from '@/components/driver-check';

export const metadata: Metadata = {
  title: 'Drive with Windscreen',
  description: 'Taxi drivers keep the whole fare and pay a flat service fee. Check your vehicle.',
};

const policy = PROPOSED_TIER_POLICY;

export default function DriversPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Keep the whole fare.</h1>
        <p className="text-lg text-muted">
          Windscreen takes no commission on any ride. Drivers pay one flat service fee instead.
        </p>
      </div>

      <section aria-labelledby="deal" className="grid gap-3 sm:grid-cols-3">
        <h2 id="deal" className="sr-only">
          How it works
        </h2>
        <Card title="EC$0.00 commission">Every rider’s fare goes to you, in full.</Card>
        <Card title="One flat fee">
          The amount and whether it is weekly or monthly are not set yet. We will publish them
          before sign-up opens.
        </Card>
        <Card title="Clear fares">
          Riders see the base fare, per-km and per-minute charges before they book.
        </Card>
      </section>

      <section aria-labelledby="needs" className="space-y-3">
        <h2 id="needs" className="text-2xl font-bold">
          What you need to sign up
        </h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>The plate, make, model and year match your vehicle registration exactly.</li>
          <li>Insurance that covers carrying paying passengers, and is still in date.</li>
          <li>If you rent the vehicle, the owner’s written permission.</li>
          <li>
            A vehicle {String(policy.maxVehicleAgeYears)} years old or newer with at least{' '}
            {String(policy.minStandardSeats)} passenger seats.
          </li>
        </ul>
        <p className="text-sm text-muted">
          Age and seat limits are proposals and may change before sign-up opens.
        </p>
      </section>

      <section aria-labelledby="tiers" className="space-y-3">
        <h2 id="tiers" className="text-2xl font-bold">
          Your vehicle sets your tier
        </h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          <Card title={TIER_PROFILES.standard.label}>
            Most vehicles. Seats up to {String(TIER_PROFILES.standard.passengerSeats)} riders.
          </Card>
          <Card title={TIER_PROFILES.xl.label}>
            {String(policy.minXlSeats)} or more passenger seats.
          </Card>
          <Card title={TIER_PROFILES.deluxe.label}>
            Luxury class, {String(policy.maxDeluxeAgeYears)} years old or newer.
          </Card>
        </ul>
      </section>

      <section aria-labelledby="check" className="space-y-3">
        <h2 id="check" className="text-2xl font-bold">
          Check your vehicle
        </h2>
        <DriverCheck />
      </section>
    </main>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="font-bold">{title}</h3>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </div>
  );
}
