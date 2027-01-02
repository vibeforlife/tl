import {
  collection, doc, getDocsFromServer, limit, orderBy, query, runTransaction,
  serverTimestamp, startAfter, where,
  type Firestore, type Transaction, type QueryDocumentSnapshot,
} from 'firebase/firestore';

export interface Journal {
  id: string;
  name: string;
  description: string;
  colour: string;
  icon: string;
  state: 'active' | 'archived';
  revision: number;
}

export interface Extras {
  journals: string[];
  mood: number | null;
  favourite: boolean;
  milestone: boolean;
  tags: string;
  peopleRefs: { ownerId: string; personId: string; displayName: string }[];
  location: { name: string; latitude: number; longitude: number; mapboxPlaceId: string;
    countrySource?: 'mapbox-search-box'; countryCode?: string; countryName?: string } | null;
  manualCountry: { countryCode: string; countryName: string } | null;
}

export const emptyExtras: Extras = {
  journals: [], mood: null, tags: '', favourite: false, milestone: false,
  peopleRefs: [], location: null, manualCountry: null,
};

function fields(value: Extras = emptyExtras) {
  const { journals, mood, favourite, milestone, tags } = value;
  const privateTags = [...new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean))];
  if (privateTags.length > 8) throw new Error('Choose up to eight private tags.');
  return { selectedJournalIds: journals, mood, favourite, milestone, privateTags };
}

function same(a: unknown, b: unknown) {
  // Compare persisted fields in a stable order, excluding server timestamps and revision metadata.
  const keys = ['ownerId','personId','displayName','latitude','longitude','name','mapboxPlaceId',
    'countrySource','countryCode','countryName','selectedJournalIds','mood','favourite','milestone','privateTags'];
  return JSON.stringify(a, keys) === JSON.stringify(b, keys);
}

export interface MemoryInput {
  extra?: Extras;
  title: string;
  date: string;
  story: string;
  note: string;
  linked: boolean;
}
export interface PersonalMemory extends MemoryInput {
  edited?: number;
  id: string;
  revision: number;
}

class InconsistentMemory extends Error {}

