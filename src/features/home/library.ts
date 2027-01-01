import type { Entry } from '../../types/domain';

export const destinations = ['Home', 'Journeys', 'Journals', 'All Memories', 'People'] as const;
export type Destination = typeof destinations[number];

export function lastSection(uid: string): Destination {
  try {
    const saved = sessionStorage.getItem('travel-lore:section:' + uid);
    return destinations.find(name => name === saved) ?? 'Home';
  } catch {
    return 'Home';
  }
}

export function rememberSection(uid: string, section: Destination) {
  try {
    sessionStorage.setItem('travel-lore:section:' + uid, section);
  } catch {
    // Session storage may be unavailable. Navigation still works in memory.
  }
}

export interface Preview { id: string; title: string; date: string }

// Select display fields explicitly. Never pass the contents of a draft, note,
// or personal details document into Home, Journey stats or search results.
export function preview(id: string, data: Pick<Preview, 'title' | 'date'>): Preview {
  return { id, title: data.title || 'Untitled Memory', date: data.date };
}

export function memoryRows(personal: Preview[], travel: Entry[], search = '') {
  const rows = [
    ...personal.map(m => ({ ...preview(m.id, m), key: 'personal/' + m.id, entry: null })),
    ...travel.map(e => ({ ...preview(e.id, e), key: 'journeys/' + e.journeyId + '/entries/' + e.id, entry: e })),
  ];
  const term = search.trim().toLowerCase();
  return [...new Map(rows.map(row => [row.key, row])).values()]
    .filter(row => row.title.toLowerCase().includes(term))
    .sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key));
}
