import { useEffect, useState } from 'react';
import { SearchBox } from '@mapbox/search-js-react';
import { createPersonProfile, listMyPeople } from '../../services/firebase/people';
import type { Extras, Journal } from '../../services/firebase/personal';
import type { Person } from '../../types/domain';
import { countryOptions } from '../dashboard/countryOptions';

export function Details({ uid, books, value, patch, pending }: {
  uid: string; books: Journal[]; value: Extras; patch: (change: Partial<Extras>) => void;
  pending: (busy: boolean) => void;
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (expanded) void listMyPeople(uid).then(setPeople).catch(() => setError('Cannot load People.'));
  }, [uid, expanded]);

  async function add() {
    pending(true);
    setError('');
    try {
      const personId = await createPersonProfile(uid, { name, aliases: [] });
      const displayName = name.trim().replace(/\s+/g, ' ');
      patch({ peopleRefs: [...value.peopleRefs, { ownerId: uid, personId, displayName }] });
      setName('');
      setPeople(await listMyPeople(uid));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Cannot add person.');
    } finally {
      pending(false);
    }
  }

  const location = value.location;
  return <details onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>More details · Journals, mood, people and place</summary>
    <div className="pj-stack">
      {books.length > 1 && <small>Choose up to four custom Journals.</small>}
      {books.filter(b => b.id !== 'personal' && (b.state === 'active' || value.journals.includes(b.id))).map(b => {
        const selected = value.journals.includes(b.id);
        return <label key={b.id} className="pj-check"><input type="checkbox" checked={selected}
          disabled={!selected && value.journals.length >= 4} onChange={() => patch({
            journals: selected ? value.journals.filter(id => id !== b.id) : [...value.journals, b.id],
          })} />{b.icon} {b.name}{b.state === 'archived' && ' (archived)'}</label>;
      })}
      <label>Mood<select value={value.mood ?? ''} onChange={e => patch({ mood: Number(e.target.value) || null })}>
        <option value="">No mood</option>
        {['Very low', 'Low', 'Okay', 'Good', 'Wonderful'].map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select></label>
      <div className="pj-buttons">
        <label className="pj-check"><input type="checkbox" checked={value.favourite}
          onChange={e => patch({ favourite: e.target.checked })} />Favourite</label>
        <label className="pj-check"><input type="checkbox" checked={value.milestone}
          onChange={e => patch({ milestone: e.target.checked })} />Milestone</label>
      </div>
      <label>Private tags<input value={value.tags} maxLength={500} placeholder="Up to 8, separated by commas"
        onChange={e => patch({ tags: e.target.value })} /></label>
      <label>People · up to three<select value="" disabled={value.peopleRefs.length >= 3} onChange={e => {
        const person = people.find(p => p.id === e.target.value);
        if (person) patch({ peopleRefs: [...value.peopleRefs, { ownerId: uid, personId: person.id, displayName: person.name }] });
      }}><option value="">Choose someone</option>
        {people.filter(p => !value.peopleRefs.some(r => r.personId === p.id)).map(p =>
          <option key={p.id} value={p.id}>{[p.name, ...p.aliases].join(' · ')}</option>)}
      </select></label>
      {value.peopleRefs.map(ref => <button type="button" className="text-button" key={ref.personId}
        onClick={() => patch({ peopleRefs: value.peopleRefs.filter(r => r.personId !== ref.personId) })}>
        {people.find(p => p.id === ref.personId)?.name ?? ref.displayName} ×</button>)}
      {value.peopleRefs.length < 3 && <div className="pj-row">
        <label>New person<input value={name} onChange={e => setName(e.target.value)} /></label>
        <button type="button" className="text-button" disabled={!name.trim()} onClick={() => void add()}>Create and add</button>
      </div>}
      <small>New profiles are saved to People immediately.</small>
      {error && <p role="alert">{error}</p>}
      {expanded && import.meta.env.VITE_MAPBOX_ACCESS_TOKEN && <SearchBox
        accessToken={import.meta.env.VITE_MAPBOX_ACCESS_TOKEN} placeholder="Search Mapbox for a place"
        options={{ language: 'en' }} onRetrieve={response => {
          const feature = response.features[0];
          if (!feature) return;
          const [longitude, latitude] = feature.geometry.coordinates;
          const country = feature.properties.context?.country;
          const code = country?.country_code?.toUpperCase();
          patch({ location: { longitude, latitude, name: feature.properties.name || 'Selected location',
            mapboxPlaceId: feature.properties.mapbox_id, ...(country?.name && code && /^[A-Z]{2}$/.test(code)
              ? { countrySource: 'mapbox-search-box', countryCode: code, countryName: country.name } : {}) } });
        }} />}
      {location && <button type="button" className="text-button" onClick={() => patch({ location: null })}>
        {location.name} {location.countryName} ×</button>}
      <label>Manual country<select value={value.manualCountry?.countryCode ?? ''} onChange={e => {
        const country = countryOptions.find(c => c.code === e.target.value);
        patch({ manualCountry: country ? { countryCode: country.code, countryName: country.name } : null });
      }}><option value="">No manual country</option>
        {countryOptions.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select></label>
      {location?.countryCode && <small>Mapbox country takes precedence. Manual attribution stays separate.</small>}
    </div>
  </details>;
}

export function JournalSettings({ current, save, close }: {
  current?: Journal; save: (book: Journal) => Promise<void>; close: () => void;
}) {
  const [book, setBook] = useState<Journal>(() => current ?? {
    id: crypto.randomUUID(), name: '', colour: '#40c7bd', icon: '', description: '', revision: 0, state: 'active',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <form onSubmit={event => {
    event.preventDefault();
    setBusy(true);
    void save(book).catch(() => { setBusy(false); setError('Could not save. Check your connection or reopen to refresh.'); });
  }}>
    <h2 id="pj-title">{current ? 'Journal settings' : 'New Journal'}</h2>
    <fieldset disabled={busy}>
      <label>Journal name<input required maxLength={80} value={book.name} onChange={e => setBook({ ...book, name: e.target.value })} /></label>
      <label>Description<textarea maxLength={500} value={book.description} onChange={e => setBook({ ...book, description: e.target.value })} /></label>
      <div className="pj-row">
        <label>Icon<input placeholder="Emoji or initials" maxLength={12} value={book.icon} onChange={e => setBook({ ...book, icon: e.target.value })} /></label>
        <label>Colour<input type="color" value={book.colour} onChange={e => setBook({ ...book, colour: e.target.value })} /></label>
      </div>
      {current && current.id !== 'personal' && <label className="pj-check"><input type="checkbox"
        checked={book.state === 'archived'} onChange={e => setBook({ ...book, state: e.target.checked ? 'archived' : 'active' })} />
        Archive · keep Memories and links</label>}
      {error && <p role="alert">{error}</p>}
      <div className="pj-buttons">
        <button type="button" className="text-button" onClick={close}>Cancel</button>
        <button disabled={!book.name.trim()} className="primary-button">Save Journal</button>
      </div>
    </fieldset>
  </form>;
}
