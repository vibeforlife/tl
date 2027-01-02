import { located, type Row } from '../discovery/model';

export type Point = { name:string; latitude:number; longitude:number };
export type Place = Point & { id:string };

export function validPoint(point: Point) {
  return Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
}

export function mappedMemories(rows: Row[]) {
  return [...new Map(rows.filter(row => located(row) && row.location && validPoint(row.location))
    .map(row => [row.key,row])).values()];
}

export function placeFields(location: Point, name: string): Point {
  const label = name.trim();
  if (!label || label.length > 100 || !validPoint(location)) throw new Error('Enter a name and select a valid location.');
  // A saved pin is independent. Do not copy story, country attribution or a grant.
  return { name:label, latitude:location.latitude, longitude:location.longitude };
}
