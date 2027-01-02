import { lazy, Suspense, useState, type ReactNode } from 'react';
import { defaults, type Settings, facets, initial, located, personKey, select, values, type Filters, type Row } from './model';
import './discovery.css';

const MyPlaces = lazy(async () => ({default:(await import('../places/MyPlaces')).MyPlaces}));
const MemoryMap = lazy(async () => {
  const { JourneyMap } = await import('../journeys/JourneyMap');
  return { default: JourneyMap<Row> };
});

type Named = { id: string; name: string };
type Options = { rows: Row[]; journeys?: Named[]; books?: Named[] };
type Controls = Options & { filters: Filters; change: (next: Filters) => void; journey?: boolean; collection?: string };

export function FiltersPanel({ rows, journeys = [], books = [], filters: f, change, journey, collection }: Controls) {
  const labels = {
    Journey: new Map(journeys.map(j => [j.id,j.name])),
    Journal: new Map(books.map(j => [j.id,j.name])),
    People: new Map(rows.flatMap(r => r.people.map(p => [personKey(p),p.displayName] as const))),
  };
  const options = rows.map(values);
  const count = Object.values(f.picks).flat().length + Number(!!f.from) + Number(!!f.to);
  return <details className="discover-filters">
    <summary>{journey ? 'More filters' : 'Filters'}{count ? ' · ' + count : ''}</summary>
    <div className="discover-fields">
      {!journey && <>{(['from','to'] as const).map(k => <label key={k}>{k === 'from' ? 'From' : 'To'}
        <input type="date" value={f[k]} onChange={e => change({...f, [k]: e.target.value})} /></label>)}</>}
      {facets.map(k => {
        const selected = f.picks[k] ?? [];
        const choices = [...new Set(options.flatMap(o => o[k]))].sort();
        if (collection && ['Journey','Journal','Source'].includes(k)) return null;
        if (collection === 'Journeys' && ['Favourite','Milestone'].includes(k)) return null;
        if (journey && ['Journey','Journal','Source','Favourite','Milestone'].includes(k)) return null;
        const names = k === 'Journey' || k === 'Journal' || k === 'People' ? labels[k] : null;
        if (k === 'Source') choices.splice(0, choices.length, 'Journey', 'Journal', 'Both');
        if (!choices.length) return null;
        return <fieldset key={k}><legend>{k}</legend>
          {choices.map(value => <label key={value}><input type="checkbox" checked={selected.includes(value)}
            onChange={e => change({...f, picks: {...f.picks, [k]: e.target.checked ?
              [...selected,value] : selected.filter(v => v !== value)}})} />
            {names ? names.get(value) ?? 'Unavailable' : value}</label>)}
        </fieldset>;
      })}
    </div>
    <button className="text-button" onClick={() => change(initial)}>Reset filters</button>
  </details>;
}

export function Calendar({ rows, open }: { rows: Row[]; open: (row: Row) => void }) {
  const months = [...new Set(rows.map(r => r.date.slice(0,7)))];
  const [chosen, choose] = useState('');
  const month = months.includes(chosen) ? chosen : months[0];
  if (!month) return <p>No matching dates.</p>;
  const first = new Date(month + '-01T12:00:00');
  const days = new Date(first.getFullYear(), first.getMonth()+1, 0).getDate();
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    if (!groups.has(r.date)) groups.set(r.date, []);
    groups.get(r.date)!.push(r);
  }
  return <div className="discover-calendar">
    <select aria-label="Calendar month" value={month} onChange={e => choose(e.target.value)}>
      {months.map(m => <option key={m} value={m}>{new Date(m+'-01T12:00:00').toLocaleDateString(undefined,{month:'long',year:'numeric'})}</option>)}
    </select>
    <div>{['Su','Mo','Tu','We','Th','Fr','Sa'].map(day => <strong key={day}>{day}</strong>)}
      {Array.from({length: days}, (_,i) => {
        const date = month + '-' + String(i+1).padStart(2,'0');
        return <div key={date} style={i ? undefined : {gridColumnStart:first.getDay()+1}}>
          <time dateTime={date}>{i+1}</time>
          {groups.get(date)?.map(r => <button key={r.key} title={r.title} aria-label={date+' '+r.title}
            onClick={() => open(r)}>{r.title}</button>)}
        </div>;
      })}
    </div>
  </div>;
}

export function Discovery({ uid, rows, journeys, books, title, open, render, settings, update }: Options & {
  uid?: string; title: string; open: (row: Row) => void; render: (row: Row) => ReactNode;
  settings?: Settings; update?: (s: Settings) => void;
}) {
  const [local, setLocal] = useState(defaults);
  const { filters, view } = settings ?? local;
  const save = update ?? setLocal;
  const change = (filters: Filters) => save({view, filters});
  const results = select(rows, filters);
  const shown = view === 'Album' ? results.filter(r => r.travel?.photo?.url) :
    view === 'Map' ? results.filter(located) : results;
  return <div className="discover">
    <div className="discover-bar">
      <input type="search" aria-label={'Search '+title} placeholder="Search memories…" value={filters.term}
        onChange={e => change({...filters, term:e.target.value})} />
      <select aria-label="Sort memories" value={filters.sort} onChange={e => change({...filters,sort:e.target.value})}>
        {['Newest first','Oldest first','Recently edited'].map(s => <option key={s}>{s}</option>)}
      </select>
    </div>
    <FiltersPanel {...{rows, journeys, books, filters, change}} />
    <div className="discover-bar">
      {['Timeline','Calendar','Album','Map'].map(v => <button key={v} aria-pressed={view === v}
        onClick={() => save({view:v, filters})}>{v}</button>)}
      <button onClick={() => save(defaults)}>Reset</button>
    </div>
    {view === 'Map' && uid && <Suspense fallback={<p>Opening My Places…</p>}>
      <MyPlaces key={uid} uid={uid} rows={shown} />
    </Suspense>}
    {!shown.length ? <p role="status">{view === 'Album' ? 'No matching photos.' : view === 'Map' ?
      'No matching locations.' : 'No matching Memories.'}</p> :
      view === 'Calendar' ? <Calendar rows={shown} open={open} /> :
      view === 'Map' ? <Suspense fallback={<p>Loading map…</p>}><MemoryMap entries={shown} onViewEntry={open} /></Suspense> :
      <div className={view === 'Album' || journeys ? 'library-grid' : 'pj-list'}>
        {shown.map(r => view === 'Album' ? <button className="library-memory" key={r.key} onClick={() => open(r)}>
          <img src={r.travel?.photo?.url} alt="" loading="lazy" />{r.title}</button> : render(r))}
      </div>}
  </div>;
}

export function CollectionControls({title, rows, filters, change}: Controls & {title: 'Journeys' | 'Journals'}) {
  return <div className="discover">
    <div className="discover-bar">
      <input type="search" aria-label={'Search '+title} placeholder={'Search '+title+' and their Memories…'}
        value={filters.term} onChange={e => change({...filters,term:e.target.value})} />
      <select aria-label={'Sort '+title} value={filters.sort} onChange={e => change({...filters,sort:e.target.value})}>
        {['Newest first','Oldest first','Recently edited'].map(s => <option key={s}>{s}</option>)}
      </select>
      <button type="button" onClick={() => change(initial)}>Reset</button>
    </div>
    <FiltersPanel rows={rows} filters={filters} change={change} collection={title} />
  </div>;
}
