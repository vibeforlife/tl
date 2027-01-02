import { useStories } from './useStories';
import { Discovery } from '../discovery/Discovery';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import type { Entry, Journey, Person } from '../../types/domain';
import {
  createPersonProfile,
  deletePersonProfile,
  listMyPeople,
  normalizeDirectoryPersonName,
  updatePersonProfile,
} from '../../services/firebase/people';
import './people.css';

type Draft = { relationship:string; birthday:string; name: string; aliases: string; notes: string };
const emptyDraft: Draft = { relationship:'', birthday:'', name: '', aliases: '', notes: '' };

export function PeopleDirectory({
  user,
  entries,
  refresh, onPersonal, onChanged, journeys,
  initialSelectedPersonKey,
  onBack,
  onOpenMemory,
}: {
  user: User;
  entries: Entry[]; journeys: Journey[];
  refresh:number; onPersonal:(id:string)=>void; onChanged:()=>void;
  initialSelectedPersonKey?: string | null;
  onBack: () => void;
  onOpenMemory: (entry: Entry) => void;
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<Person | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedPersonKey, setSelectedPersonKey] = useState<string | null>(initialSelectedPersonKey ?? null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setPeople(await listMyPeople(user.uid));
      setError(null);
    } catch {
      setError('We could not load your People directory. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user.uid]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (initialSelectedPersonKey) setSelectedPersonKey(initialSelectedPersonKey);
  }, [initialSelectedPersonKey]);

  const filtered = useMemo(() => {
    const normalizedQuery = normalizeDirectoryPersonName(query);
    return normalizedQuery
      ? people.filter((person) => [person.name, ...(person.aliases || [])]
        .some((value) => normalizeDirectoryPersonName(value).includes(normalizedQuery)))
      : people;
  }, [people, query]);

  const stories = useStories(user.uid, entries, refresh, people);
  const selected = stories.index.get(selectedPersonKey ?? '');
  const selectedMemories = selected?.rows ?? [];
  const shared = [...stories.index.values()].filter(group =>
    !people.some(p => group.key === user.uid + ':' + p.id) &&
    normalizeDirectoryPersonName(group.label).includes(normalizeDirectoryPersonName(query)));
  const dates = selectedMemories.map(row => row.date);
  const trips = new Set(selectedMemories.flatMap(row => row.travel ? [row.travel.journeyId] : []));
  const books = new Set(selectedMemories.flatMap(row => row.journals));

  const selectedProfile = people.find((person) => selectedPersonKey === `${user.uid}:${person.id}`) ?? null;

  const create = () => {
    setEditing(null);
    setDraft(emptyDraft);
    setError(null);
    setOpen(true);
  };

  const edit = (person: Person) => {
    setEditing(person);
    setDraft({
      name: person.name,
      aliases: (person.aliases || []).join(', '),
      notes: person.notes || '',
      relationship: person.relationship || '', birthday: person.birthday || '',
    });
    setError(null);
    setOpen(true);
  };

  const close = () => {
    if (!saving) {
      setOpen(false);
      setEditing(null);
    }
  };

  const removePerson = async (person: Person) => {
    if (deletingId || saving) return;
    if (stories.loading || stories.incomplete || stories.index.get(user.uid + ':' + person.id)?.rows.some(row => !row.travel)) {
      setError('Check your personal Memories and remove links to this profile before deleting it.');
      return;
    }
    if (!window.confirm(`Delete ${person.name}?\n\nThis will also remove this person's associations from all your Memories. The Memories themselves will not be deleted.`)) return;
    setDeletingId(person.id);
    setError(null);
    try {
      await deletePersonProfile(user.uid, person.id);
      if (selectedPersonKey === `${user.uid}:${person.id}`) setSelectedPersonKey(null);
      await reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not delete this person. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const aliases = draft.aliases.split(',').map((value) => value.trim()).filter(Boolean);
      if (!normalizeDirectoryPersonName(draft.name)) throw new Error('Enter a name for this person.');
      const input = { ...draft, aliases };
      if (editing) await updatePersonProfile(user.uid, editing.id, input);
      else await createPersonProfile(user.uid, input);
      setOpen(false);
      setEditing(null);
      await reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save this profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className={`people-directory${selectedPersonKey ? ' people-directory--profile-open' : ''}`}>
      <header className="people-directory__header">
        <button className="people-directory__back" onClick={onBack} type="button">← Back</button>
        <p className="eyebrow">YOUR PEOPLE</p>
        <h1>People, remembered.</h1>
        <p>A personal directory of the people who are part of your journeys and stories.</p>
      </header>

      <div className="people-directory__toolbar">
        <input
          aria-label="Search people"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search names and aliases…"
        />
        <button className="primary-button" type="button" onClick={create}>＋ Add person</button>
      </div>

      {stories.incomplete && <p role="status">Some personal Memories are unavailable. Counts may be incomplete.</p>}
      {error && !open && <p className="auth-error" role="alert">{error}</p>}

      <div className={`people-directory__workspace${selectedPersonKey ? ' has-selection' : ''}`}>
        <section className="people-directory__list-panel" aria-label="People directory">
          {loading ? <p>Loading your people…</p> : filtered.length === 0 && !shared.length ? (
            <div className="people-directory__empty">
              <h2>{query ? 'No matching people.' : 'Your directory begins here.'}</h2>
              <p>{query ? 'Try another name or alias.' : 'Add people you want to remember. Profiles can exist before they are linked to a Memory.'}</p>
              {!query && <button className="secondary-button" type="button" onClick={create}>Add your first person</button>}
            </div>
          ) : (
            <div className="people-directory__grid">
              {filtered.map((person) => {
                const key = `${user.uid}:${person.id}`;
                const count = stories.index.get(key)?.count ?? 0;
                return (
                  <article className={`people-card${selectedPersonKey === key ? ' people-card--selected' : ''}`} key={person.id}>
                    <button
                      className="people-card__view"
                      type="button"
                      onClick={() => setSelectedPersonKey(key)}
                      aria-expanded={selectedPersonKey === key}
                    >
                      <span className="people-card__avatar" aria-hidden="true">{person.name.trim().charAt(0).toUpperCase()}</span>
                      <span className="people-card__body">
                        <strong>{person.name}</strong>
                        {!!person.aliases?.length && <small>{person.aliases.join(' · ')}</small>}
                        <small>{count} associated {count === 1 ? 'Memory' : 'Memories'}</small>
                      </span>
                    </button>
                    <div className="people-card__actions">
                      <button type="button" className="people-card__edit" onClick={() => edit(person)} disabled={Boolean(deletingId)}>Edit</button>
                      <button type="button" className="people-card__delete" onClick={() => void removePerson(person)} disabled={Boolean(deletingId)}>
                        {deletingId === person.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </article>
                );
              })}
              {shared.map(group => <button key={group.key} className="people-card people-card__view"
                onClick={() => setSelectedPersonKey(group.key)}>
                <span className="people-card__body"><strong>{group.label}</strong>
                  <small>Memory reference · {group.count}</small></span>
              </button>)}
            </div>
          )}
        </section>

        <section className="people-directory__profile-panel" aria-live="polite">
          {selectedPersonKey ? (
            <>
              <button className="people-profile__mobile-back" type="button" onClick={() => setSelectedPersonKey(null)}>← Back to people</button>
              <div className="people-memories__heading">
                <div>
                  <p className="eyebrow">CONNECTED STORIES</p>
                  <h2>{selectedProfile?.name ?? selected?.label ?? 'Person'}</h2>
                </div>
                {selectedProfile && (
                  <div className="people-profile__actions">
                    <button type="button" className="people-card__edit" onClick={() => edit(selectedProfile)}>Edit</button>
                    <button type="button" className="people-card__delete" onClick={() => void removePerson(selectedProfile)} disabled={Boolean(deletingId)}>
                      {deletingId === selectedProfile.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                )}
              </div>
              {selectedProfile?.aliases?.length ? <p className="people-profile__aliases">{selectedProfile.aliases.join(' · ')}</p> : null}
              {selectedProfile?.relationship && <p>{selectedProfile.relationship}</p>}
              {selectedProfile?.birthday && <p>Birthday · <time dateTime={selectedProfile.birthday}>{selectedProfile.birthday}</time></p>}
              {selectedProfile?.notes && <p className="people-profile__notes">{selectedProfile.notes}</p>}
              <p className="people-profile__count">{selectedMemories.length} associated {selectedMemories.length === 1 ? 'Memory' : 'Memories'}</p>
              {selectedMemories.length === 0 ? <p>{stories.loading ? 'Loading Memories…' : 'No Memories are currently linked to this person.'}</p> : (
                <>
                  <p className="people-range">First · {dates.at(-1)}<br />Latest · {dates[0]}<br />
                    Journeys · {trips.size} &nbsp; Journals · {books.size}</p>
                  <Discovery key={selectedPersonKey} title="Person Memories" rows={selectedMemories}
                    journeys={journeys} books={stories.books}
                    open={row => row.travel ? onOpenMemory(row.travel) : onPersonal(row.id)}
                    render={row => <button className="library-memory" key={row.key}
                      onClick={() => row.travel ? onOpenMemory(row.travel) : onPersonal(row.id)}>
                      <span>{row.date} · {row.travel ? 'Journey' : 'Personal'}</span>
                      <strong>{row.title}</strong><small>{row.location?.name}</small>
                    </button>} />
                </>
              )}
            </>
          ) : (
            <div className="people-profile-empty">
              <p className="eyebrow">YOUR PEOPLE</p>
              <h2>Select someone to explore their stories.</h2>
              <p>Their profile and connected Memories will appear here.</p>
            </div>
          )}
        </section>
      </div>

      {open && (
        <div className="journey-modal">
          <button className="journey-modal__backdrop" type="button" aria-label="Close" onClick={close} />
          <section className="journey-modal__panel people-editor" role="dialog" aria-modal="true" aria-labelledby="person-form-title">
            <div className="journey-modal__header">
              <div><p className="eyebrow">{editing ? 'UPDATE PROFILE' : 'NEW PROFILE'}</p><h2 id="person-form-title">{editing ? 'Edit person' : 'Add a person'}</h2></div>
              <button className="journey-modal__close" type="button" onClick={close} disabled={saving}>×</button>
            </div>
            <form onSubmit={submit}>
              <label>Name<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={120} required disabled={saving} /></label>
              <label>Aliases (comma-separated)<input value={draft.aliases} onChange={(event) => setDraft({ ...draft, aliases: event.target.value })} maxLength={500} disabled={saving} /></label>
              <label>Relationship or custom category<input list="relationship-options" value={draft.relationship}
                onChange={e => setDraft({...draft,relationship:e.target.value})} maxLength={60} disabled={saving} /></label>
              <datalist id="relationship-options">{['Family','Friend','Partner','Colleague','Travel companion'].map(v =>
                <option key={v} value={v} />)}</datalist>
              <label>Birthday<input type="date" value={draft.birthday} onChange={e => setDraft({...draft,birthday:e.target.value})}
                max={new Date().toISOString().slice(0,10)} disabled={saving} /></label>
              <small>Profile photos are unavailable while private uploads are disabled.</small>
              <label>Notes<textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} rows={4} maxLength={3000} disabled={saving} /></label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <div className="journey-modal__actions">
                <button className="secondary-button" type="button" onClick={close} disabled={saving}>Cancel</button>
                <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create profile'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
