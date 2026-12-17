/**
 * Firebase settings come from .env.local (see .env.example). With none set, the app
 * is exactly the offline prototype: no cloud code is loaded and nothing leaves the phone.
 */
const env = import.meta.env

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
}

export const cloudEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)

/** Local testing only: talk to the Firebase emulators instead of the real project. */
export const useEmulators = env.VITE_FIREBASE_EMULATORS === '1'
