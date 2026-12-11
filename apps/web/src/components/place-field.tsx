'use client';

import { normalisePlaceName } from '@windscreen/domain';
import { useId, useState, type KeyboardEvent } from 'react';

const MAX_SUGGESTIONS = 8;

export function suggestPlaces(places: readonly string[], query: string): string[] {
  const q = normalisePlaceName(query);
  if (q === '') return places.slice(0, MAX_SUGGESTIONS);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const place of places) {
    const key = normalisePlaceName(place);
    if (key.startsWith(q)) starts.push(place);
    else if (key.includes(q)) contains.push(place);
  }
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
}

interface PlaceFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly places: readonly string[];
  readonly invalid: boolean;
}

/** A text box that suggests place names, usable by keyboard and screen reader. */
export function PlaceField({ label, value, onChange, places, invalid }: PlaceFieldProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const suggestions = suggestPlaces(places, value);
  const showList = open && suggestions.length > 0;

  const choose = (place: string): void => {
    onChange(place);
    setOpen(false);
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
        choose(picked);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${id}-opt-${String(active)}` : undefined}
        aria-invalid={invalid}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        value={value}
        placeholder="Type a place, such as Gouyave"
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
        className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base aria-invalid:border-red-600"
      />
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface shadow-lg"
        >
          {suggestions.map((place, index) => (
            <li
              key={place}
              id={`${id}-opt-${String(index)}`}
              role="option"
              aria-selected={index === active}
              // Mouse down fires before the input's blur closes the list.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(place);
              }}
              className={`min-h-11 cursor-pointer px-4 py-3 ${index === active ? 'bg-brand text-on-brand' : ''}`}
            >
              {place}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
