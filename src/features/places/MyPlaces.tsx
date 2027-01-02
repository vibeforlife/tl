import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SearchBox } from '@mapbox/search-js-react';
import { myPlaces } from '../../services/firebase/places';
import { mappedMemories, validPoint, type Place, type Point } from './model';
import type { Row } from '../discovery/model';
import './places.css';

type Marker = {title:string; location:Point; saved?:Place};
const MapView = lazy(async () => {
  const {JourneyMap} = await import('../journeys/JourneyMap');
  return {default:JourneyMap<Marker>};
});

export function MyPlaces({uid,rows}:{uid:string;rows:Row[]}) {
  const store = useMemo(() => myPlaces(uid),[uid]);
  const [saved,setSaved] = useState<Place[]>([]);
  const [error,fail] = useState('');
  const [busy,setBusy] = useState(true);
  const pending = useRef<symbol | null>(null);
  const [choice,choose] = useState<{point:Point; id?:string} | {key:string}>();
  const [name,rename] = useState('');
  const [searching,search] = useState<number>();
  const [locating,locate] = useState(false);
  const version = useRef({value:0});
  const memories = mappedMemories(rows);
  const source = choice && 'key' in choice ? memories.find(row => row.key === choice.key) : undefined;
  const point = choice && 'point' in choice ? choice.point : source?.location;
  const editing = choice && 'id' in choice ? choice.id : undefined;

  // Selection changes invalidate location lookups, never the write or its
  // follow-up read. Only the active operation may release the busy state.
  const run = useCallback(async (write?: () => Promise<void>) => {
    if (pending.current) return;
    const operation = Symbol();
    pending.current = operation;
    setBusy(true);
    fail('');
    let committed = false;
    try {
      if (write) {
        await write();
        if (pending.current !== operation) return;
        committed = true;
        choose(undefined);
        rename('');
      }
      const items = await store.list();
      if (pending.current === operation) setSaved(items);
    } catch {
      if (pending.current === operation) {
        if (committed) setSaved([]);
        fail(write && !committed ? 'Could not update your places. Please retry.' : 'Saved places are unavailable.');
      }
    } finally {
      if (pending.current === operation) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [store]);

  useEffect(() => {
    const epoch = version.current;
    void run();
    return () => { pending.current = null; epoch.value++; };
  }, [run]);

  function select(next?:Point,id?:string) {
    if (pending.current) return;
    version.current.value++;
    locate(false);
    search(undefined);
    fail('');
    choose(next ? {point:next,id} : undefined);
    rename(next?.name ?? '');
  }

  function current() {
    select();
    if (!navigator.geolocation) return fail('Location is unavailable on this device.');
    locate(true);
    const request = version.current.value;
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (request !== version.current.value) return;
      select({name:'Current location',latitude:coords.latitude,longitude:coords.longitude});
    }, () => {
      if (request !== version.current.value) return;
      locate(false);
      fail('Could not locate you. Check location permission or search manually.');
    }, {timeout:10000,maximumAge:0});
  }

  const markers = useMemo<Marker[]>(() => point ? [{title:point.name,location:point}] :
    saved.map(place=>({title:place.name,location:place,saved:place})), [point,saved]);
  return <section className="my-places" aria-label="My Places">
    <p className="td-kicker">PRIVATE · ONLY YOU</p>
    <h3>My Places</h3>
    <p>Save a pin without creating a Memory or adding a trip.</p>
    <div className="discover-bar">
      <button disabled={busy} onClick={() => { select(); search(version.current.value); }}>Search Mapbox</button>
      <button disabled={busy || locating} onClick={current}>{locating ? 'Locating…' : 'Use current location'}</button>
      {(locating || searching) && <button onClick={()=>select()}>Cancel</button>}
    </div>
    {searching && (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN ?
      <SearchBox accessToken={import.meta.env.VITE_MAPBOX_ACCESS_TOKEN} placeholder="Search for a place"
        options={{language:'en'}} onRetrieve={response => {
          if (searching !== version.current.value) return;
          const feature = response.features[0];
          if (!feature) return;
          const [longitude,latitude] = feature.geometry.coordinates;
          const next = {name:feature.properties.name || 'Selected location',latitude,longitude};
          if (validPoint(next)) select(next);
        }} /> : <p>Mapbox search is unavailable without a configured token.</p>)}
    {memories.length > 0 && <label>Choose a Memory location
      <select aria-label="Choose a Memory location" disabled={busy} value={source?.key ?? ''} onChange={event => {
        select();
        if (event.target.value) choose({key:event.target.value});
      }}>
        <option value="">Select a location…</option>
        {memories.map(row => <option key={row.key} value={row.key}>{row.location?.name} · {row.title} · {row.date}</option>)}
      </select></label>}
    {point && <form onSubmit={event => {
      event.preventDefault();
      void run(()=>store.save(point,name,editing));
    }}>
      <p>{point.latitude.toFixed(5)}, {point.longitude.toFixed(5)} {source?.country}</p>
      <label>Place name<input required maxLength={100} disabled={busy} value={name} onChange={e=>rename(e.target.value)} /></label>
      <div className="discover-bar"><button disabled={busy || !name.trim()}>{editing ? 'Rename place' : 'Save place'}</button>
        <button type="button" disabled={busy} onClick={()=>select()}>Cancel</button></div>
    </form>}
    {error && <p role="alert">{error} <button className="text-button" onClick={()=>{select(); void run();}}>Reload</button></p>}
    {markers.length > 0 && <Suspense fallback={<p>Opening map…</p>}>
      <MapView entries={markers} onViewEntry={busy || point ? undefined : marker=>select(marker.saved,marker.saved?.id)} actionLabel="View place" />
    </Suspense>}
    {busy ? <p>Updating places…</p> : !saved.length && !error && <p>No saved places yet.</p>}
    {saved.map(place => <div className="place-row" key={place.id}>
      <button className="text-button" disabled={busy} onClick={()=>select(place,place.id)}>{place.name}</button>
      <button className="text-button" disabled={busy} aria-label={'Remove '+place.name} onClick={()=>{
        if (window.confirm('Remove this saved place? Memories will be unchanged.')) {
          select();
          void run(()=>store.remove(place.id));
        }
      }}>Remove</button>
    </div>)}
  </section>;
}
