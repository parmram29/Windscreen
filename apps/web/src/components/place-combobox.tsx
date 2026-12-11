'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { nearbyPlaces, suggestPlaces, type PlaceInfo } from '@/lib/journey';
import { ZoneDots } from './zone-dots';

interface PlaceComboboxProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly places: readonly PlaceInfo[];
  readonly placeholder: string;
  /** True when text is typed that is not a known place. */
  readonly invalid: boolean;
  /** The headline field is set huge; the secondary one is set at reading size. */
  readonly size: 'headline' | 'secondary';
}

/**
 * A place field set as type, not as a box: a bold label and one thick rule under the text. The
 * suggestions show which zone colours serve each place. ARIA 1.2 combobox, keyboard and
 * screen-reader friendly.
 */
export function PlaceCombobox({
  label,
  value,
  onChange,
  places,
  placeholder,
  invalid,
  size,
}: PlaceComboboxProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestions = suggestPlaces(places, value);
  const showList = open && suggestions.length > 0;
  // Names that contain what was typed, then names that look like a typing slip.
  const nearby = invalid
    ? [...suggestPlaces(places, value, 3), ...nearbyPlaces(places, value)]
        .filter((p, i, all) => all.findIndex((o) => o.name === p.name) === i)
        .slice(0, 3)
    : [];

  const choose = (name: string): void => {
    onChange(name);
    setOpen(false);
    // Put the phone keyboard away so the results are not hidden behind it.
    inputRef.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' && showList) {
      const picked = suggestions[active];
      if (picked !== undefined) {
        event.preventDefault();
        choose(picked.name);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const headline = size === 'headline';

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block font-bold">
        {label}
      </label>
      <div
        className={`flex items-center border-b-[5px] ${invalid ? 'border-alert' : 'border-ink'}`}
      >
        <input
          id={id}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${id}-opt-${String(active)}` : undefined}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-err` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
          }}
          onKeyDown={onKeyDown}
          className={`w-full min-w-0 bg-transparent outline-none placeholder:text-edge focus-visible:shadow-none ${headline ? 'display min-h-[1.3em] py-2 text-[clamp(2.25rem,9vw,5.25rem)]' : 'min-h-14 py-2 text-xl font-bold'}`}
        />
        {value !== '' ? (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => {
              onChange('');
            }}
            className="grid size-12 shrink-0 place-items-center text-3xl leading-none"
          >
            <span aria-hidden>×</span>
          </button>
        ) : null}
      </div>
      {invalid ? (
        <div id={`${id}-err`} className="mt-2 grid gap-1">
          <p className="font-bold text-alert">No bus route names “{value.trim()}”.</p>
          {nearby.length > 0 ? (
            <p className="flex flex-wrap items-center gap-x-2">
              <span>Did you mean</span>
              {nearby.map((place) => (
                <button
                  key={place.name}
                  type="button"
                  onClick={() => {
                    choose(place.name);
                  }}
                  className="min-h-11 font-bold underline decoration-[3px] underline-offset-[6px]"
                >
                  {place.name}
                </button>
              ))}
            </p>
          ) : (
            <p>Try the nearest town.</p>
          )}
        </div>
      ) : null}
      {showList ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="animate-settle absolute inset-x-0 z-20 mt-1 max-h-80 overflow-auto bg-salt shadow-[0_0_0_3px_var(--color-ink)]"
        >
          {suggestions.map((place, index) => (
            <li
              key={place.name}
              id={`${id}-opt-${String(index)}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(place.name);
              }}
              onMouseEnter={() => {
                setActive(index);
              }}
              className={`flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 text-lg font-bold ${index === active ? 'bg-ink text-salt' : ''}`}
            >
              <span>
                {place.name}
                {place.isTerminal ? (
                  <span className="ml-2 text-sm font-normal">bus terminal</span>
                ) : null}
              </span>
              <ZoneDots zones={place.zones} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
