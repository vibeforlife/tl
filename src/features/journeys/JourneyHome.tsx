import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../services/firebase/firestore';
import { Library } from '../discovery/Library';
import { defaults, initial } from '../discovery/model';
import { grantedStreams } from '../../services/firebase/pages';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Entry, Journey } from '../../types/domain';
import { listJourneyEntries } from '../../services/firebase/entries';
import { getJourneyMember, listMyJourneys } from '../../services/firebase/journeys';
import { JournalDialog, type JournalTarget } from '../personal/PersonalJournal';
import { Collection } from '../home/Collection';
import { lastSection, rememberSection, type Destination } from '../home/library';
import { TravelDashboard } from '../dashboard/TravelDashboard';
import { CreateJourneyForm } from './CreateJourneyForm';
import { JourneyDetail } from './JourneyDetail';
import { PeopleDirectory } from '../people/PeopleDirectory';
import {
  clearJourneyScrollPosition,
  readCreateJourneyPanelExpanded,
  readJourneyNavigationState,
  saveCreateJourneyPanelExpanded,
  saveJourneyNavigationState,
  type EntryViewMode,
} from './navigationState';

export function JourneyHome({
  user,
  request,
  onSection,
}: {
  user: User;
  request?: { name: Destination | 'Quick' };
  onSection: (name: Destination) => void;
}) {
  const [settings, update] = useState(defaults);
  const [global, showGlobal] = useState(false);
  const generation = useRef({ value: 0 });
  const [section, setSection] = useState<Destination>(() => lastSection(user.uid));
  const [target, open] = useState<JournalTarget | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [journalFilters, setJournalFilters] = useState(initial);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(null);
  const [isPeopleDirectoryOpen, setIsPeopleDirectoryOpen] = useState(false);
  const [selectedPersonKey, setSelectedPersonKey] = useState<string | null>(null);
  const [initialEntryId, setInitialEntryId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateJourneyOpen, setIsCreateJourneyOpen] = useState(() => readCreateJourneyPanelExpanded(user.uid));
  const scrollToCreation = useRef(false);
  const createJourneySectionRef = useRef<HTMLElement | null>(null);
  const editingEntryDirtyRef = useRef(false);

  const [error, setError] = useState<string | null>(null);
  const [selectedEntryViewMode, setSelectedEntryViewMode] =
    useState<EntryViewMode>('cards');
  const hasRestoredNavigationRef = useRef(false);

  const watches = useRef(new Map<string, () => void>());
  const revoked = useRef(new Set<string>());

  const loadJourneys = useCallback(async () => {
    const current = ++generation.current.value;
    setIsLoading(true);
    setError(null);

    try {
      const candidates = await listMyJourneys(user.uid);
      if (generation.current.value !== current) return;

      // Keep existing subscriptions during refresh. A revocation invalidates
      // only that Journey, even while other streams or final checks are pending.
      for (const {id} of candidates) {
        if (watches.current.has(id)) continue;
        revoked.current.delete(id);
        const revoke = () => {
          if (watches.current.get(id) !== stop) return;
          revoked.current.add(id);
          stop();
          watches.current.delete(id);
          setJourneys(old => old.filter(j => j.id !== id));
          setEntries(old => old.filter(e => e.journeyId !== id));
          setSelectedJourneyId(old => old === id ? null : old);
          update(defaults);
          setError('Journey access changed. Refresh to check access.');
        };
        const stop = onSnapshot(doc(db, 'journeys', id, 'members', user.uid), snapshot => {
          if (snapshot.metadata.fromCache) return;
          if (snapshot.get('uid') !== user.uid || !['owner','editor','viewer'].includes(snapshot.get('role'))) revoke();
        }, revoke);
        watches.current.set(id, stop);
      }
      const streams = await grantedStreams(candidates, listJourneyEntries, async id => {
        const member = await getJourneyMember(id, user.uid);
        return member?.uid === user.uid && ['owner','editor','viewer'].includes(member.role);
      }, revoked.current);
      if (generation.current.value !== current) return;
      const allowed = streams.filter(({item}) => !revoked.current.has(item.id));
      const nextJourneys = allowed.map(({item}) => item);
      const ids = new Set(nextJourneys.map(j => j.id));
      for (const [id, stop] of watches.current) {
        if (!ids.has(id)) {
          stop();
          watches.current.delete(id);
        }
      }
      setSelectedJourneyId(old => old && ids.has(old) ? old : null);
      setJourneys(nextJourneys);
      setEntries(allowed.flatMap(({rows}) => rows));

      if (!hasRestoredNavigationRef.current) {
        hasRestoredNavigationRef.current = true;
        const savedNavigation = readJourneyNavigationState(user.uid);

        if (
          savedNavigation.page === 'journey' &&
          nextJourneys.some(
            (journey) => journey.id === savedNavigation.journeyId,
          )
        ) {
          setSelectedEntryViewMode(savedNavigation.entryViewMode);
          setSelectedJourneyId(savedNavigation.journeyId);
        } else {
          saveJourneyNavigationState(user.uid, { page: 'home' });
        }
      }
    } catch {
      if (generation.current.value !== current) return;
      setJourneys([]);
      setEntries([]);
      setError('We could not load your travel dashboard. Please try again.');
    } finally {
      if (generation.current.value === current) setIsLoading(false);
    }
  }, [user.uid]);

  useEffect(() => {
    const subscriptions = watches.current;
    const epoch = generation.current;
    void loadJourneys();
    return () => {
      epoch.value++;
      subscriptions.forEach(stop => stop());
      subscriptions.clear();
    };
  }, [loadJourneys]);

  useEffect(() => {
    saveCreateJourneyPanelExpanded(user.uid, isCreateJourneyOpen);
  }, [isCreateJourneyOpen, user.uid]);

  useEffect(() => {
    if (isCreateJourneyOpen && scrollToCreation.current) {
      scrollToCreation.current = false;
      createJourneySectionRef.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'start',
      });
    }
  }, [isCreateJourneyOpen]);

  const active = isPeopleDirectoryOpen ? 'People' : selectedJourneyId ? 'Journeys' : section;
  useEffect(() => { onSection(active); }, [active, onSection]);

  const handled = useRef<typeof request>(undefined);
  useEffect(() => {
    if (!request || handled.current === request) return;
    handled.current = request;
    showGlobal(false);
    if (request.name === 'Quick') {
      open({ quick: true });
      return;
    }
    if (editingEntryDirtyRef.current && !window.confirm('You have unsaved changes to this memory. Discard them?')) return;
    editingEntryDirtyRef.current = false;
    setSelectedPersonKey(null);
    // Returning via the header must reflect edits made in JourneyDetail too.
    if (selectedJourneyId) void loadJourneys();
    if (request.name === 'People') {
      setIsPeopleDirectoryOpen(true);
    } else {
      setIsPeopleDirectoryOpen(false);
      hasRestoredNavigationRef.current = true;
      if (selectedJourneyId) clearJourneyScrollPosition(user.uid, selectedJourneyId);
      saveJourneyNavigationState(user.uid, { page: 'home' });
      setSelectedJourneyId(null);
      setInitialEntryId(null);
      if (request.name !== section) setJournalFilters(initial);
      rememberSection(user.uid, request.name);
      setSection(request.name);
    }
    window.scrollTo(0, 0);
  }, [request, selectedJourneyId, user.uid, loadJourneys, section]);

  const openCreateJourney = () => {
    if (!isCreateJourneyOpen) {
      scrollToCreation.current = true;
      setIsCreateJourneyOpen(true);
      return;
    }

    createJourneySectionRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
      block: 'start',
    });
  };

  const openMemoryFromPeople = (entry: Entry) => {
    setIsPeopleDirectoryOpen(false);
    setSelectedPersonKey(null);
    setInitialEntryId(entry.id);
    clearJourneyScrollPosition(user.uid, entry.journeyId);
    saveJourneyNavigationState(user.uid, { page: 'journey', journeyId: entry.journeyId, entryViewMode: 'cards' });
    setSelectedEntryViewMode('cards');
    setSelectedJourneyId(entry.journeyId);
  };

  function content() {
    if (isPeopleDirectoryOpen) return (
      <PeopleDirectory
        user={user}
        entries={entries}
        journeys={journeys} refresh={refresh} onPersonal={memory => open({memory})}
        onChanged={() => { setRefresh(n => n+1); void loadJourneys(); }}
        initialSelectedPersonKey={selectedPersonKey}
        onBack={() => { setIsPeopleDirectoryOpen(false); setSelectedPersonKey(null); }}
        onOpenMemory={openMemoryFromPeople}
      />
    );

    if (selectedJourneyId) {
      return (
        <JourneyDetail
          user={user}
          journeyId={selectedJourneyId}
          initialEntryViewMode={selectedEntryViewMode}
          initialEntryId={initialEntryId}
          onEntryViewModeChange={(entryViewMode) => {
            setSelectedEntryViewMode(entryViewMode);
            saveJourneyNavigationState(user.uid, {
              page: 'journey',
              journeyId: selectedJourneyId,
              entryViewMode,
            });
          }}
          onEntryEditDirtyChange={(dirty) => {
            editingEntryDirtyRef.current = dirty;
          }}
          onBack={() => {
            clearJourneyScrollPosition(user.uid, selectedJourneyId);
            saveJourneyNavigationState(user.uid, { page: 'home' });
            setSelectedJourneyId(null);
            setInitialEntryId(null);
            void loadJourneys();
          }}
        />
      );
    }

    if (section === 'Journals' || section === 'All Memories') {
      return <main className="travel-dashboard">
        <div className="td-dashboard-actions">
          <button className="td-create-journey-trigger" onClick={() => open({ create: true })}>＋ Create a Journal</button>
        </div>
        {section === 'Journals' ? <Collection key={refresh} uid={user.uid} kind="journals"
          filters={journalFilters} change={setJournalFilters} open={open} /> :
          isLoading ? <p>Loading Journeys…</p> : <Library key={refresh} uid={user.uid} {...{entries, journeys, open, settings, update}}
            openEntry={openMemoryFromPeople} />}
        {section === 'All Memories' && error && <p role="alert">{error}</p>}
      </main>;
    }

    return (
      <div className="journey-home journey-home--dashboard">
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <TravelDashboard
          journeysOnly={section === 'Journeys'}
          refresh={refresh}
          open={open}
          journeys={journeys}
          entries={entries}
          isLoading={isLoading}
          currentUserId={user.uid}
          onCreateJourney={openCreateJourney}
          onEntriesUpdated={loadJourneys}
          onOpenMemory={openMemoryFromPeople}
          onSelectPerson={(personKey) => {
            if (editingEntryDirtyRef.current && !window.confirm('You have unsaved changes to this memory. Discard them before opening People?')) return;
            editingEntryDirtyRef.current = false;
            setSelectedPersonKey(personKey);
            setIsPeopleDirectoryOpen(true);
          }}
          onOpenJourney={(journeyId) => {
            const savedNavigation = readJourneyNavigationState(user.uid);
            const nextViewMode =
              savedNavigation.page === 'journey' &&
              savedNavigation.journeyId === journeyId
                ? savedNavigation.entryViewMode
                : 'cards';

            setSelectedEntryViewMode(nextViewMode);
            saveJourneyNavigationState(user.uid, {
              page: 'journey',
              journeyId,
              entryViewMode: nextViewMode,
            });
            setSelectedJourneyId(journeyId);
          }}
        />

        <section
          ref={createJourneySectionRef}
          className="journey-home__create journey-home__create--dashboard"
          aria-labelledby="new-journey-title"
        >
          <div className="td-create-journey-heading">
            <p className="td-kicker">A NEW CHAPTER</p>
            <button
              className="td-create-journey-close"
              type="button"
              aria-expanded={isCreateJourneyOpen}
              onClick={() => setIsCreateJourneyOpen((current) => !current)}
            >
              {isCreateJourneyOpen ? 'Collapse' : 'Expand'} <span aria-hidden="true">{isCreateJourneyOpen ? '−' : '+'}</span>
            </button>
          </div>
          {isCreateJourneyOpen && (
            <CreateJourneyForm
              user={user}
              onCreated={async () => {
                await loadJourneys();
                setIsCreateJourneyOpen(false);
              }}
            />
          )}
        </section>
      </div>
    );
  }

  return <>
    {!selectedJourneyId && !isPeopleDirectoryOpen && <details className="discover-global" open={global}
      onToggle={event => showGlobal(event.currentTarget.open)}>
      <summary>Search Travel Lore</summary>
      {global && !isLoading && <Library key={refresh} uid={user.uid} {...{entries, journeys, open}}
        openEntry={openMemoryFromPeople} global={{
          journey: id => {
            setInitialEntryId(null);
            setSelectedEntryViewMode('cards');
            saveJourneyNavigationState(user.uid, {page:'journey', journeyId:id, entryViewMode:'cards'});
            setSelectedJourneyId(id);
          },
          person: key => { setSelectedPersonKey(key); setIsPeopleDirectoryOpen(true); },
        }} />}
    </details>}
    {content()}
    {target && <JournalDialog uid={user.uid} target={target} close={() => {
      open(null);
      setRefresh(n => n + 1);
    }} />}
  </>;
}
