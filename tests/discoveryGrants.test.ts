import { expect, it } from 'vitest';
import { grantedStreams } from '../src/services/firebase/pages';

const candidates = [{id:'lost'}, {id:'kept'}];
const kept = [{item:candidates[1],rows:['kept']}];
const denied = {code:'permission-denied'};

it('rechecks even a completed stream after a slower peer finishes loading', async () => {
  let allowed = true;
  const result = await grantedStreams(candidates, async id => {
    if (id === 'kept') {
      await Promise.resolve();
      allowed = false;
    }
    return [id];
  }, async id => id !== 'lost' || allowed, new Set());
  expect(result).toEqual(kept);
});

it('drops revocations delivered during the final verification of another Journey', async () => {
  const revoked = new Set<string>();
  const result = await grantedStreams(candidates, async id => [id], async id => {
    if (id === 'kept') revoked.add('lost');
    return true;
  }, revoked);
  expect(result).toEqual(kept);
});

it.each(['page','verification'])('isolates permission denial during %s', async stage => {
  const result = await grantedStreams(candidates, async id => {
    if (stage === 'page' && id === 'lost') throw denied;
    return [id];
  }, async id => {
    if (stage === 'verification' && id === 'lost') throw denied;
    return true;
  }, new Set());
  expect(result).toEqual(kept);
});
