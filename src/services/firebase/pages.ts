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

// Keep the entire result private until the slowest stream finishes. A denial
// invalidates its full stream, including any earlier successful pages.
export async function grantedStreams<T extends { id: string }, U>(
  items: T[], load: (id: string) => Promise<U[]>, verify: (id: string) => Promise<boolean>,
  revoked: ReadonlySet<string>,
) {
  async function authorized<V>(read: () => Promise<V>) {
    try {
      return await read();
    } catch (error) {
      if ((error as {code?: string}).code === 'permission-denied') return null;
      throw error;
    }
  }
  const streams = await inGroups(items, async item => ({
    item, rows: revoked.has(item.id) ? null : await authorized(() => load(item.id)),
  }));
  const verified = await inGroups(streams, async ({ item, rows }) =>
    rows && !revoked.has(item.id) && await authorized(() => verify(item.id)) ? { item, rows } : null);
  return verified.filter(stream => stream !== null).filter(stream => !revoked.has(stream.item.id));
}
