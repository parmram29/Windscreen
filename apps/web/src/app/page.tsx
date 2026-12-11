/**
 * Placeholder home screen. The trip search screen arrives in its own pull request, once the API
 * contract in apps/api is reviewed.
 */
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12">
      <h1 className="text-4xl font-semibold tracking-tight">Windscreen</h1>
      <p className="text-lg text-neutral-700 dark:text-neutral-300">
        Grenada&apos;s zone buses and zero-commission taxis in one search.
      </p>
      <ul className="space-y-2 text-neutral-700 dark:text-neutral-300">
        <li>Which bus to flag, which zone, and the fare.</li>
        <li>Taxi quotes that show base, per km and per minute.</li>
        <li>Drivers keep the whole fare.</li>
      </ul>
    </main>
  );
}
