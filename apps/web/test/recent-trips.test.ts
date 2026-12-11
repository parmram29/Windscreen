import { describe, expect, it } from 'vitest';
import { addRecent, parseRecent } from '../src/lib/recent-trips.ts';

describe('addRecent', () => {
  it('puts the newest first, removes a repeat and keeps four', () => {
    let list = addRecent([], { from: 'A', to: 'B' });
    list = addRecent(list, { from: null, to: 'C' });
    list = addRecent(list, { from: 'A', to: 'B' });
    expect(list).toEqual([
      { from: 'A', to: 'B' },
      { from: null, to: 'C' },
    ]);
    for (const to of ['1', '2', '3', '4', '5']) list = addRecent(list, { from: null, to });
    expect(list).toHaveLength(4);
    expect(list[0]?.to).toBe('5');
  });
});

describe('parseRecent', () => {
  it('reads what was saved and ignores damaged data', () => {
    expect(parseRecent('[{"from":"A","to":"B"},{"to":"C"}]')).toEqual([
      { from: 'A', to: 'B' },
      { from: null, to: 'C' },
    ]);
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent('not json')).toEqual([]);
    expect(parseRecent('{"to":"x"}')).toEqual([]);
    expect(parseRecent('[1,null,{"to":""},{"from":3,"to":"D"}]')).toEqual([
      { from: null, to: 'D' },
    ]);
  });
});
