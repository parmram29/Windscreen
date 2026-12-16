import { grenadaDate, type FareDay } from '@windscreen/domain';

/**
 * Today's fare day in Grenada. Public holidays are not in the feed yet, so only the Sunday
 * surcharge is applied automatically.
 */
export function fareDay(now: Date): FareDay {
  return { date: grenadaDate(now), isPublicHoliday: false };
}
