import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { stdout } from 'node:process'
import { serverTimestamp } from 'firebase/firestore'
import { assertFails } from '@firebase/rules-unit-testing'
import { emptyExtras, personalJournal } from './personal.ts'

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
    stage = 'private journals'
    const book = {id:randomUUID(),name:'Days',description:'A year',icon:'D',colour:'#006655',state:'active',revision:0}
    await store.putJournal(book)
    await store.putJournal({...book,revision:1,name:'New days'})
    assert.equal((await store.journals()).find(j=>j.id===book.id).name,'New days')
    await assertFails(bob.doc('users/alice/journals/'+book.id).get())
    await assertFails(bob.doc('users/alice/journals/'+book.id).update({name:'Mine'}))
    await assertFails(store.putJournal({...book,id:'personal',revision:1,state:'archived'}))
    await assertFails(db.doc('users/alice/journals/'+book.id).delete())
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
    for (const patch of [{authorId:'bob'}, {source:'managed'}, {epoch:2}, {linkCount:0}, {state:'retired'}]) {
      await assertFails(db.doc(route).update(patch))
    }
    await assertFails(db.doc(receipt).update({resultingRevision:2}))
    await assertFails(db.doc(note).update({text:'silent'}))
    await assertFails(db.doc(link).update({date:'2026-05-05'}))
    stage = 'malformed atomic writes'
    // Match a real five-document update, corrupt just one invariant per attempt.
    const detail = 'users/alice/memoryDetails/'+id
    const previousDetail = (await db.doc(detail).get()).data()
    const previousRoute = (await db.doc(route).get()).data()
    const previousLink = (await db.doc(link).get()).data()
    const previousNote = (await db.doc(note).get()).data()
    for (const [target, patch] of [
      [detail,null], [detail,{mood:9}], [body,{peopleRefs:[{ownerId:'bob',personId:'x',displayName:'Fake'}]}],
      [body,{manualCountry:{countryCode:'CA',countryName:'Canada',source:'manual',assignedBy:'bob',assignedAt:serverTimestamp()}}],
      [body,{location:{latitude:92,longitude:0,name:'Place',mapboxPlaceId:'a'}}],
      [body, {authorId:'bob'}], [body, {journeyId:'trip'}], [body, {privateNote:'hidden'}],
      [body, {revision:4}], [route, {linkCount:0}], [route, {linkRevision:0}],
      [route, {authorId:'bob'}], ['transfer', {authorId:'bob'}], [route, {source:'managed'}], [route, {epoch:2}], [route, {lastOperationId:op}],
      [link, {date:'2026-03-03'}], [link, {memoryId:randomUUID()}],
      [note, {revision:1}], ['receipt', {resultingRevision:99}],
      ['receipt', {memoryId:randomUUID()}], ['receipt', {requestFingerprint:'forged'}],
      ['receipt', null], [route, null], [link, null], [note, null],
    ]) {
      const next = randomUUID()
      const step = {revision:2,updatedAt:serverTimestamp()}
      const batch = db.batch()
      for (const [path, value] of [
        [detail, {...previousDetail,revision:2}],
        [body, {...saved,...step,lastOperationId:next}],
        [route, {...previousRoute,...step,linkRevision:2,lastOperationId:next}],
        [link, {...previousLink,memoryRevision:2}],
        [note, {...previousNote,...step}],
        ['receipt', {action:'save',memoryId:id,epoch:1,resultingRevision:2,committedAt:serverTimestamp()}],
      ]) {
        if (path === target && !patch) continue
        const ref = db.doc(path === 'receipt' ? 'users/alice/operations/'+next : path)
        const transfer = target === 'transfer' && (path === route || path === body)
        batch.set(ref, path === target || transfer ? {...value,...patch} : value)
      }
      await assertFails(batch.commit())
    }
    assert.equal((await store.read(id)).revision,1)
    assert.equal((await db.doc(route).get()).data().authorId,'alice')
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
    stage = 'draft note isolation and cancel'
    const edit = {...edited,revision:3,linked:false,note:'Draft only'}
    const draftOp = randomUUID()
    const version = await store.writeDraft(edit,draftOp,0)
    const secondSession = personalJournal(suite.authenticatedContext('alice').firestore(),'alice')
    const opened = await secondSession.openEditor(id,false)
    assert.deepEqual(opened.draft,{memory:edit,op:draftOp,version})
    await assert.rejects(secondSession.writeDraft(edit,randomUUID(),0),/changed elsewhere/)
    await assertFails(bob.doc('users/alice/drafts/'+id).get())
    await assertFails(bob.collection('users/alice/drafts').limit(25).get())
    await assert.rejects(store.writeDraft(edit,draftOp,0),/changed elsewhere/)
    assert.equal((await store.read(id)).note,'Changed')
    assert.equal((await store.draftPage()).drafts[0].memory.note,'Draft only')
    await store.writeDraft(edit,draftOp,version,true)
    assert.equal((await store.read(id)).note,'Changed')
    await assert.rejects(secondSession.openEditor(id,true),/no longer available/)
    assert.equal((await secondSession.openEditor(id,false)).memory.note,'Changed')
    stage = 'resume interrupted submission'
    const attempt = randomUUID()
    const fresh = {...input,id:randomUUID(),title:'',note:'Just a note'}
    await store.writeDraft(fresh,attempt,0)
    const resumed = (await personalJournal(db,'alice').draftPage()).drafts[0]
    stage = "concurrent submit"
    const submit = () => store.save(resumed.memory,resumed.op,resumed.version)
    assert.deepEqual(await Promise.all([submit(),submit()]),[1,1])
    assert.equal(await submit(),1)
    assert.equal((await store.draftPage()).drafts.length,0)
    assert.equal((await store.page(true)).items.length,1)
    await assert.rejects(store.save({...fresh,id:randomUUID(),note:''},randomUUID()),/Add a title/)
    stage = 'multi journal'
    const second = {...book,id:randomUUID(),name:'Second'}
    await store.putJournal(second)
    const person = {ownerId:'alice',personId:'friend',displayName:'Ava'}
    await db.doc('users/alice/people/friend').set({ownerId:'alice',name:'Ava',normalizedName:'ava',aliases:['A']})
    const extra = {...emptyExtras,journals:[book.id,second.id],mood:4,favourite:true,milestone:true,tags:'lake, summer',
      peopleRefs:[person],manualCountry:{countryCode:'CA',countryName:'Canada'},
      location:{name:'Lake',latitude:45,longitude:-70,mapboxPlaceId:'fixture',countrySource:'mapbox-search-box',countryName:'United States',countryCode:'US'}}
    const full = {...input,id:randomUUID(),extra,date:'2027-01-01'}
    const operation = randomUUID()
    await store.writeDraft(full,operation,0)
    assert.deepEqual((await store.draftPage()).drafts[0].memory.extra,extra)
    await store.save(full,operation,1)
    await store.save(full,operation,1)
    await assert.rejects(store.save({...full,extra:{...extra,mood:2}},operation),/changed/)
    assert.equal((await store.page(false)).items.filter(m=>m.id===full.id).length,1)
    assert.deepEqual((await store.page(book.id)).items[0].extra,extra)
    const customLink = 'users/alice/journals/'+book.id+'/links/'+full.id
    for (const path of ['users/alice/memoryDetails/'+full.id,customLink,'memories/'+full.id]) {
      await assertFails(bob.doc(path).get())
      await assertFails(bob.doc(path).set({favourite:true}))
      await assertFails(db.doc(path).delete())
    }
    const r = db.doc('memoryRoutes/'+full.id)
    assert.equal((await r.get()).data().linkCount,3)
    await assertFails(r.update({customIds:[],linkCount:1}))
    stage = 'stale route with otherwise complete links'
    const detailsRef = db.doc('users/alice/memoryDetails/'+full.id)
    const before = (await db.doc('memories/'+full.id).get()).data()
    await suite.withSecurityRulesDisabled(async admin => {
      await admin.firestore().doc(r.path).update({revision:2})
      await admin.firestore().doc(detailsRef.path).update({pending:true})
    })
    await assertFails(detailsRef.update({pending:false}))
    assert.equal(await secondSession.repair(),true)
    const partial = await secondSession.page(true)
    assert.ok(partial.incomplete)
    assert.equal(partial.items.length,1)
    assert.ok((await detailsRef.get()).data().pending)
    assert.deepEqual((await detailsRef.get()).data().selectedJournalIds,extra.journals)
    assert.deepEqual((await db.doc('memories/'+full.id).get()).data(),before)
    stage = 'interrupted link repair'
    // Restore the checkpoint immediately after the body commit and first link.
    await suite.withSecurityRulesDisabled(async admin => {
      const batch = admin.firestore().batch()
      batch.delete(admin.firestore().doc(customLink))
      batch.update(admin.firestore().doc('memoryRoutes/'+full.id),{revision:1,customIds:[second.id],linkCount:2})
      batch.update(admin.firestore().doc('users/alice/memoryDetails/'+full.id),{pending:true})
      await batch.commit()
    })
    await assertFails(db.doc('users/alice/memoryDetails/'+full.id).update({pending:false}))
    assert.equal(await secondSession.repair(),false)
    assert.equal(await secondSession.repair(),false)
    assert.equal((await detailsRef.get()).data().pending,false)
    assert.equal((await r.get()).data().linkCount,3)
    assert.equal((await store.page(book.id)).items.length,1)
    stage = 'archive and reindex'
    await store.putJournal({...book,revision:2,state:'archived'})
    const moved = {...full,date:'2025-01-01',revision:1}
    await store.save(moved,randomUUID())
    assert.equal((await store.page(true)).items.at(-1).id,full.id)
    assert.equal((await store.page(second.id)).items[0].date,moved.date)
    assert.equal((await store.page(book.id)).items[0].id,full.id)
    await store.save({...moved,linked:false,revision:2,extra:{...extra,journals:[]}},randomUUID())
    assert.equal((await store.page(second.id)).items.length,0)
    assert.equal((await r.get()).data().linkCount,0)
    assert.equal((await store.page(false)).items.at(-1).id,full.id)
    stage = 'Home projections'
    const recent = (await store.previews('memories',3)).items
    assert.equal(recent.length,3)
    assert.equal(recent.filter(item=>item.id===full.id).length,1)
    assert.ok(recent.every(item=>!('story' in item || 'note' in item || 'privateTags' in item)))
    const books = (await store.previews('journals',3)).items
    assert.ok(books.some(item=>item.id===second.id))
    assert.ok(!books.some(item=>item.id===book.id))
    assert.equal((await personalJournal(bob,'bob').previews('memories',3)).items.length,0)
    assert.equal((await personalJournal(bob,'bob').previews('journals',3)).items.length,0)
    await assertFails(personalJournal(bob,'alice').previews('memories',3))
    await assertFails(personalJournal(bob,'alice').previews('journals',3))
    stage = 'bounded maximum'
    const journals = [second.id]
    for (let i=0;i<3;i++) {
      const id = randomUUID()
      await store.putJournal({...book,id})
      journals.push(id)
    }
    const peopleRefs = [person]
    for (const key of ['two','three']) {
      await db.doc('users/alice/people/'+key).set({ownerId:'alice',name:key,normalizedName:key,aliases:[]})
      peopleRefs.push({...person,personId:key,displayName:key})
    }
    const max = {...full,id:randomUUID(),extra:{...extra,journals,peopleRefs,tags:'1,2,3,4,5,6,7,8'}}
    await store.save(max,randomUUID())
    assert.equal((await store.read(max.id)).extra.journals.length,4)
    stage = 'full unresolved page followed by a recoverable record'
    const ids = Array.from({length:26},(_,i)=>i.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000')
    const last = ids[25]
    const checkpoint = async (keys, stale) => suite.withSecurityRulesDisabled(async admin => {
      const fixture = admin.firestore()
      const batch = fixture.batch()
      for (const key of keys) {
        const route = fixture.doc('memoryRoutes/'+key)
        if (!stale) {
          batch.update(route,{revision:1})
          continue
        }
        batch.set(fixture.doc('memories/'+key),before)
        batch.set(route,{source:'personal',authorId:'alice',state:'active',epoch:1,
          revision:key===last ? 1 : 2,customIds:[],linkCount:0,linkRevision:1})
        batch.set(fixture.doc('users/alice/memoryDetails/'+key),{revision:1,pending:true,selectedJournalIds:[second.id]})
      }
      await batch.commit()
    })
    await checkpoint(ids,true)
    await secondSession.initialize()
    const pass = secondSession.repair()
    assert.equal(secondSession.repair(),pass)
    assert.equal(await pass,true)
    const pending = db.collection('users/alice/memoryDetails').where('pending','==',true).limit(25)
    assert.deepEqual((await pending.get()).docs.map(doc=>doc.id),ids.slice(0,25))
    assert.equal((await db.doc('memoryRoutes/'+last).get()).data().linkCount,0)
    assert.ok((await secondSession.page(true)).items.length)
    assert.equal(await secondSession.repair(),true)
    assert.equal((await db.doc('memoryRoutes/'+last).get()).data().linkCount,1)
    assert.equal(await secondSession.repair(),true)
    await checkpoint(ids.slice(0,25),false)
    assert.equal(await secondSession.repair(),false)
    assert.equal(await secondSession.repair(),false)
    assert.equal((await pending.get()).size,0)
    for (const key of ids) {
      const published = (await db.doc('memoryRoutes/'+key).get()).data()
      assert.equal(published.linkCount,1)
      assert.equal(published.linkRevision,2)
      assert.deepEqual(published.customIds,[second.id])
      assert.equal((await db.doc('users/alice/journals/'+second.id+'/links/'+key).get()).data().memoryRevision,1)
    }
    stage = 'Discovery follows server cursors and excludes notes'
    const signal = new globalThis.AbortController().signal
    const all = await store.discovery(false,signal)
    assert.ok(all.items.length > 25)
    assert.ok(ids.every(key=>all.items.some(item=>item.id===key)))
    assert.ok(all.items.every(item=>!item.note))
    const scoped = await store.discovery(second.id,signal)
    assert.ok(ids.every(key=>scoped.items.some(item=>item.id===key)))
    await assertFails(personalJournal(bob,'alice').discovery(false,signal))
    const cancelled = new globalThis.AbortController()
    cancelled.abort()
    await assert.rejects(store.discovery(false,cancelled.signal),{name:'AbortError'})
    stdout.write('Passed private Memory contract\n')
  } catch (error) {
    stdout.write('::error::Personal tests failed at ' + stage + ' ' + error.message.slice(0,1600).replaceAll('\n',' ') + '\n')
    throw error
  }
}
