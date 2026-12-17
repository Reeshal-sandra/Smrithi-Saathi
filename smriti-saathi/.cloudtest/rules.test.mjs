// End-to-end check of the security rules against the local emulators:
// the in-charge person, a shared tablet, a family member, and a stranger.
import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInAnonymously } from 'firebase/auth'
import * as fs from 'firebase/firestore'

const cfg = { apiKey: 'demo-key', projectId: 'demo-smriti', appId: 'demo-app', authDomain: 'x' }
let n = 0
async function client(name) {
  const app = initializeApp(cfg, name + ++n)
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = fs.getFirestore(app); fs.connectFirestoreEmulator(db, '127.0.0.1', 8080)
  return { auth, db }
}
let pass = 0, fail = 0
async function expect(label, shouldWork, fn) {
  let ok
  try { await fn(); ok = true } catch (e) { ok = false; if (shouldWork) console.log('   ', e.code || e.message) }
  if (ok === shouldWork) { pass++; console.log('PASS', label) } else { fail++; console.log('FAIL', label, '(expected', shouldWork ? 'allowed)' : 'denied)') }
}
const stamp = Date.now()
const later = () => fs.Timestamp.fromMillis(Date.now() + 3e6)
const pw = 'test-' + stamp
const cg = await client('cg'); const cgUser = (await createUserWithEmailAndPassword(cg.auth, `cg${stamp}@test.dev`, pw)).user
const fm = await client('fm'); const fmUser = (await createUserWithEmailAndPassword(fm.auth, `fm${stamp}@test.dev`, pw)).user
const st = await client('st'); const stUser = (await createUserWithEmailAndPassword(st.auth, `st${stamp}@test.dev`, pw)).user
const tab = await client('tab'); const tabUser = (await signInAnonymously(tab.auth)).user
const tab2 = await client('tab2'); const tab2User = (await signInAnonymously(tab2.auth)).user
const hid = cgUser.uid
const home = fs.doc(cg.db, 'homes', hid)

// ---- the home and its residents
await expect('in-charge creates the home', true, () => fs.setDoc(home, { ownerUid: hid, name: 'Test Home', tablets: [], tabletCode: null, residents: {} }))
await expect('stranger cannot create a home for someone else', false, () => fs.setDoc(fs.doc(st.db, 'homes', hid + 'x'), { ownerUid: hid + 'x', tablets: [] }))
await expect('home cannot start with tablets already in it', false, () => fs.setDoc(fs.doc(st.db, 'homes', stUser.uid), { ownerUid: stUser.uid, tablets: [tabUser.uid] }))
const fam = fs.doc(fs.collection(cg.db, 'families')); const fid = fam.id
await expect('in-charge adds a resident', true, () => fs.setDoc(fam, { caregiverUid: hid, caregiverName: 'Test Home', elderName: 'Shanthamma', viewers: [], viewerNames: {}, inviteCode: null }))
await expect('resident listed in the home', true, () => fs.updateDoc(home, { [`residents.${fid}`]: 'Shanthamma' }))
await expect('stranger cannot add a resident for the home', false, () => fs.setDoc(fs.doc(fs.collection(st.db, 'families')), { caregiverUid: hid, viewers: [] }))
await expect('in-charge adds reminder', true, () => fs.setDoc(fs.doc(cg.db, 'families', fid, 'reminders', 'r1'), { type: 'medicine', kn: 'ಮಾತ್ರೆ', en: 'Tablet', time: '08:00' }))
await expect('bad reminder time is refused', false, () => fs.setDoc(fs.doc(cg.db, 'families', fid, 'reminders', 'r9'), { type: 'medicine', kn: 'x', en: 'x', time: '8am' }))

