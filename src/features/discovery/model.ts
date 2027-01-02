import type { Entry, EntryLocation, MemoryPerson } from '../../types/domain';
import type { PersonalMemory } from '../../services/firebase/personal';

export type Row = {
  id: string; key: string; title: string; date: string; story: string; edited: number;
  travel?: Entry; journals: string[]; location?: EntryLocation; country?: string;
  tags: string[]; people: MemoryPerson[]; mood?: number | null; favourite?: boolean; milestone?: boolean;
};

function country(manual?: {countryName: string; countryCode: string} | null, place?: EntryLocation) {
  const value = manual ?? (place?.countrySource === 'mapbox-search-box' ? place : undefined);
  return /^[A-Z]{2}$/.test(value?.countryCode ?? '') ? value?.countryName : undefined;
}

export function travelRow(e: Entry): Row {
  return { key: 'journeys/' + e.journeyId + '/entries/' + e.id, id: e.id, title: e.title,
    date: e.date, story: e.story, travel: e, journals: [], edited: e.updatedAt?.toMillis?.() ?? 0,
    tags: e.tags, people: e.peopleRefs, location: e.location,
    country: country(e.manualCountry?.source === 'manual' ? e.manualCountry : null, e.location) };
}

export function personalRow(m: PersonalMemory): Row {
  const x = m.extra;
  return { key: 'memories/' + m.id, id: m.id, title: m.title || 'Untitled Memory', date: m.date,
    edited: m.edited ?? 0, story: m.story, location: x?.location ?? undefined,
    country: country(x?.manualCountry, x?.location ?? undefined),
    journals: [...(m.linked ? ['personal'] : []), ...x?.journals ?? []],
    people: x?.peopleRefs ?? [], tags: x?.tags.split(',').map(t => t.trim()).filter(Boolean) ?? [],
    mood: x?.mood, favourite: x?.favourite, milestone: x?.milestone };
}

export const facets = ['Journey','Journal','Country','People','Tags','Mood','Photo','Favourite','Milestone','Source'] as const;
type Facet = typeof facets[number];
export type Filters = { term: string; from: string; to: string; sort: string; picks: Partial<Record<Facet, string[]>> };
export const initial: Filters = { term: '', from: '', to: '', sort: 'Newest first', picks: {} };
export const personKey = (p: MemoryPerson) => p.ownerId + ':' + p.personId;

export function values(r: Row): Record<Facet, string[]> {
  const j = r.travel?.journeyId;
  return {
    Journey: j ? [j] : [], Journal: r.journals, Country: r.country ? [r.country] : [],
    People: r.people.map(personKey), Tags: r.tags, Mood: r.mood ? [String(r.mood)] : [],
    Photo: [r.travel?.photo?.url ? 'With photo' : 'Without photo'],
    Favourite: [r.favourite ? 'Yes' : 'No'], Milestone: [r.milestone ? 'Yes' : 'No'],
    Source: [j ? r.journals.length ? 'Both' : 'Journey' : 'Journal'],
  };
}

export function matches(term: string, ...parts: (string | undefined)[]) {
  const query = term.trim().toLowerCase();
  return !query || parts.some(part => part?.toLowerCase().includes(query));
}

export function select(rows: Row[], f: Filters) {
  return [...new Map(rows.map(r => [r.key, r])).values()].filter(r => {
    if ((f.from && r.date < f.from) || (f.to && r.date > f.to)) return false;
    const options = values(r);
    return facets.every(k => !f.picks[k]?.length || f.picks[k]?.some(v => options[k].includes(v))) &&
      matches(f.term, r.title, r.story, r.travel?.highlight, r.location?.name, r.location?.address,
        r.country, ...r.tags, ...r.people.map(p => p.displayName));
  }).sort((a,b) => (f.sort === 'Recently edited' && b.edited - a.edited) ||
    (f.sort === 'Oldest first' ? 1 : -1) * a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

export function located(row: Row) {
  return Number.isFinite(row.location?.latitude) && Number.isFinite(row.location?.longitude);
}
export const defaults = { filters: initial, view: 'Timeline' };
export type Settings = typeof defaults;

export type CollectionInfo<T> = {
  item: T; id: string; title: string; description: string;
  date: number; edited: number; rows: Row[];
};

export function selectCollections<T>(collections: CollectionInfo<T>[], filters: Filters): T[] {
  const constrained = filters.from || filters.to || Object.values(filters.picks).some(p => p.length);
  return collections.filter(c => {
    const header = matches(filters.term, c.title, c.description);
    if (header && !constrained) return true;
    // One associated Memory must satisfy every active attribute and any
    // search term not already matched by the collection header.
    return select(c.rows, header ? {...filters, term:''} : filters).length > 0;
  }).sort((a,b) => (filters.sort === 'Recently edited' ? b.edited - a.edited :
    filters.sort === 'Oldest first' ? a.date - b.date : b.date - a.date) ||
    a.id.localeCompare(b.id)).map(c => c.item);
}
