// Demo data for the weekly report: links a second shared tablet to the home with a
// tablet code, then sends five weeks of play for one resident, as a tablet would.
// Usage (emulators running): node .cloudtest/seed-weeks.mjs <tablet code> <resident name>
import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth'
import * as fs from 'firebase/firestore'

const [code, residentName] = process.argv.slice(2)
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-smriti', appId: 'demo-app', authDomain: 'x' }, 'seed')
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const db = fs.getFirestore(app); fs.connectFirestoreEmulator(db, '127.0.0.1', 8080)
const uid = (await signInAnonymously(auth)).user.uid

const pair = (await fs.getDoc(fs.doc(db, 'pairCodes', code))).data()
const homeRef = fs.doc(db, 'homes', pair.homeId)
await fs.updateDoc(homeRef, { tablets: fs.arrayUnion(uid), tabletCode: null })
const home = (await fs.getDoc(homeRef)).data()
const fid = Object.entries(home.residents).find(([, n]) => n === residentName)?.[0]
if (!fid) throw new Error('No resident named ' + residentName)

const games = [['memoryMatch', 'memory'], ['pictureRecall', 'memory'], ['oddOneOut', 'attention'], ['countItems', 'attention'], ['routineRecall', 'routine'], ['objectNaming', 'recognition'], ['sortGroups', 'recognition']]
const daily = [['r1', 'medicine', 'Morning tablet'], ['r2', 'water', 'Drink water'], ['r3', 'medicine', 'Afternoon tablet'], ['r4', 'activity', 'Evening walk'], ['r5', 'medicine', 'Night tablet']]
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const batch = fs.writeBatch(db)
const today = new Date()
for (let back = 35; back >= 1; back--) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)
  const day = iso(d)
  if (rand() < 0.15) continue // some days nobody plays
  const n = 1 + Math.floor(rand() * 3)
  for (let k = 0; k < n; k++) {
    const [game, domain] = games[Math.floor(rand() * games.length)]
    const id = `${game}-${d.getTime() + k * 3600_000}`
    batch.set(fs.doc(db, 'families', fid, 'sessions', id), {
      id, date: day, game, domain, level: 2 + Math.floor(rand() * 2),
      accuracy: Math.round(Math.min(1, Math.max(0.3, 0.7 + (rand() - 0.5) * 0.3)) * 100) / 100,
      avgResponseMs: 1500 + Math.floor(rand() * 2000), hintsUsed: 0, completed: true,
    })
  }
  if (rand() < 0.8) batch.set(fs.doc(db, 'families', fid, 'moods', day), { date: day, mood: rand() < 0.7 ? 3 : rand() < 0.7 ? 2 : 1 })
  for (const [rid, type, en] of daily)
    if (rand() < 0.85) batch.set(fs.doc(db, 'families', fid, 'reminderLog', `${day}_${rid}`), { date: day, rid, type, en, status: 'taken' })
}
batch.set(fs.doc(db, 'families', fid, 'meta', 'elder'), { name: residentName, lastSeen: fs.serverTimestamp() }, { merge: true })
await batch.commit()
console.log('Seeded five weeks for', residentName)
process.exit(0)
