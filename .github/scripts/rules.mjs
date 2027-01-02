import { verifyPersonal } from './personal.mjs'
import { serverTimestamp } from 'firebase/firestore'
import assert from 'node:assert/strict'
import { env, stdout } from 'node:process'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'

const { URL, fetch } = globalThis
assert.equal(env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8180')
assert.equal(env.FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1:9199')
const suite = await initializeTestEnvironment({
  projectId: 'demo-tl',
  firestore: { host: '127.0.0.1', port: 8180 },
  storage: { host: '127.0.0.1', port: 9199 },
})
const journey = 'journeys/trip'
const entry = journey + '/entries/day'
const member = uid => journey + '/members/' + uid
const photo = journey + '/entries/day/editor/image.jpg'
const profile = 'users/owner/people/person'
const relive = journey + '/relives/story'
const invitation = 'invitations/test'
const upload = (user, path, contentType = 'image/jpeg') =>
  user.storage().ref(path).put(new Uint8Array([1, 2, 3]), { contentType })
const read = (user, path) => user.firestore().doc(path).get({ source: 'server' })
const file = user => user.storage().ref(photo).getMetadata()
const list = user => user.firestore().collection(journey + '/entries').get({ source: 'server' })
try {
  await verifyPersonal(suite)
  const [owner, editor, viewer, outsider] = ['owner', 'editor', 'viewer', 'outsider']
    .map(uid => suite.authenticatedContext(uid))
  const anonymous = suite.unauthenticatedContext()
  await suite.withSecurityRulesDisabled(async admin => {
    const db = admin.firestore()
    const batch = db.batch()
    batch.set(db.doc(journey), { createdBy: 'owner' })
    for (const role of ['owner', 'editor', 'viewer']) {
      batch.set(db.doc(member(role)), { uid: role, role })
    }
    batch.set(db.doc(entry), {
      createdBy: 'owner', title: 'Fixture', date: '2026-01-01', story: 'Test',
      people: ['Legacy'], peopleRefs: [{ ownerId: 'owner', personId: 'person', displayName: 'A' }],
      tags: [], costs: [],
    })
    batch.set(db.doc(profile), { ownerId: 'owner', name: 'A' })
    batch.set(db.doc(relive), { ownerId: 'owner' })
    batch.set(db.doc(invitation), { journeyId: 'trip' })
    await batch.commit()
  })
  // The scratch directory contains unmodified application services and a test-only db binding.
  globalThis.fixtureDb = owner.firestore()
  const { updateEntry, listJourneyEntries } = await import('./entries.ts')
  const { deleteJourney, getJourneyMember } = await import('./journeys.ts')
  const { grantedStreams } = await import('./pages.ts')
  // Revoke after page two returns, before the other stream can complete.
  const lost = 'journeys/withdrawn'
  await suite.withSecurityRulesDisabled(async admin => {
    const db = admin.firestore()
    const batch = db.batch()
    batch.set(db.doc(lost), {createdBy:'fixture'})
    batch.set(db.doc(lost+'/members/owner'), {uid:'owner',role:'viewer'})
    for (let i=0; i<26; i++) batch.set(db.doc(lost+'/entries/'+i),{title:'Withdrawn',date:'2026-01-01'})
    await batch.commit()
  })
  assert.equal((await getJourneyMember('withdrawn','owner')).role,'viewer')
  const accessible = await grantedStreams([{id:'withdrawn'},{id:'trip'}], async id => {
    const rows = await listJourneyEntries(id)
    if (id === 'withdrawn') {
      assert.equal(rows.length,26)
      await suite.withSecurityRulesDisabled(admin => admin.firestore().doc(lost+'/members/owner').delete())
    }
    return rows
  }, async id => (await getJourneyMember(id,'owner'))?.uid === 'owner', new Set())
  assert.deepEqual(accessible.map(s=>s.item.id),['trip'])
  assert.deepEqual(accessible[0].rows.map(row=>row.id),['day'])
  await assertFails(listJourneyEntries('withdrawn'))
  stdout.write('Passed Discovery revocation after page two with an authorized peer\n')
  const {createPersonProfile} = await import('./people.ts')
  const attempts = await Promise.allSettled(['Alex Lee',' ALEX  lee '].map(name =>
    createPersonProfile('owner',{name,aliases:['Lex']})))
  assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1)
  await assert.rejects(createPersonProfile('owner',{name:'Lex',aliases:[]}),/already exists/)
  const competing = await Promise.allSettled([
    createPersonProfile('owner',{name:'First',aliases:['River Bank']}),
    createPersonProfile('owner',{name:'Second',aliases:['  RIVER   bank ']}),
  ])
  assert.equal(competing.filter(result=>result.status==='fulfilled').length,1)
  assert.match(competing.find(result=>result.status==='rejected').reason.message,/already exists/)
  await assert.rejects(createPersonProfile('owner',{name:'Third',aliases:[' alex  LEE ']}),/already exists/)
  await assert.rejects(createPersonProfile('owner',{name:'Fourth',aliases:['LEX']}),/already exists/)
  const own = owner.firestore()
  const personPath = 'users/owner/people/m5'
  const placePath = 'users/owner/places/home'
  const privateProfile = {ownerId:'owner',name:'Ava',aliases:['A'],normalizedName:'ava',
    notes:'Fixture note',relationship:'Walking club',birthday:'2001-02-03'}
  const saved = {name:'Home',latitude:42,longitude:-71,updatedAt:serverTimestamp()}
  await own.doc(personPath).set(privateProfile)
  await own.doc(placePath).set(saved)
  await own.doc(placePath).update({name:'Home base',updatedAt:serverTimestamp()})
  assert.equal((await own.collection('users/owner/places').limit(25).get({source:'server'})).size,1)
  await assertFails(own.collection('users/owner/places').limit(26).get({source:'server'}))
  for (const user of [anonymous, outsider, viewer, editor]) {
    for (const path of [personPath,placePath]) {
      await assertFails(read(user,path))
      await assertFails(user.firestore().doc(path).delete())
      await assertFails(user.firestore().doc(path).set(path===placePath ? saved : privateProfile))
    }
    await assertFails(user.firestore().collection('users/owner/places').limit(25).get({source:'server'}))
  }
  await assertFails(own.doc(personPath).update({birthday:'not a date'}))
  await assertFails(own.doc(personPath).update({relationship:'x'.repeat(61)}))
  await assertFails(own.doc(personPath).update({photo:'private'}))
  await assertFails(own.doc(placePath).set({...saved,latitude:91}))
  await assertFails(own.doc(placePath).set({...saved,story:'forbidden'}))
  await own.doc(placePath).delete()
  stdout.write('Passed M5 owner-only place and profile boundaries\n')
  const original = (await read(owner, entry)).data()
  await updateEntry('trip', 'day', {
    ...original, title: 'Updated', time: '', highlight: '', memoryType: '',
  })
  await editor.firestore().doc(entry).update({ story: 'Edited' })
  const data = (await read(viewer, entry)).data()
  assert.equal(data.title, 'Updated')
  assert.deepEqual(data.people, ['Legacy'])
  assert.deepEqual(data.peopleRefs, original.peopleRefs)
  assert.equal(data.story, 'Edited')
  assert.equal((await list(viewer)).size, 1)
  await assertFails(viewer.firestore().doc(entry).update({ title: 'Denied' }))
  await assertFails(viewer.firestore().doc(entry).delete())
  await assertFails(editor.firestore().doc(entry).update({ createdBy: 'editor' }))
  await assertFails(editor.firestore().doc(entry).update({
    manualCountry: { assignedBy: 'owner', countryCode: 'US', countryName: 'USA', source: 'manual', assignedAt: new Date() },
  }))
  assert.ok((await read(owner, profile)).exists)
  assert.ok((await read(owner, relive)).exists)
  await assertFails(read(owner, invitation))
  for (const user of [viewer, editor, outsider, anonymous]) {
    await assertFails(read(user, profile))
    await assertFails(read(user, relive))
    await assertFails(user.firestore().doc(member('viewer')).update({ role: 'owner' }))
  }
  await assertFails(editor.firestore().doc(relive).update({ title: 'Forbidden' }))
  await assertFails(viewer.firestore().doc(relive).delete())
  await assertFails(outsider.firestore().doc(relive).delete())
  const edit = patch => editor.firestore().doc(entry).update(patch)
  await assertFails(edit({ location: { name: 'Test', latitude: 0, longitude: 0,
    countrySource: 'inferred', countryName: 'Test', countryCode: 'US' } }))
  await assertFails(edit({ peopleRefs: Array(101).fill('invalid') }))
  const index = outsider.firestore().doc('users/outsider/journeys/trip')
  await assertFails(index.set({ role: 'owner' }))
  await suite.withSecurityRulesDisabled(admin => admin.firestore().doc(index.path).set({ role: 'viewer' }))
  await index.update({ role: 'owner' })
  await assertFails(read(outsider, journey))
  await assertFails(outsider.firestore().doc(entry).delete())

  // Characterize baseline defects separately. A rules fix must update these expectations explicitly.
  await edit({ peopleRefs: ['invalid'] })
  assert.deepEqual((await read(viewer, entry)).data().peopleRefs, ['invalid'])
  await edit({ peopleRefs: original.peopleRefs })
  await owner.firestore().doc(member('viewer')).update({ role: 'invalid' })
  assert.ok((await read(viewer, entry)).exists)
  await assertFails(viewer.firestore().doc(entry).delete())
  await owner.firestore().doc(member('viewer')).update({ role: 'viewer' })
  stdout.write('::warning::Baseline permits malformed People refs and invalid-role reads.\n')
  stdout.write('Passed entry, People, role, invitation and Relive checks\n')

  // Probe token replay against a closed path. Never print or persist the token.
  const privatePath = 'users/owner/memories/fixture/photos/v1'
  await assertFails(upload(owner,privatePath))
  await suite.withSecurityRulesDisabled(async admin => {
    await upload(admin,privatePath)
    const ref = admin.storage().ref(privatePath)
    for (const actor of [outsider,anonymous]) {
      await assertFails(actor.storage().ref(privatePath).getMetadata())
      await assertFails(upload(actor,privatePath))
    }
    const url = new URL(await ref.getDownloadURL())
    assert.equal(url.origin,'http://127.0.0.1:9199')
    const replay = await fetch(url,{redirect:'error'})
    assert.equal(replay.status,200)
    assert.deepEqual([...new Uint8Array(await replay.arrayBuffer())],[1,2,3])
    stdout.write('::warning::Private fixture token replay succeeded despite closed SDK path. Photos disabled.\n')
    await ref.delete()
  })
  await upload(editor, photo)
  await file(viewer)
  await assertFails(upload(editor, photo, 'text/plain'))
  await assertFails(upload(viewer, journey + '/entries/day/viewer/image.jpg'))
  await assertFails(owner.storage().ref(photo).delete())
  await assertFails(upload(editor, journey + '/entries/day/owner/image.jpg'))
  await assertFails(editor.storage().ref(photo + '.large').put(
    new Uint8Array(20 * 1024 * 1024 + 1), { contentType: 'image/jpeg' }))
  const copied = new URL(await viewer.storage().ref(photo).getDownloadURL())
  assert.equal(copied.origin, 'http://127.0.0.1:9199')
  assert.ok(copied.searchParams.has('token'))
  async function fetchCopy() {
    const result = await fetch(copied, { redirect: 'error' })
    assert.equal(result.status, 200)
    assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [1, 2, 3])
  }
  await fetchCopy()
  await owner.firestore().doc(member('viewer')).delete()
  for (const user of [outsider, anonymous, viewer]) {
    await assertFails(read(user, journey))
    await assertFails(read(user, entry))
    await assertFails(list(user))
    await assertFails(file(user))
  }
  await fetchCopy()
  stdout.write('::warning::Baseline copied URL returned fixture bytes after viewer revocation.\n')
  await editor.storage().ref(photo).delete()
  // Emulator checks authorization before existence. Probe both anonymous and authorized paths.
  assert.equal((await fetch(copied, { redirect: 'error' })).status, 403)
  await assert.rejects(file(editor), { code: 'storage/object-not-found' })

  // Interrupt after index deletion, before membership removal. Reconcile from a synthetic snapshot.
  const ownerIndex = 'users/owner/journeys/trip'
  const snapshot = { role: 'owner', joinedAt: new Date(0) }
  await suite.withSecurityRulesDisabled(admin => admin.firestore().doc(ownerIndex).set(snapshot))
  await owner.firestore().doc(ownerIndex).delete()
  assert.ok((await read(owner, entry)).exists)
  assert.ok((await read(editor, member('editor'))).exists)
  await suite.withSecurityRulesDisabled(async admin => {
    for (let i = 0; i < 2; i++) await admin.firestore().doc(ownerIndex).set(snapshot)
  })
  assert.equal((await read(owner, ownerIndex)).data().role, 'owner')
  await upload(editor, photo)
  await deleteJourney('trip')
  await assertFails(file(editor))
  await suite.withSecurityRulesDisabled(async admin => {
    for (const path of [ownerIndex, journey, entry, member('editor'), member('owner')]) {
      assert.equal((await read(admin, path)).exists, false)
    }
    for (const path of [relive, invitation, index.path]) assert.ok((await read(admin, path)).exists)
    assert.equal(Number((await file(admin)).size), 3)

    // A missing parent does not invalidate a stranded membership.
    const db = admin.firestore()
    await db.doc(member('editor')).set({ uid: 'editor', role: 'editor' })
    await db.doc(entry).set(original)
  })
  assert.ok((await read(editor, entry)).exists)
  await file(editor)
  await suite.withSecurityRulesDisabled(async admin => {
    const db = admin.firestore()
    for (const path of [member('editor'), entry, relive, invitation, index.path]) {
      await db.doc(path).delete()
      assert.equal((await read(admin, path)).exists, false)
    }
    await admin.storage().ref(photo).delete()
  })
  await assertFails(read(editor, entry))
  stdout.write('::warning::Baseline deletion leaves photo, Relive and invite. Stale membership still grants access.\n')
  stdout.write('Passed Storage and membership revocation checks\n')
} catch (error) {
  const line = error.stack?.match(/rules.mjs:(\d+)/)?.[1]
  stdout.write('::error::Emulator check failed at rules.mjs line ' + line + ' (' + error.code + ')\n')
  throw error
} finally {
  await suite.cleanup()
}