export function personalJournal(db: Firestore, uid: string) {
  const user = doc(db, 'users', uid);
  const journal = doc(user, 'journals', 'personal');
  const links = collection(journal, 'links');
  const paths = (id: string) => ({
    details: doc(user, 'memoryDetails', id),
    body: doc(db, 'memories', id),
    route: doc(db, 'memoryRoutes', id),
    note: doc(user, 'privateNotes', 'memory', 'items', id),
    link: doc(links, id),
  });

  async function initialize() {
    await runTransaction(db, async tx => {
      if (!(await tx.get(journal)).exists()) {
        tx.set(journal, {
          name: 'Personal Journal', description: '', icon: '', colour: '#40c7bd', ownerId: uid, state: 'active', revision: 1,
          createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
      }
    }).catch(async error => {
      // Two tabs may both see the default Journal missing before the first commit.
      if (!(await runTransaction(db, tx => tx.get(journal))).exists()) throw error;
    });
  }

  // The body commit records the intended set. Publish one link per transaction,
  // including refreshed dates, then acknowledge that revision. Replays are safe.
  async function reconcile(id: string, revision: number) {
    const refs = paths(id);
    const state = await runTransaction(db, async tx => {
      const details = await tx.get(refs.details);
      const route = await tx.get(refs.route);
      const body = await tx.get(refs.body);
      if ([details, route, body].some(item => item.get('revision') !== revision)) {
        throw new InconsistentMemory('Journal links still need recovery.');
      }
      if (!details.get('pending')) return null;
      const current: string[] = route.get('customIds') ?? [];
      const desired: string[] = details.get('selectedJournalIds');
      return { desired, keys: [...new Set([...current, ...desired])] };
    });
    if (!state) return;
    for (const key of state.keys) {
      await runTransaction(db, async tx => {
        const route = await tx.get(refs.route);
        if (route.get('revision') !== revision) throw new InconsistentMemory('Memory changed during recovery.');
        const ref = doc(user, 'journals', key, 'links', id);
        const link = await tx.get(ref);
        const include = state.desired.includes(key);
        if (!include && !link.exists()) return;
        if (include && link.get('memoryRevision') === revision) return;
        if (include) {
          const body = await tx.get(refs.body);
          tx.set(ref, { memoryId: id, memoryRevision: revision, date: body.get('date'),
            linkedAt: link.get('linkedAt') ?? serverTimestamp() });
        } else tx.delete(ref);
        if (include !== link.exists()) {
          const ids: string[] = route.get('customIds');
          tx.update(refs.route, {
            customIds: include ? [...ids, key] : ids.filter(k => k !== key),
            linkCount: route.get('linkCount') + (include ? 1 : -1),
            linkRevision: route.get('linkRevision') + 1, lastLinkJournalId: key, updatedAt: serverTimestamp(),
          });
        }
      });
    }
    await runTransaction(db, async tx => {
      const details = await tx.get(refs.details);
      const route = await tx.get(refs.route);
      const body = await tx.get(refs.body);
      if ([details, route, body].some(item => item.get('revision') !== revision)) {
        throw new InconsistentMemory('Memory changed during recovery.');
      }
      // Rules also verify the exact set and every published link revision.
      if (details.get('pending')) tx.update(refs.details, { pending: false });
    });
  }

  // Keep the cursor scoped to this account. Each request visits at most one
  // nonempty page, even when none of its records can advance.
  let checkpoint: QueryDocumentSnapshot | undefined;
  let inFlight: Promise<boolean> | undefined;
  async function repairPage() {
    const pending = query(collection(user, 'memoryDetails'), where('pending', '==', true));
    const first = () => getDocsFromServer(query(pending, limit(25)));
    let batch = checkpoint ? await getDocsFromServer(query(pending, startAfter(checkpoint), limit(25))) : await first();
    if (checkpoint && batch.empty) batch = await first();
    checkpoint = batch.size === 25 ? batch.docs[24] : undefined;
    for (const item of batch.docs) {
      try {
        await reconcile(item.id, item.get('revision'));
      } catch (error) {
        // A stale or inaccessible record must not starve the rest of the page.
        if (error instanceof InconsistentMemory || (error as { code?: string })?.code === 'permission-denied') continue;
        throw error;
      }
    }
    return !batch.empty && !(await getDocsFromServer(query(pending, limit(1)))).empty;
  }

  function repair() {
    inFlight ??= repairPage().finally(() => { inFlight = undefined; });
    return inFlight;
  }

  async function journals() {
    const result: Journal[] = [];
    let cursor: QueryDocumentSnapshot | undefined;
    do {
      const batch = await getDocsFromServer(query(collection(user, 'journals'), orderBy('updatedAt', 'desc'),
        ...(cursor ? [startAfter(cursor)] : []), limit(25)));
      for (const item of batch.docs) {
        result.push({ description: '', icon: '', colour: '#40c7bd', ...item.data(), id: item.id } as Journal);
      }
      cursor = batch.size === 25 ? batch.docs[24] : undefined;
    } while (cursor);
    return result;
  }

  async function putJournal(item: Journal) {
    const ref = doc(user, 'journals', item.id);
    const name = item.name.trim();
    if (!name) throw new Error('Choose a journal name.');
    await runTransaction(db, async tx => {
      const old = await tx.get(ref);
      if ((old.get('revision') ?? 0) !== item.revision) throw new Error('Journal changed. Reopen to refresh.');
      tx.set(ref, { name, ownerId: uid, description: item.description, colour: item.colour, icon: item.icon,
        state: item.state, revision: item.revision + 1, createdAt: old.get('createdAt') ?? serverTimestamp(),
        updatedAt: serverTimestamp() });
    });
  }

  async function readMemory(tx: Transaction, id: string, discover = false): Promise<PersonalMemory> {
    const refs = paths(id);
    const [body, note, route, details] = await Promise.all([
      tx.get(refs.body), discover ? undefined : tx.get(refs.note), tx.get(refs.route), tx.get(refs.details),
    ]);
    if (!body.exists() || (!discover && !note?.exists()) || !route.exists() ||
        body.get('revision') !== route.get('revision') || (note && body.get('revision') !== note.get('revision')) ||
        (details.exists() && details.get('revision') !== body.get('revision'))) {
      throw new InconsistentMemory('This memory is unavailable.');
    }
    const manual = body.get('manualCountry');
    const extra: Extras = details.exists() ? {
      journals: details.get('selectedJournalIds'), mood: details.get('mood'), tags: (details.get('privateTags') ?? []).join(', '),
      favourite: details.get('favourite'), milestone: details.get('milestone'),
      peopleRefs: body.get('peopleRefs') ?? [], location: body.get('location'),
      manualCountry: manual ? { countryName: manual.countryName, countryCode: manual.countryCode } : null,
    } : emptyExtras;
    return {
      ...(JSON.stringify(extra) === JSON.stringify(emptyExtras) ? {} : { extra }),
      id, revision: body.get('revision'), title: body.get('title'), date: body.get('date'),
      story: body.get('story'), linked: route.get('linkCount') > (route.get('customIds') ?? []).length, note: note?.get('text') ?? '',
      ...(discover ? { edited: body.get('updatedAt')?.toMillis() ?? 0 } : {}),
    };
  }

  function read(id: string) {
    return runTransaction(db, tx => readMemory(tx, id));
  }

  const ownMemories = () => query(collection(db, 'memories'),
    where('authorId', '==', uid), where('state', '==', 'active'),
    where('journeyId', '==', null), where('schemaVersion', '==', 1));

  // Home reads only personal bodies and Journal headers. No initialization,
  // note lookup or membership fan-out for travel-only accounts.
  async function previews(kind: 'journals' | 'memories', count: 3 | 25, cursor?: QueryDocumentSnapshot) {
    const books = kind === 'journals';
    const source = books ? query(collection(user, 'journals'), where('state', '==', 'active')) : ownMemories();
    const result = await getDocsFromServer(query(source, orderBy(books ? 'updatedAt' : 'date', 'desc'),
      ...(cursor ? [startAfter(cursor)] : []), limit(count)));
    const items = result.docs.map(item => ({
      id: item.id, title: String(item.get(books ? 'name' : 'title') || ''),
      description: books && count === 25 ? String(item.get('description') ?? '') : '',
      created: books ? item.get('createdAt')?.toMillis() ?? 0 : 0,
      edited: books ? item.get('updatedAt')?.toMillis() ?? 0 : 0,
      date: books ? '' : String(item.get('date')), icon: books ? String(item.get('icon') || '') : '',
      colour: books ? String(item.get('colour') || '#69c9bd') : '',
    }));
    return { items, cursor: result.size === count ? result.docs[count - 1] : undefined };
  }

  async function page(linked: boolean | string, cursor?: QueryDocumentSnapshot, discover = false) {
    const source = typeof linked === 'string' ? collection(user, 'journals', linked, 'links') : linked ? links : ownMemories();
    const result = await getDocsFromServer(query(source, orderBy('date', 'desc'),
      ...(cursor ? [startAfter(cursor)] : []), limit(25)));
    const rows = await Promise.all(result.docs.map(async snapshot => {
      const memory = await runTransaction(db, tx => readMemory(tx, snapshot.id, discover)).catch(error => {
        if (error instanceof InconsistentMemory) return null;
        throw error;
      });
      if (!memory) return null;
      if (linked && (!(typeof linked === 'string' ? memory.extra?.journals.includes(linked) : memory.linked) || memory.revision !== snapshot.get('memoryRevision'))) {
        return null;
      }
      return memory;
    }));
    const items = rows.filter(row => row !== null);
    return { items, incomplete: items.length !== rows.length, cursor: result.size === 25 ? result.docs[24] : undefined };
  }

  async function discovery(linked: boolean | string, signal: AbortSignal) {
    const items = new Map<string, PersonalMemory>();
    let cursor: QueryDocumentSnapshot | undefined;
    let incomplete = false;
    do {
      signal.throwIfAborted();
      const batch = await page(linked, cursor, true);
      incomplete ||= batch.incomplete;
      for (const memory of batch.items) items.set(memory.id, memory);
      cursor = batch.cursor;
    } while (cursor);
    signal.throwIfAborted();
    return { items: [...items.values()], incomplete };
  }

  const drafts = collection(user, 'drafts');
  const conflict = 'This draft changed elsewhere. Reopen the journal to resume the latest version.';

  function decodeDraft(snapshot: QueryDocumentSnapshot) {
    const { title, story, date, linked, draftNote, baseRevision, revision, operationId } = snapshot.data();
    return {
      memory: { ...(snapshot.get('extra') ? { extra: snapshot.get('extra') } : {}), id: snapshot.id, title, story, date, linked, note: draftNote, revision: baseRevision },
      version: revision as number, op: operationId as string,
    };
  }

  function openEditor(id: string, draftOnly: boolean) {
    return runTransaction(db, async tx => {
      const snapshot = await tx.get(doc(drafts, id));
      if (snapshot.exists()) return { draft: decodeDraft(snapshot) };
      if (draftOnly) throw new Error('Draft no longer available. Reopen Drafts.');
      return { memory: await readMemory(tx, id) };
    });
  }

  async function draftPage(cursor?: QueryDocumentSnapshot) {
    const result = await getDocsFromServer(query(drafts, orderBy('updatedAt', 'desc'),
      ...(cursor ? [startAfter(cursor)] : []), limit(25)));
    return {
      drafts: result.docs.map(decodeDraft),
      cursor: result.size === 25 ? result.docs[24] : undefined,
    };
  }

  async function writeDraft(input: PersonalMemory, op: string, version: number, discard = false) {
    const ref = doc(drafts, input.id);
    return runTransaction(db, async tx => {
      const existing = await tx.get(ref);
      if (existing.exists() ? existing.get('revision') !== version || existing.get('operationId') !== op : version !== 0) {
        throw new Error(conflict);
      }
      if (discard) {
        if (existing.exists()) tx.delete(ref);
        return 0;
      }
      const { title, story, date, note, linked, revision } = input;
      tx.set(ref, { extra: input.extra ?? null, title, story, date, linked, draftNote: note, baseRevision: revision,
        operationId: op, revision: version + 1, updatedAt: serverTimestamp() });
      return version + 1;
    });
  }

  async function save(input: PersonalMemory, op: string, draftVersion = 0) {
    const { id, revision: base, date, linked, note, title, story } = input;
    if (![title, story, note].some(value => value.trim())) throw new Error('Add a title, story or private note.');
    if (!date || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
      throw new Error('Choose a valid date.');
    }
    const refs = paths(id);
    const extra = input.extra ?? emptyExtras;
    const receipt = doc(user, 'operations', op);
    const revision = base + 1;
    const commit = (recover?: { error: unknown }) => runTransaction(db, async tx => {
      const prior = await tx.get(receipt);
      const body = base || prior.exists() ? await tx.get(refs.body) : undefined;
      if (prior.exists()) {
        // Compare the actual committed fields. A caller-supplied digest proves nothing.
        if (prior.get('memoryId') === id && prior.get('resultingRevision') === revision &&
            body?.get('lastOperationId') === op && body.get('title') === title &&
            body.get('story') === story && body.get('date') === date &&
            (await tx.get(refs.note)).get('text') === note &&
            same(body.get('location'), extra.location) && same(body.get('peopleRefs'), extra.peopleRefs) &&
            same(body.get('manualCountry'), extra.manualCountry) &&
            same((await tx.get(refs.details)).data(), fields(extra)) &&
            (await tx.get(refs.link)).exists() === linked) return revision;
        throw new Error('This save has changed. Reload before retrying.');
      }
      if (recover) throw recover.error;
      if (base && body?.get('revision') !== base) {
        throw new Error('This memory changed elsewhere. Reload before editing again.');
      }
      const route = base ? await tx.get(refs.route) : undefined;
      const customIds: string[] = route?.get('customIds') ?? [];
      for (const key of extra.journals) {
        if (!customIds.includes(key) && (await tx.get(doc(user, 'journals', key))).get('state') !== 'active') {
          throw new Error('Remove archived journals from new selections.');
        }
      }
      const oldLink = base ? await tx.get(refs.link) : undefined;
      const draft = doc(drafts, id);
      const pending = await tx.get(draft);
      if (pending.exists()) {
        if (pending.get('operationId') !== op || pending.get('revision') !== draftVersion) throw new Error(conflict);

      } else if (draftVersion) throw new Error(conflict);
      const now = serverTimestamp();
      const step = { revision, updatedAt: now };
      const createdAt = body?.get('createdAt') ?? now;
      const old = body?.get('manualCountry');
      const manualCountry = extra.manualCountry && (same(old, extra.manualCountry) ? old :
        { ...extra.manualCountry, source: 'manual', assignedBy: uid, assignedAt: now });
      tx.set(refs.details, { ...fields(extra), revision, pending: Boolean(customIds.length || extra.journals.length) });
      tx.set(refs.body, { peopleRefs: extra.peopleRefs, location: extra.location, manualCountry, ...step, createdAt, authorId: uid, schemaVersion: 1, state: 'active',
        journeyId: null, title, story, date, lastOperationId: op });
      tx.set(refs.route, { ...step, authorId: uid, state: 'active', source: 'personal', epoch: 1,
        customIds, linkCount: customIds.length + Number(linked), linkRevision: (route?.get('linkRevision') ?? 0) + 1, lastOperationId: op });
      tx.set(receipt, { action: 'save', memoryId: id, resultingRevision: revision, epoch: 1, committedAt: now });
      tx.set(refs.note, { ...step, createdAt, text: note });
      if (linked) {
        tx.set(refs.link, { memoryId: id, memoryRevision: revision, date, linkedAt: oldLink?.get('linkedAt') ?? now });
      } else if (oldLink?.exists()) tx.delete(refs.link);
      if (pending.exists()) tx.delete(draft);
      return revision;
    });
    try {
      await commit();
    } catch (error) {
      // A competing commit may consume the draft and receipt between reads.
      // Reconcile only against the receipt and exact committed values, never rewrite.
      await commit({ error });
    }
    await reconcile(id, revision);
    return revision;
  }

  return { initialize, discovery, previews, repair, journals, putJournal, read, page, save, openEditor, draftPage, writeDraft };
}
