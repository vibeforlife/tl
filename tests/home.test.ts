import { describe, expect, it, vi } from 'vitest';
import { lastSection, memoryRows, preview, rememberSection } from '../src/features/home/library';
import type { Entry } from '../src/types/domain';

describe('Home and navigation', () => {
  const privateItem = { id: 'a', title: 'At home', date: '2026-02-10', note: 'secret', draftNote: 'draft', tags: ['secret'] };
  const travel = ['first', 'second'].map(journeyId => ({ id: 'a', journeyId, date: '2026-01-02', title: 'Ferry' } as Entry));

  it('selects only safe personal preview fields and searches titles', () => {
    expect(preview('a', privateItem)).toEqual({ id: 'a', title: 'At home', date: '2026-02-10' });
    expect(memoryRows([privateItem], travel, 'secret')).toEqual([]);
    expect(memoryRows([privateItem], travel, 'HOME')).toHaveLength(1);
  });

  it('deduplicates canonical IDs without conflating legacy entry paths or changing travel data', () => {
    const result = memoryRows([privateItem, privateItem], [...travel, travel[0]]);
    expect(result.map(row => row.key)).toEqual(['personal/a', 'journeys/second/entries/a', 'journeys/first/entries/a']);
    expect(result[0].entry).toBeNull();
    expect(travel).toHaveLength(2);
    expect(memoryRows([], travel)).toHaveLength(2);
    expect(memoryRows([privateItem], [])).toHaveLength(1);
  });

  it('isolates the last section per signed-in user and rejects unknown sections', () => {
    const values = new Map();
    vi.stubGlobal('sessionStorage', { getItem: values.get.bind(values), setItem: values.set.bind(values) });
    try {
      rememberSection('a', 'Journals');
      expect(lastSection('a')).toBe('Journals');
      expect(lastSection('b')).toBe('Home');
      values.set('travel-lore:section:a', 'unknown');
      expect(lastSection('a')).toBe('Home');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
