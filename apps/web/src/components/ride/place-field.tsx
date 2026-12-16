'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { describePlace, placeToSpot, type Spot } from '@/lib/places-api';
import type { Point } from '@/lib/ride-api';
import { usePlaceSearch } from '@/lib/use-ride-data';
import { readRecentPlaces } from '@/lib/recent-places';

interface PlaceFieldProps {
  readonly label: string;
  readonly placeholder: string;
  readonly value: Spot | null;
  readonly near: Point | null;
  readonly onChange: (spot: Spot | null) => void;
  readonly onChooseOnMap: () => void;
  /** Offered for the pick-up field only. */
  readonly onUseLocation?: (() => void) | undefined;
  readonly autoFocus?: boolean;
}

/**
 * One address field. Type a street, place, business or address and pick a result; or use the
 * phone's position, or drop a pin on the map. What can be found is what the map data names
 * (docs/adr/0012-place-search.md); the pin covers everything else.
 */
export function PlaceField(props: PlaceFieldProps) {
  const { value, near } = props;
  const id = useId();
  const [text, setText] = useState(value?.label ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const { places, busy } = usePlaceSearch(open ? text : '', near);
  const recent = open && text.trim().length < 2 ? readRecentPlaces() : [];

  // Show what was chosen elsewhere (the map, the phone's position).
  const label = value?.label ?? '';
  const [seenLabel, setSeenLabel] = useState(label);
  if (label !== seenLabel) {
    setSeenLabel(label);
    setText(label);
  }

  useEffect(() => {
    const away = (event: PointerEvent): void => {
      if (box.current !== null && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => {
      document.removeEventListener('pointerdown', away);
    };
  }, []);

  const choose = (spot: Spot): void => {
    props.onChange(spot);
    setText(spot.label);
    setOpen(false);
    setActive(-1);
  };

  const rows: { key: string; title: string; note: string; run: () => void }[] = [];
  if (open && props.onUseLocation !== undefined) {
    rows.push({
      key: 'gps',
      title: 'Use my current location',
      note: '',
      run: () => {
        props.onUseLocation?.();
        setOpen(false);
      },
    });
  }
  if (open) {
    rows.push({
      key: 'map',
      title: 'Choose on the map',
      note: 'Drag the map to put the pin on the exact spot',
      run: () => {
        props.onChooseOnMap();
        setOpen(false);
      },
    });
  }
  for (const spot of recent) {
    rows.push({
      key: `r-${spot.label}`,
      title: spot.label,
      note: 'Recent',
      run: () => {
        choose(spot);
      },
    });
  }
  for (const place of places) {
    rows.push({
      key: `p-${place.name}-${String(place.lat)}-${String(place.lng)}`,
      title: place.name,
      note: describePlace(place),
      run: () => {
        choose(placeToSpot(place));
      },
    });
  }

  return (
    <div ref={box} className="relative">
      <label htmlFor={id} className="block text-sm font-semibold text-muted">
        {props.label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={active >= 0 ? `${id}-opt-${String(active)}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus={props.autoFocus === true}
        value={text}
        placeholder={props.placeholder}
        onFocus={(event) => {
          setOpen(true);
          event.currentTarget.select();
        }}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(-1);
          if (value !== null) props.onChange(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((a) => Math.min(rows.length - 1, a + 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (event.key === 'Enter' && active >= 0) {
            event.preventDefault();
            rows[active]?.run();
          } else if (event.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="min-h-12 w-full border-b border-edge bg-transparent py-1.5 text-lg font-medium outline-none placeholder:font-normal placeholder:text-edge focus:border-ink"
      />
      {open && rows.length > 0 ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={props.label}
          className="absolute inset-x-0 z-[600] mt-1 max-h-72 overflow-y-auto border border-line bg-salt"
        >
          {rows.map((row, i) => (
            <li
              key={row.key}
              id={`${id}-opt-${String(i)}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(event) => {
                event.preventDefault();
                row.run();
              }}
              className={`cursor-pointer border-b border-line px-3 py-2.5 last:border-b-0 ${i === active ? 'bg-land' : 'hover:bg-land'}`}
            >
              <span className="block font-semibold">{row.title}</span>
              {row.note === '' ? null : (
                <span className="block text-sm text-muted">{row.note}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {open && text.trim().length >= 2 && !busy && places.length === 0 ? (
        <p role="status" className="mt-2 text-sm text-muted">
          Nothing on the map by that name. Try the street or the nearest landmark, or choose the
          spot on the map.
        </p>
      ) : null}
    </div>
  );
}
