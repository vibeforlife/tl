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

export interface MemoryInput {
  title: string;
  date: string;
  story: string;
  note: string;
  linked: boolean;
}
export interface PersonalMemory extends MemoryInput {
  id: string;
  revision: number;
}

export function personalJournal(db: Firestore, uid: string) {
  const user = doc(db, 'users', uid);
  const journal = doc(user, 'journals', 'personal');
  const links = collection(journal, 'links');
  const paths = (id: string) => ({
    body: doc(db, 'memories', id),
    route: doc(db, 'memoryRoutes', id),
    note: doc(user, 'privateNotes', 'memory', 'items', id),
    link: doc(links, id),
  });

  function initialize() {
    return runTransaction(db, async tx => {
      if (!(await tx.get(journal)).exists()) {
        tx.set(journal, {
          name: 'Personal Journal', ownerId: uid, state: 'active', revision: 1,
          createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
      }
    });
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

  async function readMemory(tx: Transaction, id: string): Promise<PersonalMemory> {
    const refs = paths(id);
    const [body, note, route] = await Promise.all([tx.get(refs.body), tx.get(refs.note), tx.get(refs.route)]);
    if (!body.exists() || !note.exists() || !route.exists() ||
        body.get('revision') !== route.get('revision') || body.get('revision') !== note.get('revision')) {
      throw new Error('This memory is unavailable.');
    }
    return {
      id, revision: body.get('revision'), title: body.get('title'), date: body.get('date'),
      story: body.get('story'), linked: route.get('linkCount') === 1, note: note.get('text'),
    };
  }

  function read(id: string) {
    return runTransaction(db, tx => readMemory(tx, id));
  }

  async function page(linked: boolean, cursor?: QueryDocumentSnapshot) {
    const source = linked ? links : query(collection(db, 'memories'),
      where('authorId', '==', uid), where('state', '==', 'active'),
      where('journeyId', '==', null), where('schemaVersion', '==', 1));
    const result = await getDocsFromServer(query(source, orderBy('date', 'desc'),
      ...(cursor ? [startAfter(cursor)] : []), limit(25)));
    const items = await Promise.all(result.docs.map(async snapshot => {
      const memory = await read(snapshot.id);
      if (linked && (!memory.linked || memory.revision !== snapshot.get('memoryRevision'))) {
        throw new Error('The journal changed. Refresh to see the latest entries.');
      }
      return memory;
    }));
    return { items, cursor: result.size === 25 ? result.docs[24] : undefined };
  }

  const drafts = collection(user, 'drafts');
  const conflict = 'This draft changed elsewhere. Reopen the journal to resume the latest version.';

  function decodeDraft(snapshot: QueryDocumentSnapshot) {
    const { title, story, date, linked, draftNote, baseRevision, revision, operationId } = snapshot.data();
    return {
      memory: { id: snapshot.id, title, story, date, linked, note: draftNote, revision: baseRevision },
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
      tx.set(ref, { title, story, date, linked, draftNote: note, baseRevision: revision,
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
            (await tx.get(refs.route)).get('linkCount') === Number(linked)) return revision;
        throw new Error('This save has changed. Reload before retrying.');
      }
      if (recover) throw recover.error;
      if (base && body?.get('revision') !== base) {
        throw new Error('This memory changed elsewhere. Reload before editing again.');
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
      tx.set(refs.body, { ...step, createdAt, authorId: uid, schemaVersion: 1, state: 'active',
        journeyId: null, title, story, date, lastOperationId: op });
      tx.set(refs.route, { ...step, authorId: uid, state: 'active', source: 'personal', epoch: 1,
        linkCount: Number(linked), linkRevision: revision, lastOperationId: op });
      tx.set(receipt, { action: 'save', memoryId: id, resultingRevision: revision, epoch: 1, committedAt: now });
      tx.set(refs.note, { ...step, createdAt, text: note });
      if (linked) {
        tx.set(refs.link, { memoryId: id, memoryRevision: revision, date, linkedAt: oldLink?.get('linkedAt') ?? now });
      } else if (oldLink?.exists()) tx.delete(refs.link);
      if (pending.exists()) tx.delete(draft);
      return revision;
    });
    try {
      return await commit();
    } catch (error) {
      // A competing commit may consume the draft and receipt between reads.
      // Reconcile only against the receipt and exact committed values, never rewrite.
      return commit({ error });
    }
  }

  return { initialize, journals, putJournal, read, page, save, openEditor, draftPage, writeDraft };
}
