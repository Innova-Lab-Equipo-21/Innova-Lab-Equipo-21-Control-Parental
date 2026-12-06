// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Cliente REST de Firebase Identity Toolkit
// Archivo: src/services/auth/firebaseToken.client.ts
// Descripción: Intercambio de credenciales, refresh tokens, Google IdP y Custom Tokens con Firebase.
// ==============================================================================

import { env } from '../../config/environment.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { FirebaseAuthLoginResponse } from '../../types/index.js';

/**
 * Obtiene el token de autenticación de Firebase intercambiando las credenciales
 * por un ID Token, Refresh Token y su expiración.
 */
export async function signInWithFirebasePassword(
  email: string,
  password: string,
): Promise<FirebaseAuthLoginResponse> {
  const apiKey = env.FIREBASE_API_KEY;
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.toLowerCase().trim(),
        password,
        returnSecureToken: true,
      }),
    },
  );
  const data = (await response.json()) as FirebaseAuthLoginResponse;

  if (!response.ok) {
    throw new AppError('Credenciales inválidas o cuenta deshabilitada', 401);
  }

  return data;
}

/**
 * Renueva el ID Token usando un Refresh Token de Firebase.
 */
export async function refreshFirebaseToken(refreshToken: string) {
  const apiKey = env.FIREBASE_API_KEY;
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/token?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  const data = (await response.json()) as any;

  if (!response.ok) {
    throw new AppError('Refresh token inválido o expirado', 401);
  }

  return {
    token: data.id_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
  };
}

/**
 * Intercambia un Google OAuth ID Token con Firebase Identity Toolkit (accounts:signInWithIdp)
 * para obtener o vincular un usuario de Firebase Auth y recibir un Firebase ID Token válido.
 */
export async function exchangeGoogleIdTokenWithFirebase(
  googleIdToken: string,
  currentFirebaseIdToken?: string,
) {
  const apiKey = env.FIREBASE_API_KEY;
  if (!apiKey) {
    return null;
  }

  const payload: Record<string, unknown> = {
    postBody: `id_token=${encodeURIComponent(googleIdToken)}&providerId=google.com`,
    requestUri: 'http://localhost',
    returnIdpCredential: true,
    returnSecureToken: true,
  };

  if (currentFirebaseIdToken) {
    payload.idToken = currentFirebaseIdToken;
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );

  const data = (await response.json()) as any;

  if (!response.ok) {
    const errorCode = data?.error?.message || 'FIREBASE_IDP_ERROR';
    throw new Error(errorCode);
  }

  return {
    uid: data.localId as string,
    idToken: data.idToken as string,
    refreshToken: data.refreshToken as string | undefined,
    expiresIn: data.expiresIn as string | undefined,
    email: (data.email as string | undefined)?.trim().toLowerCase(),
    fullName: (data.fullName || data.displayName) as string | undefined,
    photoUrl: data.photoUrl as string | undefined,
  };
}

/**
 * Intercambia un Custom Token de Firebase Admin por un Firebase ID Token válido
 * (fallback cuando signInWithIdp no está disponible).
 */
export async function exchangeCustomTokenForIdToken(customToken: string) {
  const apiKey = env.FIREBASE_API_KEY;
  if (!apiKey) {
    return null;
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: customToken,
        returnSecureToken: true,
      }),
    },
  );

  const data = (await response.json()) as any;
  if (!response.ok) {
    return null;
  }

  return {
    idToken: data.idToken as string,
    refreshToken: data.refreshToken as string | undefined,
    expiresIn: data.expiresIn as string | undefined,
  };
}
