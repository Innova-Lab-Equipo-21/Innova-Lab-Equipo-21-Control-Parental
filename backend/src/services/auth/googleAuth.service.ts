// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Autenticación y Vinculación con Google Sign-In
// Archivo: src/services/auth/googleAuth.service.ts
// Descripción: Login federado y vinculación de cuentas existentes con Google en Firebase Auth.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { auth } from '../../config/firebase.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getWelcomeEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import {
  exchangeCustomTokenForIdToken,
  exchangeGoogleIdTokenWithFirebase,
} from './firebaseToken.client.js';
import { GoogleAuthInput } from './types.js';

/**
 * Autenticación o registro unificado con Google Sign-In.
 */
export async function loginWithGoogle(input: GoogleAuthInput) {
  let email = input.email?.trim().toLowerCase();
  let fullName = input.fullName?.trim();
  let firebaseUid: string | undefined;
  let firebaseToken: string | undefined;
  let refreshToken: string | undefined;
  let expiresIn: string | undefined;

  if (input.idToken) {
    if (auth && typeof auth.verifyIdToken === 'function') {
      try {
        const decoded = await auth.verifyIdToken(input.idToken);
        if (decoded?.uid) {
          firebaseUid = decoded.uid;
          firebaseToken = input.idToken;
          if (decoded.email) {
            email = decoded.email.toLowerCase();
          }
          if (!fullName && (decoded.name || decoded.given_name)) {
            fullName =
              decoded.name || `${decoded.given_name || ''} ${decoded.family_name || ''}`.trim();
          }
        }
      } catch {
        // Es lo esperado cuando el cliente envía un Google OAuth ID Token
      }
    }

    if (!firebaseToken) {
      try {
        const idpResult = await exchangeGoogleIdTokenWithFirebase(input.idToken);
        if (idpResult) {
          firebaseUid = idpResult.uid;
          firebaseToken = idpResult.idToken;
          refreshToken = idpResult.refreshToken;
          expiresIn = idpResult.expiresIn;
          if (idpResult.email) {
            email = idpResult.email;
          }
          if (!fullName && idpResult.fullName) {
            fullName = idpResult.fullName;
          }
        }
      } catch (idpErr: any) {
        console.warn(
          '[AuthService] Error en Firebase signInWithIdp para Google Login:',
          idpErr?.message || idpErr,
        );
      }
    }
  }

  if (!email) {
    throw new AppError('El correo electrónico de Google es requerido', 400);
  }

  const computedFullName = fullName || 'Responsable Google';

  if (!firebaseToken && !env.USE_MOCK_DATA && auth && typeof auth.getUserByEmail === 'function') {
    try {
      let fbUser;
      try {
        fbUser = await auth.getUserByEmail(email);
      } catch (lookupErr: any) {
        if (lookupErr?.code === 'auth/user-not-found') {
          fbUser = await auth.createUser({
            email,
            displayName: computedFullName,
            emailVerified: true,
          });
        } else {
          throw lookupErr;
        }
      }

      if (fbUser?.uid) {
        firebaseUid = fbUser.uid;
        const customToken = await auth.createCustomToken(fbUser.uid);
        const exchanged = await exchangeCustomTokenForIdToken(customToken);
        if (exchanged?.idToken) {
          firebaseToken = exchanged.idToken;
          refreshToken = exchanged.refreshToken;
          expiresIn = exchanged.expiresIn;
        }
      }
    } catch (fbErr: any) {
      console.warn(
        '[AuthService] No se pudo emitir Firebase ID Token de respaldo para Google Login:',
        fbErr?.message || fbErr,
      );
    }
  }

  if (env.USE_MOCK_DATA) {
    let user = mockDb.users.find(
      (u) => (firebaseUid && u.id === firebaseUid) || u.email === email,
    );
    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      user = {
        id: firebaseUid || `usr-google-${Date.now()}`,
        email,
        fullName: computedFullName,
        isActive: true,
        createdAt: new Date(),
      };
      mockDb.users.push(user);
    }

    if (isNewUser) {
      const tpl = getWelcomeEmail({
        displayName: user.fullName || 'Responsable',
        link: 'baprotege://activity',
      });
      emailService.sendEmail(user.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        createdAt: user.createdAt,
        isGoogleLinked: true,
      },
      token: firebaseToken || input.idToken || `mock-google-token-${user.id}`,
      ...(refreshToken ? { refreshToken } : {}),
      ...(expiresIn ? { expiresIn } : {}),
    };
  }

  let user = firebaseUid ? await prisma.user.findUnique({ where: { id: firebaseUid } }) : null;

  if (!user) {
    user = await prisma.user.findUnique({
      where: { email },
    });
  }

  if (!user) {
    user = await prisma.user.create({
      data: {
        ...(firebaseUid ? { id: firebaseUid } : {}),
        email,
        fullName: computedFullName,
        passwordHash: 'GOOGLE_AUTH_FEDERATED',
        isActive: true,
      },
    });

    const tpl = getWelcomeEmail({
      displayName: user.fullName || 'Responsable',
      link: 'baprotege://activity',
    });
    emailService.sendEmail(user.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
  }

  const token = firebaseToken || input.idToken || `google-federated-token-${user.id}`;

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      gender: user.gender,
      birthDate: user.birthDate,
      phone: user.phone,
      createdAt: user.createdAt,
      isGoogleLinked: true,
    },
    token,
    ...(refreshToken ? { refreshToken } : {}),
    ...(expiresIn ? { expiresIn } : {}),
  };
}

