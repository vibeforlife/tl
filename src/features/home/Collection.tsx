import { CollectionControls } from '../discovery/Discovery';
import { initial, personalRow, selectCollections, type Filters, type Row } from '../discovery/model';
import { inGroups } from '../../services/firebase/pages';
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
  filters?: Filters;
  change?: (value: Filters) => void;
  journeys?: Journey[];
  entries?: Entry[];
  openEntry?: (entry: Entry) => void;
};

export function Collection({ uid, kind, recent, open, filters = initial, change, journeys = [], entries = [], openEntry }: Props) {
  const store = useMemo(() => personalJournal(db, uid), [uid]);
  const [items, setItems] = useState<Page['items']>([]);
  const [members, setMembers] = useState(new Map<string, Row[]>());
  const [incomplete, setIncomplete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const books = kind === 'journals';

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setFailed(false);
    async function load() {
      const result = await store.previews(kind, recent ? 3 : 25);
      while (!signal.aborted && !recent && result.cursor) {
        const page = await store.previews(kind, 25, result.cursor);
        result.items.push(...page.items);
        result.cursor = page.cursor;
      }
      const unique = [...new Map(result.items.map(item => [item.id, item])).values()];
      const groups = recent || !books ? [] : await inGroups(unique, async book => {
        const page = await store.discovery(book.id === 'personal' ? true : book.id, signal);
        return {id:book.id, rows:page.items.map(personalRow), incomplete:page.incomplete};
      });
      if (signal.aborted) return;
      setMembers(new Map(groups.map(group => [group.id, group.rows])));
      setIncomplete(groups.some(group => group.incomplete));
      setItems(unique);
    }
    void load().catch(() => { if (!signal.aborted) setFailed(true); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [store, kind, recent, books, retry]);

  const rows = books ? [] : memoryRows(items, entries);
  const names = new Map(journeys.map(j => [j.id, j.name]));
  const journals = !books ? [] : recent ? items : selectCollections(items.map(item => ({
    item, id:item.id, title:item.title, description:item.description, date:item.created,
    edited:item.edited, rows:members.get(item.id) ?? [],
  })), filters);
  const title = books ? 'Journals' : recent ? 'Personal Memories' : 'All Memories';

  return <section className="library" aria-label={recent ? 'Recent ' + title : title}>
    <div className="library-heading">
      <div>
        <p className="td-kicker">{books ? 'YOUR COLLECTIONS' : recent ? 'JUST FOR YOU' : 'JOURNEYS + PERSONAL'}</p>
        <h2>{recent && <em>Recent </em>}{title}</h2>
      </div>
      {books && <button className="text-button" onClick={() => open({ book: 'personal' })}>Personal Journal</button>}
    </div>
    {books && !recent && change && <CollectionControls title="Journals" rows={[...members.values()].flat()}
      filters={filters} change={change} />}
    {incomplete && <p role="status">Some Journal links need recovery. Open the Journal to retry.</p>}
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
        {!journals.length && !rows.length && <p>{items.length ? 'No matching Journals.' :
          books ? 'Open Personal Journal or create a Journal of your own.' :
          recent ? 'Your private moments will appear here.' : 'No Memories yet.'}</p>}
      </>}
  </section>;
}
