import assert from 'node:assert/strict'
import { env, stdout } from 'node:process'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'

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
  await editor.firestore().doc(entry).update({ title: 'Updated' })
  const data = (await read(viewer, entry)).data()
  assert.equal(data.title, 'Updated')
  assert.deepEqual(data.people, ['Legacy'])
  assert.equal(data.peopleRefs[0].personId, 'person')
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
  stdout.write('Passed entry, People, role, invitation and Relive checks\n')

  await upload(editor, photo)
  await file(viewer)
  await assertFails(upload(editor, photo, 'text/plain'))
  await assertFails(upload(viewer, journey + '/entries/day/viewer/image.jpg'))
  await assertFails(owner.storage().ref(photo).delete())
  await owner.firestore().doc(member('viewer')).delete()
  for (const user of [outsider, anonymous, viewer]) {
    await assertFails(read(user, journey))
    await assertFails(read(user, entry))
    await assertFails(list(user))
    await assertFails(file(user))
  }
  await editor.storage().ref(photo).delete()
  stdout.write('Passed Storage and membership revocation checks\n')
} finally {
  await suite.cleanup()
}
