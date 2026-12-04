import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/classroom.addons.student',
  'https://www.googleapis.com/auth/classroom.addons.teacher',
  'https://www.googleapis.com/auth/classroom.announcements',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
  'https://www.googleapis.com/auth/classroom.courses',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.students',
  'https://www.googleapis.com/auth/classroom.coursework.students.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.guardianlinks.me.readonly',
  'https://www.googleapis.com/auth/classroom.guardianlinks.students',
  'https://www.googleapis.com/auth/classroom.guardianlinks.students.readonly',
  'https://www.googleapis.com/auth/classroom.profile.emails',
  'https://www.googleapis.com/auth/classroom.profile.photos',
  'https://www.googleapis.com/auth/classroom.push-notifications',
  'https://www.googleapis.com/auth/classroom.rosters',
  'https://www.googleapis.com/auth/classroom.rosters.readonly',
  'https://www.googleapis.com/auth/classroom.student-submissions.me.readonly',
  'https://www.googleapis.com/auth/classroom.student-submissions.students.readonly',
  'https://www.googleapis.com/auth/classroom.topics',
  'https://www.googleapis.com/auth/classroom.topics.readonly',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  'https://www.googleapis.com/auth/calendar.events.public.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

export const getCurrentGoogleUser = (): User | null => auth.currentUser;

// Keep the authenticated Google user persisted across page reloads in browser storage.
const persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => undefined);

let isSigningIn = false;
// Keep the OAuth access token strictly in memory (never in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

type TokenListener = (token: string | null, user: User | null) => void;
const tokenListeners = new Set<TokenListener>();

function emitTokenChange(token: string | null, user: User | null) {
  tokenListeners.forEach((listener) => {
    try {
      listener(token, user);
    } catch {
      // Ignore listener errors
    }
  });
}

export function subscribeTokenChange(listener: TokenListener): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

function createGoogleProvider(options?: {
  loginHint?: string | null;
  forceAccountSwitch?: boolean;
  forceConsent?: boolean;
}) {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));

  if (options?.forceAccountSwitch) {
    provider.setCustomParameters({ prompt: 'select_account consent' });
  } else if (options?.forceConsent) {
    provider.setCustomParameters({
      prompt: 'consent',
      ...(options.loginHint ? { login_hint: options.loginHint } : {}),
    });
  } else if (options?.loginHint) {
    // Reuse the browser's saved Google session/cookies without forcing account chooser again.
    provider.setCustomParameters({ login_hint: options.loginHint });
  }

  return provider;
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  let unsubscribe = () => {};
  let cancelled = false;

  void persistenceReady.finally(() => {
    if (cancelled) return;
    unsubscribe = onAuthStateChanged(auth, (user: User | null) => {
      if (user) {
        if (cachedAccessToken && Date.now() < cachedTokenExpiresAt) {
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          cachedTokenExpiresAt = 0;
          onAuthFailure?.(user);
        }
      } else {
        cachedAccessToken = null;
        cachedTokenExpiresAt = 0;
        onAuthFailure?.(null);
      }
    });
  });

  return () => {
    cancelled = true;
    unsubscribe();
  };
};

export const googleSignIn = async (options?: {
  forceAccountSwitch?: boolean;
  forceConsent?: boolean;
}): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    await persistenceReady;

    const currentEmail = auth.currentUser?.email ?? null;
    const provider = createGoogleProvider({
      loginHint: options?.forceAccountSwitch ? null : currentEmail,
      forceAccountSwitch: options?.forceAccountSwitch,
      forceConsent: options?.forceConsent,
    });

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter o token de acesso do Google.');
    }

    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + 55 * 60 * 1000;
    emitTokenChange(cachedAccessToken, result.user);
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAt) {
    return cachedAccessToken;
  }
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  return null;
};

export const ensureAccessTokenInteractive = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  const existing = await getAccessToken();
  if (existing && auth.currentUser) {
    return { user: auth.currentUser, accessToken: existing };
  }
  return googleSignIn();
};

export const clearCachedToken = () => {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  emitTokenChange(null, auth.currentUser);
};

export const logoutGoogle = async () => {
  await persistenceReady;
  await auth.signOut();
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  emitTokenChange(null, null);
};
