import { Button } from './button';

interface SearchFormProps {
  readonly places: readonly string[];
  readonly from?: string;
  readonly to?: string;
}

/**
 * A plain GET form, so search works before any JavaScript loads and every result has a link
 * that can be shared. Place names come from the bus routes until map search is set up.
 */
export function SearchForm({ places, from = '', to = '' }: SearchFormProps) {
  const field =
    'min-h-12 w-full rounded-field border border-edge bg-white px-3 text-base placeholder:text-muted';
  return (
    <form action="/" method="get" className="grid gap-3">
      <div className="grid gap-1">
        <label htmlFor="to" className="text-sm font-semibold">
          Going to
        </label>
        <input
          id="to"
          name="to"
          list="places"
          required
          autoComplete="off"
          defaultValue={to}
          placeholder="Grand Anse, Grenville, Sauteurs"
          className={field}
        />
      </div>
      <div className="grid gap-1">
        <label htmlFor="from" className="text-sm font-semibold">
          Coming from <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="from"
          name="from"
          list="places"
          autoComplete="off"
          defaultValue={from}
          placeholder="Any stop"
          className={field}
        />
      </div>
      <datalist id="places">
        {places.map((place) => (
          <option key={place} value={place} />
        ))}
      </datalist>
      <Button type="submit" className="mt-1 w-full">
        Find buses
      </Button>
    </form>
  );
}