// ---- linking a shared tablet
const tcode = String(100000 + (stamp % 899999))
await expect('stranger cannot make a tablet code for the home', false, () => fs.setDoc(fs.doc(st.db, 'pairCodes', '999998'), { kind: 'tablet', homeId: hid, caregiverUid: stUser.uid, expiresAt: later() }))
await expect('in-charge makes a tablet code', true, () => fs.setDoc(fs.doc(cg.db, 'pairCodes', tcode), { kind: 'tablet', homeId: hid, caregiverUid: hid, expiresAt: later() }))
await fs.updateDoc(home, { tabletCode: tcode })
await expect('nobody can list codes', false, () => fs.getDocs(fs.collection(tab.db, 'pairCodes')))
await expect('tablet reads the code', true, () => fs.getDoc(fs.doc(tab.db, 'pairCodes', tcode)))
await expect('tablet cannot read the home before linking', false, () => fs.getDoc(fs.doc(tab.db, 'homes', hid)))
await expect('tablet cannot write a session before linking', false, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'sessions', 's0'), { accuracy: 0.5, level: 2 }))
await expect('tablet cannot take over the home', false, () => fs.updateDoc(fs.doc(tab.db, 'homes', hid), { ownerUid: tabUser.uid, tablets: fs.arrayUnion(tabUser.uid), tabletCode: null }))
await expect('tablet cannot keep the code alive', false, () => fs.updateDoc(fs.doc(tab.db, 'homes', hid), { tablets: fs.arrayUnion(tabUser.uid) }))
await expect('tablet joins the home with the code', true, () => fs.updateDoc(fs.doc(tab.db, 'homes', hid), { tablets: fs.arrayUnion(tabUser.uid), tabletCode: null }))
await expect('used code cannot link a second tablet', false, () => fs.updateDoc(fs.doc(tab2.db, 'homes', hid), { tablets: fs.arrayUnion(tab2User.uid), tabletCode: null }))
await expect('tablet reads the home and its residents', true, () => fs.getDoc(fs.doc(tab.db, 'homes', hid)))
await expect('tablet reads reminders', true, () => fs.getDocs(fs.collection(tab.db, 'families', fid, 'reminders')))
await expect('tablet cannot change reminders', false, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'reminders', 'r1'), { type: 'medicine', kn: 'x', en: 'x', time: '09:00' }))
await expect('tablet uploads session', true, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'sessions', 's1'), { id: 's1', date: '2026-12-09', game: 'memoryMatch', domain: 'memory', level: 2, accuracy: 0.75, avgResponseMs: 1200, hintsUsed: 0, completed: true }))
await expect('impossible score refused', false, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'sessions', 's2'), { accuracy: 7, level: 2 }))
await expect('tablet uploads mood', true, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'moods', '2026-12-09'), { date: '2026-12-09', mood: 3 }))
await expect('tablet uploads reminder status', true, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'reminderStatus', 'r1'), { status: 'taken', statusDate: '2026-12-09' }))
await expect('tablet keeps the reminder history', true, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'reminderLog', '2026-12-09_r1'), { status: 'taken', date: '2026-12-09', rid: 'r1' }))
await expect('in-charge reads sessions', true, async () => { const s = await fs.getDocs(fs.collection(cg.db, 'families', fid, 'sessions')); if (s.size !== 1) throw new Error('expected 1 session') })
await expect('in-charge cannot fake a session', false, () => fs.setDoc(fs.doc(cg.db, 'families', fid, 'sessions', 's3'), { accuracy: 0.9, level: 1 }))

