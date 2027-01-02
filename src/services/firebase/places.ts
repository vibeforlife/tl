import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './firestore';
import { serverPages } from './pages';
import { placeFields, type Point } from '../../features/places/model';

export function myPlaces(uid:string) {
  const places = collection(db,'users',uid,'places');
  return {
    async list() {
      const result = await serverPages(places, item => ({
        id:item.id, ...placeFields({name:item.get('name'),latitude:item.get('latitude'),longitude:item.get('longitude')},item.get('name')),
      }));
      return result.sort((a,b) => a.name.localeCompare(b.name));
    },
    async save(point:Point, name:string, id?:string) {
      const data = {...placeFields(point,name),updatedAt:serverTimestamp()};
      if (id) await updateDoc(doc(places,id),data);
      else await addDoc(places,data);
    },
    remove: (id:string) => deleteDoc(doc(places,id)),
  };
}
