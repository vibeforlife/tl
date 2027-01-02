import type { Entry, MemoryPerson, Person } from '../../types/domain';
import { initial, personKey, select, travelRow, type Row } from '../discovery/model';

export function peopleStories(entries: Entry[], personal: Row[], profiles: Pick<Person,'id'|'ownerId'|'name'>[]) {
  const names = new Map(profiles.map(p => [p.ownerId + ':' + p.id, p.name]));
  const index = new Map<string, { key:string; label:string; count:number; rows:Row[] }>();
  for (const row of select([...entries.map(travelRow), ...personal], initial)) {
    const seen = new Set<string>();
    for (const ref of row.people) {
      if (!validReference(ref)) continue;
      const key = personKey(ref);
      if (seen.has(key)) continue;
      seen.add(key);
      const group = index.get(key) ?? {key, label:names.get(key) ?? ref.displayName, count:0, rows:[] as Row[]};
      group.rows.push(row);
      group.count++;
      index.set(key, group);
    }
  }
  return index;
}

function validReference(ref: MemoryPerson) {
  return ref && typeof ref.ownerId === 'string' && ref.ownerId && typeof ref.personId === 'string' &&
    ref.personId && typeof ref.displayName === 'string' && ref.displayName.trim();
}
