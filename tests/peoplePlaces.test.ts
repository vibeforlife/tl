import { it, expect } from 'vitest';
import { peopleStories } from '../src/features/people/stories';
import { mappedMemories, placeFields } from '../src/features/places/model';
import { personalRow, travelRow } from '../src/features/discovery/model';
import { calculateDashboardCoreStats } from '../src/features/dashboard/dashboardCalculations';
import { calculateTravelMileage } from '../src/features/dashboard/travelInsightsCalculations';
import { calculateCountryVisits } from '../src/features/dashboard/countryVisitCalculations';
import type { Entry, Journey } from '../src/types/domain';

const ref = {ownerId:'me', personId:'one',displayName:'Ava'};
const location = {name:'Bay',latitude:0,longitude:0,mapboxPlaceId:'test',
  countrySource:'mapbox-search-box' as const,countryCode:'CA',countryName:'Canada'};
const personal = personalRow({id:'id',title:'Harbour',date:'2024-01-01',linked:true,revision:1,
  note:'never project this',story:'',extra:{peopleRefs:[ref,ref],location,journals:['two','three'],
    manualCountry:{countryName:'France',countryCode:'FR'},tags:'',mood:null,favourite:false,milestone:false}});
const entry = {id:'id',journeyId:'trip',title:'Harbour',date:'2026-02-02',story:'',tags:[],location,
  peopleRefs:[ref,{...ref,ownerId:'other'}],createdBy:'me'} as Entry;

it('counts one association per canonical Memory and owner/person pair across collections',()=>{
  const index = peopleStories([entry,entry],[personal,personal],[{ownerId:'me',id:'one',name:'New name'}]);
  expect(index.get('me:one')?.label).toBe('New name');
  expect(index.get('me:one')?.count).toBe(2);
  expect(index.get('me:one')?.rows.map(r=>r.date)).toEqual(['2026-02-02','2024-01-01']);
  expect(index.get('other:one')?.count).toBe(1);
  expect(index.get('other:one')?.label).toBe('Ava');
  expect(JSON.stringify(personal)).not.toContain('never project this');
});

it('removes withdrawn references without losing personal or same-ID peer entries',()=>{
  const peer = {...entry,journeyId:'second',peopleRefs:[ref]};
  expect(peopleStories([entry,peer],[personal],[]).get('me:one')?.count).toBe(3);
  const remaining = peopleStories([peer],[personal],[]);
  expect(remaining.has('other:one')).toBe(false);
  expect(remaining.get('me:one')?.count).toBe(2);
});

it('keeps both locations, deduplicates links and projects only pin fields',()=>{
  const pins = mappedMemories([personal,personal,travelRow(entry),{...personal,key:'bad',location:undefined}]);
  expect(pins.map(r=>r.country)).toEqual(['France','Canada']);
  expect(placeFields(location,'  Favourite  ')).toEqual({name:'Favourite',latitude:0,longitude:0});
  expect(()=>placeFields({...location,latitude:91},'Bad')).toThrow();
  expect(()=>placeFields({...location,longitude:Infinity},'Bad')).toThrow();
  expect(()=>placeFields(location,' ')).toThrow();
});

it('keeps personal locations outside travel days, distance, place counts and countries',()=>{
  const journeys = [{id:'trip',startDate:'2026-02-02',endDate:'2026-02-03'}] as Journey[];
  const entries = [entry];
  const metrics = () => [calculateDashboardCoreStats(journeys,entries,'me'),
    calculateTravelMileage(journeys,entries),calculateCountryVisits(entries)];
  const before = metrics();
  const merged = peopleStories(entries,[personal],[]).get('me:one')!;
  expect(mappedMemories(merged.rows)).toHaveLength(2);
  expect(metrics()).toEqual(before);
  expect(calculateCountryVisits(entries)).toHaveLength(1);
  expect(calculateDashboardCoreStats([],[],'me').daysCovered).toBe(0);
});