/**
 * Vincula una cuenta ya existente de responsable con una credencial de Google.
 */
export async function linkGoogleAccount(
  userId: string,
  input: GoogleAuthInput,
  currentFirebaseToken?: string,
) {
  let email = input.email?.trim().toLowerCase();
  let refreshedToken: string | undefined;

  if (input.idToken && currentFirebaseToken && !env.USE_MOCK_DATA) {
    try {
      const linked = await exchangeGoogleIdTokenWithFirebase(input.idToken, currentFirebaseToken);
      if (linked) {
        refreshedToken = linked.idToken;
        if (linked.email) {
          email = linked.email;
        }
      }
    } catch (linkErr: any) {
      const errCode = String(linkErr?.message || '');
      if (
        errCode.includes('FEDERATED_USER_ID_ALREADY_LINKED') ||
        errCode.includes('EMAIL_EXISTS')
      ) {
        let alreadyLinkedToSelf = false;
        if (auth && typeof auth.getUser === 'function') {
          try {
            const fbUser = await auth.getUser(userId);
            alreadyLinkedToSelf = fbUser.providerData.some(
              (p: { providerId?: string; email?: string }) =>
                p.providerId === 'google.com' && (!email || p.email?.toLowerCase() === email),
            );
          } catch {
            // Ignorar
          }
        }
        if (!alreadyLinkedToSelf) {
          throw new AppError(
            'Esta cuenta de Google ya se encuentra vinculada a otro usuario.',
            409,
          );
        }
      } else {
        console.warn(
          '[AuthService] Advertencia al vincular proveedor Google en Firebase:',
          errCode,
        );
      }
    }
  }

  if (!email) {
    throw new AppError('El correo electrónico de Google es requerido para la vinculación', 400);
  }

  if (env.USE_MOCK_DATA) {
    const user = mockDb.users.find((u) => u.id === userId);
    if (!user) {
      throw new AppError('Usuario no encontrado', 404);
    }
    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        createdAt: user.createdAt,
        isGoogleLinked: true,
      },
      ...(refreshedToken ? { token: refreshedToken } : {}),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError('Usuario no encontrado', 404);
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      gender: user.gender,
      birthDate: user.birthDate,
      phone: user.phone,
      createdAt: user.createdAt,
      isGoogleLinked: true,
    },
    ...(refreshedToken ? { token: refreshedToken } : {}),
  };
}
