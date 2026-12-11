import { PROPOSED_TIER_POLICY, TIER_PROFILES, ZERO, format } from '@windscreen/domain';
import type { Metadata } from 'next';
import { DriverCheck } from '@/components/driver-check';

export const metadata: Metadata = {
  title: 'Drive with Windscreen',
  description: 'Taxi drivers keep the whole fare and pay a flat service fee. Check your vehicle.',
};

const policy = PROPOSED_TIER_POLICY;

export default function DriversPage() {
  return (
    <>
      <section className="bg-ink text-salt">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <div className="grid gap-5">
            <h1 className="display text-[clamp(2.75rem,10vw,6.5rem)]">Keep the whole fare.</h1>
            <p className="max-w-[46ch] text-lg">
              Windscreen takes no commission on any ride. You pay one flat service fee. The amount,
              and whether it is weekly or monthly, is not set yet; it will be published before
              sign-up opens.
            </p>
          </div>
          <Ledger />
        </div>
      </section>

      <section aria-labelledby="tiers" className="mx-auto w-full max-w-6xl px-5 py-14">
        <h2 id="tiers" className="display-narrow mb-6 text-[clamp(1.75rem,5vw,2.75rem)]">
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

      <section aria-labelledby="check" className="mx-auto w-full max-w-6xl px-5 pb-16">
        <div className="mb-8 grid gap-2">
          <h2 id="check" className="display text-[clamp(2.25rem,7vw,4.25rem)]">
            Check your vehicle
          </h2>
          <p className="max-w-[56ch] text-lg">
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
    <dl className="grid border-t-[3px] border-salt text-lg">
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
    <div className="flex items-baseline justify-between gap-4 border-b border-salt/40 py-3">
      <dt className={big ? 'font-bold' : ''}>{k}</dt>
      <dd className={big ? 'display-narrow text-2xl' : 'text-salt/85'}>{v}</dd>
    </div>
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
    <li className="border-t-[3px] border-ink pt-3">
      <p className="display-narrow text-4xl">{name}</p>
      <p className="font-bold">Seats up to {String(seats)}</p>
      <p className="mt-1 max-w-[34ch] text-muted">{children}</p>
    </li>
  );
}
