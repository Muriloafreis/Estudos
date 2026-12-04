import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export interface AuthenticatedUser {
  uid: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export type TokenVerifier = (idToken: string) => Promise<Pick<DecodedIdToken, 'uid' | 'email'>>;

function getFirebaseAdminAuth() {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || firebaseConfig.projectId;
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          projectId,
        });
  return getAuth(app);
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') {
    return null;
  }
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export function isHealthcheckPath(reqPath: string): boolean {
  return reqPath === '/health' || reqPath === '/api/health';
}

export function createApiAuthMiddleware(customVerifier?: TokenVerifier) {
  const verifyToken: TokenVerifier =
    customVerifier ?? ((token: string) => getFirebaseAdminAuth().verifyIdToken(token));

  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (isHealthcheckPath(req.path)) {
      next();
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error:
          'Autenticação obrigatória. Conecte sua conta Google antes de acessar os recursos do servidor.',
      });
      return;
    }

    try {
      const decoded = await verifyToken(token);
      if (!decoded || typeof decoded.uid !== 'string' || !decoded.uid.trim()) {
        res.status(401).json({
          error: 'Token de autenticação inválido. Faça login novamente com sua conta Google.',
        });
        return;
      }

      req.authUser = {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email : undefined,
      };
      next();
    } catch {
      res.status(401).json({
        error: 'Sessão expirada ou token inválido. Reconecte sua conta Google e tente novamente.',
      });
    }
  };
}
