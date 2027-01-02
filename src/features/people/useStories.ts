import { useEffect, useMemo, useState } from 'react';
import { personalJournal } from '../../services/firebase/personal';
import { db } from '../../services/firebase/firestore';
import { listMyPeople } from '../../services/firebase/people';
import type { Entry, Person } from '../../types/domain';
import { personalRow, type Row } from '../discovery/model';
import { peopleStories } from './stories';

type Profile = Pick<Person,'id'|'ownerId'|'name'>;
type Snapshot = {books:{id:string;name:string}[]; uid:string; refresh:number; rows:Row[]; profiles:Profile[]; incomplete:boolean};

// Keep Journey data in live props, never in the asynchronous personal result.
// A revoked Journey disappears even if a Journal read is still in flight.
export function useStories(uid:string, entries:Entry[], refresh:number, profiles?:Profile[]) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const directory = !!profiles;
  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    const {signal} = controller;
    const store = personalJournal(db,uid);
    const personal = store.discovery(false,signal);
    const names = directory ? Promise.resolve([]) : listMyPeople(uid);
    void Promise.all([personal,names,directory ? store.journals() : []]).then(([result,people,books]) => {
      if (!signal.aborted) setSnapshot({uid,refresh,rows:result.items.map(personalRow), books:books.map(({id,name})=>({id,name})),
        profiles:people.map(({id,ownerId,name})=>({id,ownerId,name})),incomplete:result.incomplete});
    }).catch(() => {
      if (!signal.aborted) setSnapshot({uid,refresh,rows:[],books:[],profiles:[],incomplete:true});
    });
    return () => controller.abort();
  },[uid,refresh,directory]);
  const current = snapshot?.uid === uid && snapshot.refresh === refresh ? snapshot : undefined;
  const index = useMemo(() => peopleStories(entries,current?.rows ?? [],profiles ?? current?.profiles ?? []),
    [entries,current,profiles]);
  return {index, books:current?.books ?? [], loading:!current, incomplete:current?.incomplete};
}
