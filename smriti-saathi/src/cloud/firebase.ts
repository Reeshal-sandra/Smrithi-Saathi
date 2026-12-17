import { cloudEnabled, firebaseConfig, useEmulators } from './config'

/**
 * The Firebase SDK is loaded only when a cloud feature is first used, so the elder's
 * screen stays as light as before for anyone who never links a family.
 *
 * There is a separate Firebase "app" per role. Each keeps its own sign-in,
 * so the shared device (anonymous), the person in charge and a family member can even be
 * open in the same browser during a demo without signing each other out.
 */
export type Role = 'elder' | 'caregiver' | 'family'

type AuthMod = typeof import('firebase/auth')
type StoreMod = typeof import('firebase/firestore')

export interface Firebase {
  auth: import('firebase/auth').Auth
  db: import('firebase/firestore').Firestore
  au: AuthMod
  fs: StoreMod
}

const loaded: Partial<Record<Role, Promise<Firebase>>> = {}

export function getFirebase(role: Role): Promise<Firebase> {
  if (!cloudEnabled) return Promise.reject(new Error('Cloud is not configured'))
  loaded[role] ??= (async () => {
    const [{ initializeApp }, au, fs] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ])
    const app = initializeApp(firebaseConfig, `smriti-${role}`)
    const auth = au.getAuth(app)
    const db = fs.getFirestore(app)
    if (useEmulators) {
      // The local emulator speaks HTTP/1.1, and a browser keeps at most 6 connections
      // per host. With the device, the care home and the family open as tabs on one
      // laptop, their live listeners use them all and every request waits. Two host
      // names give two separate pools. (The real Firebase uses HTTP/2: no such limit.)
      const host = role === 'elder' ? '127.0.0.1' : 'localhost'
      au.connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true })
      fs.connectFirestoreEmulator(db, host, 8080)
    }
    await auth.authStateReady()
    return { auth, db, au, fs }
  })()
  return loaded[role]
}

/** Rejects if `p` has not settled within `ms`, so a bad connection never hangs a screen. */
export function withTimeout<T>(p: Promise<T>, ms = 15000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}
