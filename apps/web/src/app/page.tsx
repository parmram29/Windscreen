import Link from 'next/link';
import { Logo } from '@/components/logo';

/**
 * The front door. Windscreen is three apps that share one account; this page only sends you to the
 * one you want. Each app has its own screens and never shows another's content.
 */
export default function Home() {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10"
    >
      <div className="flex items-center gap-3">
        <Logo className="h-8 w-11 shrink-0" />
        <span className="display text-2xl">Windscreen</span>
      </div>
      <h1 className="display text-4xl sm:text-5xl">Where do you want to go?</h1>
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <Link
          href="/taxi"
          className="flex min-h-56 flex-col justify-between rounded-[4px] bg-ink p-6 text-salt lg:min-h-72"
        >
          <span className="display text-5xl sm:text-6xl">Taxi</span>
          <span className="grid gap-1">
            <span className="text-lg font-semibold">Request a ride to any address</span>
            <span className="max-w-[34ch] text-salt/80">
              See drivers near you. Drivers keep the whole fare.
            </span>
          </span>
        </Link>
        <Link
          href="/bus"
          className="flex min-h-56 flex-col justify-between rounded-[4px] p-6 text-ink ring-1 ring-ink ring-inset hover:bg-ink hover:text-salt lg:min-h-72"
        >
          <span className="display text-5xl sm:text-6xl">Bus</span>
          <span className="grid gap-1">
            <span className="text-lg font-semibold">Which zone bus to flag, and the fare</span>
            <span className="max-w-[34ch] opacity-80">All 49 routes in 12 zones. No times.</span>
          </span>
        </Link>
      </div>
      <p className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/drive" className="font-semibold underline underline-offset-4">
          Drive a taxi
        </Link>
        <Link href="/account" className="font-semibold underline underline-offset-4">
          Your account
        </Link>
      </p>
    </main>
  );
}
