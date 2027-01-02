import { getDocsFromServer, limit, query, startAfter, type Query, type QueryDocumentSnapshot } from 'firebase/firestore';

export async function serverPages<T>(source: Query, project: (item: QueryDocumentSnapshot) => T) {
  const rows: T[] = [];
  let cursor: QueryDocumentSnapshot | undefined;
  do {
    const page = await getDocsFromServer(query(source, ...(cursor ? [startAfter(cursor)] : []), limit(25)));
    rows.push(...page.docs.map(project));
    cursor = page.size === 25 ? page.docs[24] : undefined;
  } while (cursor);
  return rows;
}

export async function inGroups<T, U>(items: T[], read: (item: T) => Promise<U>) {
  const result: U[] = [];
  for (let i = 0; i < items.length; i += 4) {
    result.push(...await Promise.all(items.slice(i, i + 4).map(read)));
  }
  return result;
}
