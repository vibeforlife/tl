import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { stdout } from 'node:process'
import { assertFails } from '@firebase/rules-unit-testing'
import { personalJournal } from './personal.ts'

export async function verifyPersonal(suite) {
  let stage = 'initialize'
  try {
    const db = suite.authenticatedContext('alice').firestore()
    const bob = suite.authenticatedContext('bob').firestore()
    const store = personalJournal(db, 'alice')
    const journal = 'users/alice/journals/personal'
    const id = randomUUID()
    const op = randomUUID()
    const body = 'memories/' + id
    const route = 'memoryRoutes/' + id
    const link = journal + '/links/' + id
    const note = 'users/alice/privateNotes/memory/items/' + id
    const receipt = 'users/alice/operations/' + op
    await Promise.all([store.initialize(), store.initialize()])
    await assertFails(bob.doc(journal).get())
    await assertFails(db.doc(journal).delete())
    stage = 'atomic create and replay'
    const input = { id, date: '2026-01-02', title: 'Snow', story: '', note: 'Synthetic', revision: 0, linked: true }
    assert.equal(await store.save(input, op), 1)
    assert.equal(await store.save(input, op), 1)
    await assert.rejects(store.save({ ...input, note: 'New' }, op), /changed/)
    await assertFails(store.save(input, randomUUID()))
    stage = 'cross-account'
    for (const path of [body, route, link, note, receipt]) {
      await assertFails(bob.doc(path).get())
      await assertFails(bob.doc(path).set({authorId:'bob'}))
      await assertFails(db.doc(path).delete())
    }
    await assertFails(bob.collection('memories').where('authorId','==','alice').limit(25).get())
    stage = 'forged writes'
    const saved = (await db.doc(body).get()).data()
    assert.equal('note' in saved, false)
    for (const patch of [{authorId:'bob'}, {journeyId:'trip'}, {revision:3}, {story:'changed'}, {id:'fake'}]) {
      await assertFails(db.doc(body).update(patch))
    }
    for (const patch of [{source:'managed'}, {epoch:2}, {linkCount:0}, {state:'retired'}]) {
      await assertFails(db.doc(route).update(patch))
    }
    await assertFails(db.doc(receipt).update({resultingRevision:2}))
    await assertFails(db.doc(note).update({text:'silent'}))
    await assertFails(db.doc(link).update({date:'2026-05-05'}))
    stage = 'date and timeline'
    const edited = {...input, date:'2026-02-02', revision:1, note:'Changed'}
    await store.save(edited, randomUUID())
    await assert.rejects(store.save(edited, randomUUID()), /changed elsewhere/)
    assert.deepEqual((await store.page(true)).items, [{...edited, revision:2}])
    stage = 'unlink and all'
    await store.save({...edited, revision:2, linked:false}, randomUUID())
    assert.equal((await store.page(true)).items.length, 0)
    assert.deepEqual((await store.page(false)).items, [{...edited, revision:3, linked:false}])
    assert.equal((await personalJournal(bob,'bob').page(false)).items.length, 0)
    stdout.write('Passed private Memory contract\n')
  } catch (error) {
    stdout.write('::error::Personal tests failed at ' + stage + ' ' + error.message.slice(0,400).replaceAll('\n',' ') + '\n')
    throw error
  }
}
