import { PROPOSED_TIER_POLICY, TIER_PROFILES, ZERO, format } from '@windscreen/domain';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DriverCheck } from '@/components/driver-check';

export const metadata: Metadata = {
  title: 'Drive with Windscreen',
  description: 'Taxi drivers keep the whole fare and pay a flat service fee. Check your vehicle.',
};

const policy = PROPOSED_TIER_POLICY;

export default function DriversPage() {
  return (
    <>
      <section>
        <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-6 pb-12 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div className="grid gap-4">
            <h1 className="display text-4xl sm:text-5xl">Keep the whole fare.</h1>
            <p className="max-w-[46ch] text-muted">
              Windscreen takes no commission on any ride. You pay one flat service fee. The amount,
              and whether it is weekly or monthly, is not set yet; it will be published before
              sign-up opens.
            </p>
          </div>
          <Ledger />
        </div>
      </section>

      <section aria-labelledby="tiers" className="mx-auto w-full max-w-6xl px-5 py-10">
        <h2 id="tiers" className="display mb-6 text-2xl sm:text-3xl">
          Your vehicle decides your taxi type
        </h2>
        <ul className="grid gap-x-10 gap-y-6 md:grid-cols-3">
          <Tier name={TIER_PROFILES.standard.label} seats={TIER_PROFILES.standard.passengerSeats}>
            Most vehicles with {String(policy.minStandardSeats)} or more passenger seats, up to{' '}
            {String(policy.maxVehicleAgeYears)} years old.
          </Tier>
          <Tier name={TIER_PROFILES.xl.label} seats={TIER_PROFILES.xl.passengerSeats}>
            {String(policy.minXlSeats)} or more passenger seats, for groups and luggage.
          </Tier>
          <Tier name={TIER_PROFILES.deluxe.label} seats={TIER_PROFILES.deluxe.passengerSeats}>
            Luxury class, {String(policy.maxDeluxeAgeYears)} years old or newer.
          </Tier>
        </ul>
        <p className="mt-6 text-muted">
          The age and seat limits are proposals and may change before sign-up opens.
        </p>
      </section>

      <section aria-labelledby="verify" className="mx-auto w-full max-w-6xl px-5 pb-12">
        <h2 id="verify" className="display mb-2 text-2xl sm:text-3xl">
          How you get verified
        </h2>
        <p className="mb-6 max-w-[56ch] text-muted">
          Riders get into your car because they can trust it. Every driver is checked before their
          first ride, and again each time a document runs out.
        </p>
        <ol className="grid gap-x-10 gap-y-6 md:grid-cols-3">
          <Step title="Photograph your documents">
            Registration, insurance, inspection certificate, licence decal, driving licence and a
            photo of the vehicle.
          </Step>
          <Step title="Automatic checks">
            Dates, plates, names and cover are compared across every document in seconds. Anything
            wrong comes back to you with what to fix.
          </Step>
          <Step title="A person confirms">
            They compare the photos and confirm the policy with your insurer. If a document runs out
            later, your account pauses by itself until you renew it.
          </Step>
        </ol>
        <p className="mt-8">
          <Link
            href="/drivers/verify"
            className="inline-flex min-h-12 items-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90"
          >
            Verify your documents
          </Link>
        </p>
      </section>

      <section aria-labelledby="check" className="mx-auto w-full max-w-6xl px-5 pb-16">
        <div className="mb-8 grid gap-2">
          <h2 id="check" className="display text-2xl sm:text-3xl">
            Check your vehicle
          </h2>
          <p className="max-w-[56ch] text-muted">
            Fill in what is on your registration and insurance. The list updates as you type, using
            the same rules the sign-up will.
          </p>
        </div>
        <DriverCheck />
      </section>
    </>
  );
}

/** A fare broken down the way a rider sees it. The commission line is real, and it is zero. */
function Ledger() {
  return (
    <dl className="grid rounded-[4px] bg-land px-5 py-2">
      <Row k="Base fare" v="set by you" />
      <Row k="Per kilometre" v="set by you" />
      <Row k="Per minute" v="set by you" />
      <Row k="Windscreen commission" v={format(ZERO)} big />
      <Row k="You receive" v="the whole fare" big />
    </dl>
  );
}

function Row({ k, v, big = false }: { k: string; v: string; big?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <dt className={big ? 'font-semibold' : 'text-muted'}>{k}</dt>
      <dd className={big ? 'code text-xl' : ''}>{v}</dd>
    </div>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="border-t border-line pt-3">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-1 max-w-[34ch] text-muted">{children}</p>
    </li>
  );
}

function Tier({
  name,
  seats,
  children,
}: {
  name: string;
  seats: number;
  children: React.ReactNode;
}) {
  return (
    <li className="border-t border-line pt-3">
      <p className="display text-3xl">{name}</p>
      <p className="font-semibold">Seats up to {String(seats)}</p>
      <p className="mt-1 max-w-[34ch] text-muted">{children}</p>
    </li>
  );
}
