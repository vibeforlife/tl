import { useEffect, useMemo, useState } from 'react';
import type { Entry, Journey } from '../../types/domain';
import { db } from '../../services/firebase/firestore';
import { personalJournal } from '../../services/firebase/personal';
import type { JournalTarget } from '../personal/PersonalJournal';
import { memoryRows } from './library';

type Page = Awaited<ReturnType<ReturnType<typeof personalJournal>['previews']>>;
type Props = {
  uid: string;
  kind: 'journals' | 'memories';
  open: (target: JournalTarget) => void;
  recent?: boolean;
  term?: string;
  onSearch?: (value: string) => void;
  journeys?: Journey[];
  entries?: Entry[];
  openEntry?: (entry: Entry) => void;
};

export function Collection({ uid, kind, recent, open, term = '', onSearch, journeys = [], entries = [], openEntry }: Props) {
  const store = useMemo(() => personalJournal(db, uid), [uid]);
  const [items, setItems] = useState<Page['items']>([]);
  const [next, setNext] = useState<Page['cursor']>();
  const [cursor, setCursor] = useState<Page['cursor']>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const books = kind === 'journals';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    async function load() {
      const result = await store.previews(kind, recent ? 3 : 25, cursor);
      while (active && !recent && result.cursor) {
        const page = await store.previews(kind, 25, result.cursor);
        result.items.push(...page.items);
        result.cursor = page.cursor;
      }
      return result;
    }
    void load().then(result => {
      if (!active) return;
      setItems(old => cursor ? [...old, ...result.items] : result.items);
      setNext(result.cursor);
    }).catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [store, kind, recent, cursor, retry]);

  const rows = books ? [] : memoryRows(items, entries, term);
  const names = new Map(journeys.map(j => [j.id, j.name]));
  const journals = books ? [...new Map(items.map(item => [item.id, item])).values()]
    .filter(item => item.title.toLowerCase().includes(term.trim().toLowerCase())) : [];
  const title = books ? 'Journals' : recent ? 'Personal Memories' : 'All Memories';

  return <section className="library" aria-label={recent ? 'Recent ' + title : title}>
    <div className="library-heading">
      <div>
        <p className="td-kicker">{books ? 'YOUR COLLECTIONS' : recent ? 'JUST FOR YOU' : 'JOURNEYS + PERSONAL'}</p>
        <h2>{recent && <em>Recent </em>}{title}</h2>
      </div>
      {books && <button className="text-button" onClick={() => open({ book: 'personal' })}>Personal Journal</button>}
    </div>
    {!recent && <input type="search" aria-label={'Search ' + title} placeholder="Search titles…"
      value={term} onChange={e => onSearch?.(e.target.value)} />}
    <div className="library-grid">
      {journals.map(book => <button className="library-book" key={book.id}
        style={{ borderLeftColor: book.colour }} aria-label={'Open Journal ' + book.title}
        onClick={() => open({ book: book.id })}>
        <span>{book.icon || '✦'} &nbsp; {book.id === 'personal' ? 'Default' : 'Private Journal'}</span>
        <strong>{book.title}</strong>
      </button>)}
      {rows.map(row => <button key={row.key} className="library-memory"
        onClick={() => row.entry ? openEntry?.(row.entry) : open({ memory: row.id })}>
        <span><time dateTime={row.date}>{new Date(row.date + 'T12:00:00').toLocaleDateString(undefined,
          { year: 'numeric', month: 'short', day: 'numeric' })}</time>
          {' · '}{row.entry ? names.get(row.entry.journeyId) || 'Journey' : 'Personal'}</span>
        <strong>{row.title}</strong>
      </button>)}
    </div>
    {failed ? <p role="alert">Personal content unavailable. <button className="text-button"
      onClick={() => setRetry(n => n + 1)}>Retry</button></p> :
      loading ? <p role="status">Loading…</p> :
      <>
        {!journals.length && !rows.length && <p>{term ? 'No matching titles.' :
          books ? 'Open Personal Journal or create a Journal of your own.' :
          recent ? 'Your private moments will appear here.' : 'No Memories yet.'}</p>}
        {!recent && next && <button className="text-button" onClick={() => setCursor(next)}>Show more {books ? 'Journals' : 'personal Memories'}</button>}
      </>}
  </section>;
}
