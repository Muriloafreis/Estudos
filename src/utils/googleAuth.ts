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
import {
  CALENDAR_SCOPES,
  CLASSROOM_SCOPES,
  DRIVE_SCOPES,
  getScopesForFeatures,
  MINIMAL_OAUTH_SCOPES,
  type OAuthFeatureGroup,
} from './oauthScopes';

export { CALENDAR_SCOPES, CLASSROOM_SCOPES, DRIVE_SCOPES, getScopesForFeatures };
export const SCOPES: readonly string[] = MINIMAL_OAUTH_SCOPES;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

export const getCurrentGoogleUser = (): User | null => auth.currentUser;

// Keep the authenticated Google user persisted across page reloads in browser storage.
const persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => undefined);

export const getFirebaseIdToken = async (forceRefresh = false): Promise<string | null> => {
  await persistenceReady;
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
};

let isSigningIn = false;
let explicitLogout = false;
// Keep the OAuth access token strictly in memory (never in localStorage/sessionStorage).
// Once obtained, keep it active in memory for the full browser window lifetime until
// Google explicitly rejects it (401/insufficient scope) or the user signs out.
let cachedAccessToken: string | null = null;

type TokenListener = (token: string | null, user: User | null) => void;
const tokenListeners = new Set<TokenListener>();

export function wasGoogleExplicitlyLoggedOut(): boolean {
  return explicitLogout;
}

/**
 * Synchronous snapshot of the live in-memory Google session so tab/view switches
 * never flash a disconnected state or trigger redundant auth cycles.
 */
export function getCachedAuthSnapshot(): { user: User; accessToken: string } | null {
  if (explicitLogout || !cachedAccessToken || !auth.currentUser) {
    return null;
  }
  return { user: auth.currentUser, accessToken: cachedAccessToken };
}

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
  featureGroups?: readonly OAuthFeatureGroup[];
}) {
  const provider = new GoogleAuthProvider();
  const scopesToRequest = options?.featureGroups
    ? getScopesForFeatures(options.featureGroups)
    : SCOPES;
  scopesToRequest.forEach((scope) => provider.addScope(scope));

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
      if (cancelled) return;
      if (user) {
        if (cachedAccessToken && !explicitLogout) {
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          onAuthFailure?.(user);
        }
      } else {
        cachedAccessToken = null;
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
  featureGroups?: readonly OAuthFeatureGroup[];
}): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    explicitLogout = false;
    await persistenceReady;

    const currentEmail = auth.currentUser?.email ?? null;
    const provider = createGoogleProvider({
      loginHint: options?.forceAccountSwitch ? null : currentEmail,
      forceAccountSwitch: options?.forceAccountSwitch,
      forceConsent: options?.forceConsent,
      featureGroups: options?.featureGroups,
    });

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter o token de acesso do Google.');
    }

    cachedAccessToken = credential.accessToken;
    emitTokenChange(credential.accessToken, result.user);
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  if (explicitLogout || !auth.currentUser) {
    return null;
  }
  return cachedAccessToken;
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
  if (cachedAccessToken === null) return;
  cachedAccessToken = null;
  emitTokenChange(null, auth.currentUser);
};

export const logoutGoogle = async () => {
  explicitLogout = true;
  await persistenceReady;
  await auth.signOut();
  cachedAccessToken = null;
  emitTokenChange(null, null);
};
