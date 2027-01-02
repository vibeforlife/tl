import { Discovery } from '../discovery/Discovery';
import { personalRow } from '../discovery/model';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../../services/firebase/firestore';
import { Details, JournalSettings } from './Details';
import { emptyExtras, type Journal, personalJournal, type PersonalMemory } from '../../services/firebase/personal';
import './personal.css';

type Store = ReturnType<typeof personalJournal>;
type Draft = { memory: PersonalMemory; op: string; version: number };
type View = 'journal' | 'all' | 'drafts';

function start(memory?: PersonalMemory): Draft {
  const now = new Date();
  const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return { op: crypto.randomUUID(), version: 0, memory: memory ?? {
    id: crypto.randomUUID(), revision: 0, title: '', story: '', date, note: '', linked: true,
  } };
}

function message(error: unknown) {
  return error instanceof Error && error.name === 'Error' ? error.message :
    'Could not reach your journal. Check your connection and try again.';
}

function Editor({ uid, books, store, draft, finish, setExit }: {
  uid: string; books: Journal[]; store: Store; draft: Draft; finish: (view: View) => void; setExit: (exit: () => void) => void;
}) {
  const [memory, setMemory] = useState(draft.memory);
  const [status, setStatus] = useState(draft.version ? 'Draft saved' : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const extra = memory.extra ?? emptyExtras;
  const locked = useRef(false);
  const version = useRef(draft.version);
  const pending = useRef(Promise.resolve());
  const persisted = useRef(draft.memory);
  const latest = useRef(draft.memory);
  const changed = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const editing = memory.revision > 0;

  // Serialize draft writes so a slower earlier response cannot replace later text.
  function persist(value: PersonalMemory) {
    const task = pending.current.then(async () => {
      if (persisted.current === value) return;
      version.current = await store.writeDraft(value, draft.op, version.current);
      persisted.current = value;
    });
    pending.current = task.catch(() => undefined);
    return task;
  }

  function change(patch: Partial<PersonalMemory>) {
    if (locked.current) return;
    const value = { ...latest.current, ...patch };
    latest.current = value;
    setMemory(value);
    changed.current = true;
    setError('');
    setStatus('Unsaved changes');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void persist(value).then(() => {
        if (!locked.current && latest.current === value) {
          changed.current = false;
          setStatus('Draft saved');
        }
      }).catch(reason => {
        if (locked.current || latest.current !== value) return;
        setStatus('Draft not saved');
        setError(message(reason));
      });
    }, 600);
  }

  async function complete(action: 'save' | 'keep' | 'cancel') {
    if (locked.current) return;
    if (creating) return;
    if (action === 'cancel' && (changed.current || version.current) &&
        !window.confirm('Discard this draft? Saved memories and Private Notes will stay unchanged.')) return;
    locked.current = true;
    setBusy(true);
    setStatus(action === 'cancel' ? 'Discarding…' : 'Saving…');
    setError('');
    window.clearTimeout(timer.current);
    try {
      // The queue drains even after rejection. Only a confirmed snapshot may leave.
      await pending.current;
      const current = latest.current;
      if (action === 'cancel') {
        if (version.current) await store.writeDraft(current, draft.op, version.current, true);
      } else {
        await persist(current);
        if (persisted.current !== latest.current) throw new Error('Changes still pending. Try again.');
        if (action === 'save') await store.save(current, draft.op, version.current);
      }
      changed.current = false;
      finish(action === 'keep' && version.current ? 'drafts' : current.linked ? 'journal' : 'all');
    } catch (reason) {
      setError(message(reason));
      setStatus(persisted.current === latest.current && version.current ? 'Draft retained. Action failed.' : 'Changes not saved');
      locked.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    setExit(() => { void complete('keep'); });
  });
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (changed.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', guard);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('beforeunload', guard);
    };
  }, []);

  return <form onSubmit={event => { event.preventDefault(); void complete('save'); }}>
    <h2 id="pj-title">{editing ? 'Edit Memory' : 'Quick Memory'}</h2>
    <p className="pj-sub">Just for you · {books.filter(b => b.id === 'personal' ? memory.linked : extra.journals.includes(b.id))
      .map(b => b.name).join(' · ') || 'All Memories'}</p>
    <fieldset disabled={busy || creating}>
      <div className="pj-row">
        <label>Title<input value={memory.title} maxLength={180} placeholder="Give this moment a name"
          onChange={event => change({ title: event.target.value })} /></label>
        <label>Date<input required type="date" value={memory.date}
          onChange={event => change({ date: event.target.value })} /></label>
      </div>
      <label>Story<textarea rows={4} maxLength={20000} placeholder="What would you like to remember?"
        value={memory.story} onChange={event => change({ story: event.target.value })} /></label>
      <label>Private Note<textarea rows={2} maxLength={20000} placeholder="Only you can read this"
        value={memory.note} onChange={event => change({ note: event.target.value })} /></label>
      <small>Draft notes stay separate until you save this Memory.</small>
      <label className="pj-check"><input type="checkbox" checked={memory.linked}
        onChange={event => change({ linked: event.target.checked })} /> Include in {books.find(b => b.id === 'personal')?.name ?? 'Personal Journal'}</label>
      <Details uid={uid} books={books} value={extra} pending={setCreating}
        patch={changes => change({ extra: { ...extra, ...changes } })} />
      {!memory.linked && !extra.journals.length && <small>Kept in All Memories, outside your Journal.</small>}
      <div role="status">{status}</div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {error && <button className="text-button" type="button" onClick={() => {
        if (window.confirm('Leave without saving local changes? Existing server drafts will remain.')) finish('drafts');
      }}>Leave without saving</button>}
      <div className="pj-buttons">
        <button className="text-button text-button--quiet" type="button" onClick={() => void complete('cancel')}>Cancel</button>
        <button className="text-button" type="button" onClick={() => void complete('keep')}>Keep draft</button>
        <button className="primary-button">{busy ? 'Saving…' : editing ? 'Save changes' : 'Save Memory'}</button>
      </div>
    </fieldset>
  </form>;
}