// ---- family member joins one resident with an invite code
const icode = String(100000 + ((stamp + 3) % 899999))
await expect('stranger cannot make an invite for the resident', false, () => fs.setDoc(fs.doc(st.db, 'pairCodes', '999997'), { kind: 'family', familyId: fid, caregiverUid: stUser.uid, expiresAt: later() }))
await expect('in-charge makes a family invite', true, () => fs.setDoc(fs.doc(cg.db, 'pairCodes', icode), { kind: 'family', familyId: fid, caregiverUid: hid, expiresAt: later() }))
await fs.updateDoc(fam, { inviteCode: icode })
await expect('family cannot read the resident before joining', false, () => fs.getDoc(fs.doc(fm.db, 'families', fid)))
await expect('family cannot add someone else', false, () => fs.updateDoc(fs.doc(fm.db, 'families', fid), { viewers: fs.arrayUnion(stUser.uid), [`viewerNames.${stUser.uid}`]: 'x', inviteCode: null }))
await expect('family cannot change the resident while joining', false, () => fs.updateDoc(fs.doc(fm.db, 'families', fid), { viewers: fs.arrayUnion(fmUser.uid), [`viewerNames.${fmUser.uid}`]: 'Ravi', inviteCode: null, elderName: 'x' }))
await expect('family joins with the code', true, () => fs.updateDoc(fs.doc(fm.db, 'families', fid), { viewers: fs.arrayUnion(fmUser.uid), [`viewerNames.${fmUser.uid}`]: 'Ravi', inviteCode: null }))
await expect('used invite cannot let a stranger in', false, () => fs.updateDoc(fs.doc(st.db, 'families', fid), { viewers: fs.arrayUnion(stUser.uid), [`viewerNames.${stUser.uid}`]: 'x', inviteCode: null }))
await expect('family reads the resident', true, () => fs.getDoc(fs.doc(fm.db, 'families', fid)))
await expect('family lists their residents', true, () => fs.getDocs(fs.query(fs.collection(fm.db, 'families'), fs.where('viewers', 'array-contains', fmUser.uid))))
await expect('family reads sessions', true, () => fs.getDocs(fs.collection(fm.db, 'families', fid, 'sessions')))
await expect('family reads reminder history', true, () => fs.getDocs(fs.collection(fm.db, 'families', fid, 'reminderLog')))
await expect('family cannot change reminders', false, () => fs.setDoc(fs.doc(fm.db, 'families', fid, 'reminders', 'r1'), { type: 'medicine', kn: 'x', en: 'x', time: '09:00' }))
await expect('family cannot fake a session', false, () => fs.setDoc(fs.doc(fm.db, 'families', fid, 'sessions', 's4'), { accuracy: 0.9, level: 1 }))
await expect('family cannot rename the resident', false, () => fs.updateDoc(fs.doc(fm.db, 'families', fid), { elderName: 'x' }))
await expect('family cannot read the home', false, () => fs.getDoc(fs.doc(fm.db, 'homes', hid)))

// ---- other residents stay private
const fam2 = fs.doc(fs.collection(cg.db, 'families'))
await fs.setDoc(fam2, { caregiverUid: hid, caregiverName: 'Test Home', elderName: 'B', viewers: [], viewerNames: {}, inviteCode: null })
await expect('family cannot read another resident', false, () => fs.getDoc(fs.doc(fm.db, 'families', fam2.id)))
await expect('family cannot read another resident’s sessions', false, () => fs.getDocs(fs.collection(fm.db, 'families', fam2.id, 'sessions')))
await expect('tablet writes for any resident of its home', true, () => fs.setDoc(fs.doc(tab.db, 'families', fam2.id, 'moods', '2026-12-09'), { date: '2026-12-09', mood: 2 }))
await expect('stranger cannot read the resident', false, () => fs.getDoc(fs.doc(st.db, 'families', fid)))
await expect('stranger cannot read sessions', false, () => fs.getDocs(fs.collection(st.db, 'families', fid, 'sessions')))
await expect('stranger cannot list the home’s residents', false, () => fs.getDocs(fs.query(fs.collection(st.db, 'families'), fs.where('caregiverUid', '==', hid))))
await expect('in-charge lists own residents', true, () => fs.getDocs(fs.query(fs.collection(cg.db, 'families'), fs.where('caregiverUid', '==', hid))))

// ---- the in-charge person can take access away
await expect('in-charge removes the family member', true, () => fs.updateDoc(fam, { viewers: fs.arrayRemove(fmUser.uid), [`viewerNames.${fmUser.uid}`]: fs.deleteField() }))
await expect('removed family member can no longer read', false, () => fs.getDocs(fs.collection(fm.db, 'families', fid, 'sessions')))
await expect('in-charge removes the tablet', true, () => fs.updateDoc(home, { tablets: fs.arrayRemove(tabUser.uid) }))
await expect('removed tablet can no longer write', false, () => fs.setDoc(fs.doc(tab.db, 'families', fid, 'moods', '2026-12-10'), { date: '2026-12-10', mood: 3 }))

// ---- expired codes
const code3 = String(100000 + ((stamp + 7) % 899999))
await fs.setDoc(fs.doc(cg.db, 'pairCodes', code3), { kind: 'tablet', homeId: hid, caregiverUid: hid, expiresAt: fs.Timestamp.fromMillis(Date.now() - 1000) })
await fs.updateDoc(home, { tabletCode: code3 })
await expect('expired tablet code cannot link', false, () => fs.updateDoc(fs.doc(tab2.db, 'homes', hid), { tablets: fs.arrayUnion(tab2User.uid), tabletCode: null }))

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
