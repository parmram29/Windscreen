/**
 * Normalises a Grenadian place name so that spellings riders and map services use agree:
 * "St. George's", "Saint Georges" and "st georges" all become "st georges";
 * "Mt. Moritz" and "Mount Moritz" both become "mount moritz"; "LaDigue" and "La Digue" match.
 */
export function normalisePlaceName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\b(La|Le)(?=[A-Z])/g, '$1 ')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/\bsaint\b/g, 'st')
    .replace(/\bmt\b/g, 'mount')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** True when two names refer to the same place after normalisation. */
export function samePlace(a: string, b: string): boolean {
  return normalisePlaceName(a) === normalisePlaceName(b);
}