function Timeline({ store, view, book, books, edit, focusId }: { books: Journal[]; focusId?: string; book: string; store: Store; view: View; edit: (draft: Draft) => void }) {
  const [entries, setEntries] = useState<Array<{ memory: PersonalMemory }>>([]);
  const [existing, setExisting] = useState<Draft | null>(null);
  const [checking, setChecking] = useState(false);
  const [editError, setEditError] = useState('');
  const lifetime = useRef<AbortSignal | null>(null);

  async function open(memory: PersonalMemory) {
    setChecking(true);
    setEditError('');
    try {
      const result = await store.openEditor(memory.id, view === 'drafts');
      // A late lookup must never replace a new editor opened during navigation.
      if (lifetime.current?.aborted) return;
      if (!result.draft) edit(start(result.memory));
      else if (view === 'drafts') edit(result.draft);
      else setExisting(result.draft);
    } catch (reason) {
      setEditError(message(reason));
    } finally {
      setChecking(false);
    }
  }

  async function discard(item: Draft) {
    setChecking(true);
    setEditError('');
    try {
      await store.writeDraft(item.memory, item.op, item.version, true);
      setExisting(null);
      cursor.current = undefined;
      setEntries([]);
      await load();
    } catch (reason) {
      setEditError(message(reason));
    } finally {
      setChecking(false);
    }
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingLinks, setPendingLinks] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  const cursor = useRef<Awaited<ReturnType<Store['page']>>['cursor']>(undefined);

  async function load(signal = lifetime.current!) {
    setLoading(true);
    setError('');
    try {
      if (focusId) {
        const memory = await store.read(focusId);
        if (!signal?.aborted) setEntries([{ memory }]);
        return;
      }
      const source = book === 'personal' ? true : book;
      if (!cursor.current && view !== 'drafts') {
        const recovery = store.repair().catch(() => true).then(pending => {
          if (!signal?.aborted) setPendingLinks(pending);
        });
        // Personal membership is atomic. Only custom timelines need the index first.
        if (view === 'journal' && book !== 'personal') await recovery;
      }
      const result = view === 'drafts' ? await store.draftPage(cursor.current)
        : await store.discovery(view === 'journal' ? source : false, signal);
      if (signal?.aborted) return;
      if ('incomplete' in result && result.incomplete) setIncomplete(true);
      cursor.current = 'cursor' in result ? result.cursor : undefined;
      const more = 'drafts' in result ? result.drafts : result.items.map(memory => ({ memory }));
      setEntries(old => [...new Map([...old, ...more].map(item => [item.memory.id, item])).values()]);
    } catch (reason) {
      if (!signal.aborted) setError(message(reason));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller.signal;
    void load(controller.signal);
    return () => controller.abort();
    // Timeline is keyed by view and account. Pagination stays local to that instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byId = new Map(entries.map(({memory}) => [memory.id,memory]));
  function article(m: PersonalMemory) {
    const day = new Date(m.date + 'T12:00:00');
    return <article key={m.id}>
      <time dateTime={m.date}>{day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
      <div>
        <h3>{m.title || (m.note && (focusId || view === 'drafts') ? 'Private Note' : 'Untitled Memory')}</h3>
        {m.story && <p>{m.story}</p>}
        {m.extra && <small className="pj-meta">{[
          m.extra.favourite && '★ Favourite', m.extra.milestone && 'Milestone',
          m.extra.mood && 'Mood ' + m.extra.mood + '/5', m.extra.tags,
          ...m.extra.peopleRefs.map(p => p.displayName), m.extra.location?.name,
          m.extra.manualCountry?.countryName || m.extra.location?.countryName,
        ].filter(Boolean).join(' · ')}</small>}
        {m.note && <small>{view === 'drafts' ? 'Draft Private Note' : 'Private Note'} · Only you</small>}
      </div>
      <button className="text-button" disabled={checking || loading || !!existing} onClick={() => void open(m)}>{view === 'drafts' ? 'Resume' : 'Edit'}</button>
    </article>;
  }

  return <>
    <p className="pj-sub">{focusId ? 'Only you can see this Memory.' : view === 'drafts' ? 'Resume an unfinished Memory or edit.' :
      view === 'all' ? 'All your personal Memories, including those outside the Journal.' : 'Your private timeline'}</p>
    {(pendingLinks || incomplete) && <p role="status">Some Journal links still need recovery.{' '}
      <button className="text-button" disabled={loading || checking} onClick={() => {
        cursor.current = undefined;
        setIncomplete(false);
        setEntries([]);
        void load();
      }}>Retry links</button>
    </p>}
    {editError && <p role="alert">{editError}</p>}
    {existing && <section>
      <p>A draft already exists for this Memory. Discarding it leaves the saved Memory and Private Note unchanged.</p>
      <div className="pj-buttons">
        <button className="text-button" disabled={checking} onClick={() => setExisting(null)}>Back</button>
        <button className="text-button" disabled={checking} onClick={() => void discard(existing)}>Discard draft</button>
        <button className="primary-button" disabled={checking} onClick={() => edit(existing)}>Resume</button>
      </div>
    </section>}
    {focusId || view === 'drafts' ? <div className="pj-list">{entries.map(({memory}) => article(memory))}</div> :
      !!entries.length && <Discovery rows={entries.map(({memory}) => personalRow(memory))} books={books}
        title="Journal Memories" open={row => void open(byId.get(row.id)!)} render={row => article(byId.get(row.id)!)} />}
    {loading ? <p role="status">Opening…</p> : error ?
      <p role="alert">{error} <button className="text-button" onClick={() => void load()}>Retry</button></p> :
      !entries.length && !cursor.current && !incomplete ? <p className="pj-empty">{view === 'drafts' ? 'No drafts to resume.' : 'Your next Memory starts here.'}</p> :
      cursor.current && <button className="text-button" onClick={() => void load()}>Show more</button>}
  </>;
}

export type JournalTarget = { quick: true } | { create: true } | { book: string } | { memory: string };

export function JournalDialog({ uid, target, close }: { uid: string; target: JournalTarget; close: () => void }) {
  const [focusId, setFocusId] = useState('memory' in target ? target.memory : undefined);
  const store = useMemo(() => personalJournal(db, uid), [uid]);
  const dialog = useRef<HTMLDialogElement>(null);
  const exit = useRef<() => void>(close);
  const [draft, setDraft] = useState<Draft | null>(() => 'quick' in target ? start() : null);
  const [view, setView] = useState<View>(focusId ? 'all' : 'journal');
  const [books, setBooks] = useState<Journal[]>([]);
  const [selected, setSelected] = useState('book' in target ? target.book : 'personal');
  const [settings, setSettings] = useState<'new' | 'edit' | null>('create' in target ? 'new' : null);
  const book = books.find(b => b.id === selected);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    void store.initialize().then(store.journals).then(items => { setBooks(items); setReady(true); }).catch(reason => setError(message(reason)));
    return () => element.close();
  }, [store]);
  useEffect(() => { dialog.current?.scrollTo(0, 0); }, [draft, view, settings, selected]);

  return createPortal(<dialog ref={dialog} className="pj" aria-labelledby="pj-title"
    onCancel={event => { event.preventDefault(); if (draft && ready) exit.current(); else close(); }}>
    <header><span className="eyebrow">TRAVEL LORE</span>
      <button className="text-button" onClick={() => draft && ready ? exit.current() : close()}>
        {draft && ready ? 'Back to journal' : 'Close'}
      </button>
    </header>
    {!ready ? <p id="pj-title" role="status">{error || 'Opening your journal…'}</p> :
      settings ? <JournalSettings current={settings === 'edit' ? book : undefined} close={() => setSettings(null)}
        save={async item => {
          await store.putJournal(item);
          setBooks(await store.journals());
          setSelected(item.id);
          setSettings(null);
        }} /> :
      draft ? <Editor uid={uid} books={books} store={store} draft={draft} setExit={fn => { exit.current = fn; }}
        finish={next => { setFocusId(undefined); setSelected('personal'); setView(next); setDraft(null); }} /> :
        <>
          <h2 id="pj-title">{focusId ? 'Personal Memory' : view === 'all' ? 'All Memories' : view === 'drafts' ? 'Drafts' : book?.name}</h2>
          <nav aria-label="Personal memories">
            {(['journal', 'all', 'drafts'] as const).map(key =>
              <button key={key} aria-pressed={view === key} onClick={() => { setFocusId(undefined); setView(key); }}>
                {{ journal: 'Journal', all: 'All Memories', drafts: 'Drafts' }[key]}
              </button>)}
          </nav>
          {view === 'journal' && book && <div className="pj-picker" style={{ borderLeftColor: book.colour }}>
            <select aria-label="Current Journal" value={selected} onChange={e => setSelected(e.target.value)}>
              {books.map(b => <option key={b.id} value={b.id}>{b.icon} {b.name}{b.state === 'archived' && ' · Archived'}</option>)}
            </select>
            <button className="text-button" onClick={() => setSettings('edit')}>Settings</button>
            <button className="text-button" onClick={() => setSettings('new')}>New Journal</button>
            {book.description && <small>{book.description}</small>}
          </div>}
          <button className="primary-button" onClick={() => {
            const fresh = start();
            if (view === 'journal' && selected !== 'personal' && book?.state === 'active') {
              fresh.memory.extra = { ...emptyExtras, journals: [selected] };
            }
            setDraft(fresh);
          }}>＋ Quick Memory</button>
          <Timeline books={books} focusId={focusId} book={selected} key={view + selected + focusId} store={store} view={view} edit={setDraft} />
        </>}
  </dialog>, document.body);
}
