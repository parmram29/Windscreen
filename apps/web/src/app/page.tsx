import Link from 'next/link';

/**
 * The front door: two choices, and one tap takes you to the right place. Taxi comes first and is
 * the bigger of the two because it is the part of Windscreen that is new; the bus is the one
 * people already know.
 */
export default function Home() {
  return (
    <section className="mx-auto grid w-full max-w-4xl flex-1 gap-4 px-5 pt-4 pb-28 lg:grid-cols-[1.25fr_1fr] lg:pb-12">
      <h1 className="display text-4xl sm:text-5xl lg:col-span-2">How are you getting there?</h1>
      <Link
        href="/taxi"
        className="group flex min-h-64 flex-col justify-between rounded-[4px] bg-ink p-6 text-salt lg:min-h-80"
      >
        <span className="display text-5xl sm:text-6xl">Taxi</span>
        <span className="grid gap-1">
          <span className="text-lg font-semibold">Pick up and drop-off on the map</span>
          <span className="max-w-[34ch] text-salt/80">
            Drivers keep the whole fare. Windscreen takes no commission.
          </span>
        </span>
      </Link>
      <Link
        href="/bus"
        className="group flex min-h-64 flex-col justify-between rounded-[4px] p-6 text-ink ring-1 ring-ink ring-inset hover:bg-ink hover:text-salt lg:min-h-80"
      >
        <span className="display text-5xl sm:text-6xl">Bus</span>
        <span className="grid gap-1">
          <span className="text-lg font-semibold">Which zone bus to flag, and the fare</span>
          <span className="max-w-[34ch] opacity-80">
            All 49 routes in 12 zones. No times: buses leave when full.
          </span>
        </span>
      </Link>
      <p className="lg:col-span-2">
        Drive a taxi?{' '}
        <Link href="/drivers" className="font-semibold underline underline-offset-4">
          Drive with Windscreen
        </Link>
      </p>
    </section>
  );
}
