import { getCurrentGoogleUser, getFirebaseIdToken } from './googleAuth';

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const idToken = await getFirebaseIdToken(false);
  if (idToken) {
    headers.set('Authorization', `Bearer ${idToken}`);
  }

  const response = await fetch(input, {
    ...init,
    headers,
  });

  if (response.status === 401 && getCurrentGoogleUser()) {
    const refreshedToken = await getFirebaseIdToken(true);
    if (refreshedToken && refreshedToken !== idToken) {
      const retryHeaders = new Headers(init.headers);
      retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
      return fetch(input, {
        ...init,
        headers: retryHeaders,
      });
    }
  }

  return response;
}
