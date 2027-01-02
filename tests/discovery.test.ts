import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/types/domain';
import { selectCollections, initial, located, personalRow, select, travelRow, values } from '../src/features/discovery/model';

const memory = { id:'same', title:'Coast', date:'2025-01-02', story:'A bright morning',
  linked:true, revision:1, note:'hidden', draftNote:'unfinished', edited:15 };
const person = {personId:'one',ownerId:'owner',displayName:'Ava'};
const personal = personalRow({...memory,extra:{journals:['two'], tags:'blue, sea', peopleRefs:[person],
  location:{name:'Harbour',latitude:0,longitude:0,mapboxPlaceId:'x',countrySource:'mapbox-search-box',
    countryName:'France',countryCode:'FR'}, manualCountry:{countryName:'Canada',countryCode:'CA'},
  favourite:true,milestone:true,mood:4}});
const trip = travelRow({id:'same',title:'Coast',date:memory.date,journeyId:'journey',
  peopleRefs:[{...person,ownerId:'other'}],tags:[],photo:{url:'photo',storagePath:'path'}} as Entry);

describe('Discovery', () => {
  it('deduplicates canonical IDs across journals and preserves distinct entry paths', () => {
    const other = travelRow({...trip.travel!,journeyId:'another'});
    expect(select([personal,personal,trip,other,trip],initial)).toHaveLength(3);
    expect(values(personal).Journal).toEqual(['personal','two']);
    expect(values({...trip,journals:['two']}).Source).toEqual(['Both']);
  });
  it('omits notes, drafts and unassigned country data and searches authorized fields', () => {
    expect(JSON.stringify(personal)).not.toMatch(/hidden|unfinished/);
    for (const term of ['AVA','morning','blue','Canada','harbour']) {
      expect(select([personal],{...initial,term})).toHaveLength(1);
    }
    expect(personal.country).toBe('Canada');
    expect(personalRow(memory).country).toBeUndefined();
    expect(select([personal],{...initial,term:'hidden'})).toHaveLength(0);
  });
  it('combines inclusive dates and multiple facets, matching stable references', () => {
    const rows = [personal,trip];
    expect(select(rows,{...initial,from:memory.date,to:memory.date,picks:{
      Country:['Canada'], People:['owner:one'], Mood:['4'], Tags:['red','sea'], Favourite:['Yes'],
      Milestone:['Yes'], Source:['Journal'], Journal:['two'],Photo:['Without photo'],
    }})).toEqual([personal]);
    expect(select(rows,{...initial,picks:{People:['owner:one']}})).toEqual([personal]);
    expect(select(rows,{...initial,picks:{Journey:['journey'],Photo:['With photo']}})).toEqual([trip]);
    expect(select(rows,{...initial,to:'2025-01-01'})).toHaveLength(0);
    expect(select(rows,initial)).toHaveLength(2);
  });
  it('retains missing media for timeline and calendar, maps zero coordinates', () => {
    expect([trip,personal,personalRow(memory)].filter(located)).toEqual([personal]);
    expect(located({...personal,location:{...personal.location!,latitude:NaN}})).toBe(false);
  });
  it('sorts by experience or edit date and finds late matches', () => {
    const last = personalRow({...memory,id:'last',date:'2020-05-01',edited:99,title:'Old ferry'});
    const rows = [...Array.from({length:26},(_,i)=>({...personal,key:String(i)})),last];
    expect(select(rows,initial).at(-1)).toBe(last);
    for (const sort of ['Oldest first','Recently edited']) expect(select(rows,{...initial,sort})[0]).toBe(last);
    expect(select(rows,{...initial,term:'ferry'})).toEqual([last]);
  });
});

describe('R5 collection lists', () => {
  const first = {id:'old',item:'old',title:'Northern lights',description:'Winter',date:1,edited:20,rows:[personal]};
  const other = {...personal, key:'other', people:[{...person,ownerId:'other'}]};
  const second = {...first,id:'new',item:'new',title:'Island',description:'Summer',date:2,edited:10,
    rows:[other,{...personal,country:'France'}]};
  const list = [first,second];
  it('requires the same Memory for stable People, country, date and tags', () => {
    expect(selectCollections(list,{...initial,term:'Morning',from:memory.date,to:memory.date,
      picks:{Country:['Canada'],People:['owner:one'],Tags:['blue','green']}})).toEqual(['old']);
    expect(selectCollections(list,{...initial,term:'Island',picks:{People:['missing:id']}})).toEqual([]);
    expect(selectCollections(list,{...initial,term:'summer'})).toEqual(['new']);
    expect(selectCollections(list,{...initial,term:'France'})).toEqual(['new']);
  });
  it('finds an associated match past 25 collections and restores empty collections on reset', () => {
    const all = [...Array.from({length:25},(_,i)=>({...second,id:String(i),item:String(i),rows:[]})),first];
    expect(selectCollections(all,{...initial,term:'Ava'})).toEqual(['old']);
    expect(selectCollections(all,initial)).toHaveLength(26);
  });
  it('sorts by collection dates independently of Memory dates', () => {
    expect(selectCollections(list,initial)).toEqual(['new','old']);
    for (const sort of ['Oldest first','Recently edited']) {
      expect(selectCollections(list,{...initial,sort})).toEqual(['old','new']);
    }
  });
  it('matches country and People for Journey rows without changing manual provenance', () => {
    const row = travelRow({...trip.travel!,manualCountry:{countryName:'Canada',countryCode:'CA',
      source:'manual',assignedBy:'owner',assignedAt:trip.travel!.createdAt}});
    expect(selectCollections([{...first,rows:[row]}],{...initial,term:'Ava',
      picks:{Country:['Canada'],People:['other:one'],Photo:['With photo']}})).toEqual(['old']);
  });
});
