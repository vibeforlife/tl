import { useEffect, useState } from 'react';
import type { Entry, Journey } from '../../types/domain';
import { db } from '../../services/firebase/firestore';
import { personalJournal } from '../../services/firebase/personal';
import { listMyPeople } from '../../services/firebase/people';
import type { JournalTarget } from '../personal/PersonalJournal';
import { Discovery } from './Discovery';
import { type Settings, initial, matches, personalRow, select, travelRow, type Row } from './model';

async function read(uid: string, global: boolean, signal: AbortSignal) {
  const store = personalJournal(db, uid);
  const [personal, books, people] = await Promise.all([
    store.discovery(false, signal), store.journals(), global ? listMyPeople(uid) : [],
  ]);
  return { rows: personal.items.map(personalRow), incomplete: personal.incomplete,
    books: books.map(({id,name,description}) => ({id,name,description})),
    people: people.map(({id,name,aliases}) => ({id,name,aliases})) };
}

type Props = {
  uid: string; journeys: Journey[]; entries: Entry[]; open: (target: JournalTarget) => void;
  openEntry: (entry: Entry) => void; settings?: Settings; update?: (s: Settings) => void;
  global?: { journey: (id: string) => void; person: (key: string) => void };
};

export function Library({uid, journeys, entries, open, openEntry, settings, update, global}: Props) {
  const [data, setData] = useState<Awaited<ReturnType<typeof read>>>();
  const [term, search] = useState('');
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const all = !!global;
  useEffect(() => {
    const controller = new AbortController();
    void read(uid, all, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(() => { if (!controller.signal.aborted) fail(true); });
    return () => controller.abort();
  }, [uid, all, attempt]);

  const rows = [...data?.rows ?? [], ...entries.map(travelRow)];
  const names = new Map(journeys.map(j => [j.id,j.name]));
  const activate = (r: Row) => r.travel ? openEntry(r.travel) : open({memory:r.id});
  const card = (r: Row) => <button className="library-memory" key={r.key} onClick={() => activate(r)}>
    <span>{r.date} · {r.travel ? names.get(r.travel.journeyId) : 'Personal'}</span><strong>{r.title}</strong>
  </button>;
  const results = global && term.trim() ? [
    ...journeys.filter(j => matches(term,j.name,j.place)).map(j =>
      <button className="library-book" key={'trip/'+j.id} onClick={() => global.journey(j.id)}>Journey · {j.name}</button>),
    ...(data?.books ?? []).filter(b => matches(term,b.name,b.description)).map(b =>
      <button className="library-book" key={'book/'+b.id} onClick={() => open({book:b.id})}>Journal · {b.name}</button>),
    ...(data?.people ?? []).filter(p => matches(term,p.name,...p.aliases ?? [])).map(p =>
      <button className="library-book" key={'person/'+p.id} onClick={() => global.person(uid+':'+p.id)}>Person · {p.name}</button>),
    ...select(rows,{...initial,term}).map(card),
  ] : [];
  return <section className="library">
    {global ? <input type="search" aria-label="Global search" placeholder="Memories, Journeys, Journals, People"
      value={term} onChange={e => search(e.target.value)} /> : <h2>All Memories</h2>}
    {data?.incomplete && <p role="status">Some Memories need recovery.</p>}
    {failed ? <p role="alert">Discovery unavailable. <button onClick={() => { fail(false); retry(attempt+1); }}>Retry</button></p> :
      !data ? <p role="status">Loading collections…</p> : global ?
        <div className="library-grid">{results.length ? results : term.trim() && <p>No matches.</p>}</div> :
        <Discovery {...{uid, rows, journeys, books:data.books, settings, update}} title="All Memories" open={activate} render={card} />}
  </section>;
}
