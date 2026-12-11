import Link from 'next/link';
import { Suspense } from 'react';
import { BusResults } from '@/components/bus-results';
import { SearchForm } from '@/components/search-form';
import { TaxiPanel } from '@/components/taxi-panel';
import { WindscreenPanel } from '@/components/windscreen-panel';
import { placeNames, searchBuses } from '@/lib/bus-search';
import { fareDay } from '@/lib/fare-day';
import { busNetwork } from '@/lib/network';

export default function Home({ searchParams }: PageProps<'/'>) {
  const places = placeNames(busNetwork());
  return (
    <div className="grid gap-8 pt-2">
      <Suspense
        fallback={
          <WindscreenPanel title="Where to?" zones={[]}>
            <SearchForm places={places} />
          </WindscreenPanel>
        }
      >
        <Search searchParams={searchParams} places={places} />
      </Suspense>
    </div>
  );
}

async function Search({
  searchParams,
  places,
}: {
  readonly searchParams: PageProps<'/'>['searchParams'];
  readonly places: readonly string[];
}) {
  const params = await searchParams;
  const to = single(params.to);
  const from = single(params.from);

  if (to === '') {
    return (
      <WindscreenPanel title="Where to?" zones={[]}>
        <SearchForm places={places} />
      </WindscreenPanel>
    );
  }

  const { results, suggestions } = searchBuses(busNetwork(), { to, from }, fareDay(new Date()));
  const zones = [...new Map(results.map((r) => [r.zone.id, r.zone])).values()].slice(0, 3);

  return (
    <>
      <WindscreenPanel title="Where to?" zones={zones}>
        <SearchForm places={places} to={to} from={from} />
      </WindscreenPanel>
      {results.length > 0 ? (
        <BusResults results={results} />
      ) : (
        <section aria-live="polite" className="grid gap-2">
          <h2 className="condensed text-2xl font-extrabold">No bus route names {to}</h2>
          {suggestions.length > 0 ? (
            <p>
              Did you mean{' '}
              {suggestions.map((name, i) => (
                <span key={name}>
                  {i > 0 && (i === suggestions.length - 1 ? ' or ' : ', ')}
                  <Link
                    className="font-semibold text-forest underline underline-offset-4"
                    href={`/?${new URLSearchParams({ to: name, ...(from === '' ? {} : { from }) }).toString()}`}
                  >
                    {name}
                  </Link>
                </span>
              ))}
              ?
            </p>
          ) : (
            <p>Try the nearest town, or check the spelling.</p>
          )}
        </section>
      )}
      <TaxiPanel />
    </>
  );
}

function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 80) ?? '';
}
