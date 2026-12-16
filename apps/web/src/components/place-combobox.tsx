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
}

/**
 * A place field: a small label, then the text on a hairline that turns to ink when it has focus.
 * The suggestions show which zone colours serve each place. ARIA 1.2 combobox, keyboard and
 * screen-reader friendly.
 */
export function PlaceCombobox({
  label,
  value,
  onChange,
  places,
  placeholder,
  invalid,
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

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-muted">
        {label}
      </label>
      <div
        className={`flex items-center border-b ${invalid ? 'border-alert' : 'border-edge'} focus-within:border-ink focus-within:shadow-[0_1px_0_0_var(--color-ink)]`}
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
          className="min-h-14 w-full min-w-0 bg-transparent py-2 text-2xl font-medium outline-none placeholder:text-edge focus-visible:shadow-none"
        />
        {value !== '' ? (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => {
              onChange('');
            }}
            className="grid size-11 shrink-0 place-items-center text-2xl leading-none text-muted"
          >
            <span aria-hidden>×</span>
          </button>
        ) : null}
      </div>
      {invalid ? (
        <div id={`${id}-err`} className="mt-2 grid gap-1">
          <p className="font-semibold text-alert">No bus route names “{value.trim()}”.</p>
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
                  className="min-h-11 font-semibold underline underline-offset-4"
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
          className="animate-settle absolute inset-x-0 z-20 mt-1 max-h-80 overflow-auto rounded-[4px] bg-salt shadow-[0_8px_24px_-6px_rgb(13_37_56/0.25),0_0_0_1px_var(--color-edge)]"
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
              className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 px-4 text-lg ${index === active ? 'bg-land' : ''}`}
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
