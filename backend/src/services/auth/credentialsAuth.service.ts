// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Registro y Login por Correo/Contraseña
// Archivo: src/services/auth/credentialsAuth.service.ts
// Descripción: Alta y autenticación de responsables en Firebase Auth y PostgreSQL.
// ==============================================================================

import { Gender } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { auth } from '../../config/firebase.js';
import { mockDb, MockUser } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getWelcomeEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import { formatArgentineE164Phone, parseBirthDate } from './auth.helpers.js';
import { AuthTokenFetcher, LoginUserInput, RegisterUserInput } from './types.js';

/**
 * Registra un nuevo usuario responsable (padre/tutor) en el sistema.
 */
export async function registerUser(input: RegisterUserInput, getAuthToken: AuthTokenFetcher) {
  const computedFullName =
    input.fullName ||
    [input.firstName, input.lastName].filter(Boolean).join(' ') ||
    'Responsable';
  const cleanEmail = input.email.toLowerCase().trim();
  const formattedCellPhone = formatArgentineE164Phone(input.phone);

  let firebaseUser: any = null;

  try {
    try {
      firebaseUser = await auth.createUser({
        email: cleanEmail,
        password: input.password,
        displayName: computedFullName,
        phoneNumber: formattedCellPhone,
        emailVerified: false,
      });
    } catch (err: any) {
      if (
        formattedCellPhone &&
        (err.code === 'auth/invalid-phone-number' ||
          err.code === 'auth/phone-number-already-exists')
      ) {
        firebaseUser = await auth.createUser({
          email: cleanEmail,
          password: input.password,
          displayName: computedFullName,
          emailVerified: false,
        });
      } else if (err.code === 'auth/email-already-exists') {
        if (!env.USE_MOCK_DATA) {
          const existingDbUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
          if (!existingDbUser) {
            firebaseUser = await auth.getUserByEmail(cleanEmail);
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }

    if (env.USE_MOCK_DATA) {
      const newUser: MockUser = {
        id: firebaseUser.uid,
        email: cleanEmail,
        fullName: computedFullName,
        isActive: true,
        createdAt: new Date(),
      };

      mockDb.users.push(newUser);

      const authData = await getAuthToken(cleanEmail, input.password);

      try {
        const tpl = getWelcomeEmail({
          displayName: computedFullName,
          link: 'baprotege://activity',
        });
        await emailService
          .sendEmail(cleanEmail, tpl.subject, tpl.text, tpl.html)
          .catch(() => {});
      } catch {}

      return {
        user: newUser,
        token: authData.idToken,
        refreshToken: authData.refreshToken,
        expiresIn: authData.expiresIn,
      };
    }

    const user = await prisma.user.create({
      data: {
        id: firebaseUser.uid,
        email: cleanEmail,
        passwordHash: bcrypt.hashSync(input.password, 10),
        fullName: computedFullName,
        gender: (input.gender ? input.gender.toUpperCase().replace(/\s+/g, '_') : undefined) as
          | Gender
          | undefined,
        birthDate: parseBirthDate(input.birthDate),
        phone: input.phone || null,
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        gender: true,
        birthDate: true,
        createdAt: true,
      },
    });

    const authData = await getAuthToken(cleanEmail, input.password);

    try {
      const tpl = getWelcomeEmail({
        displayName: computedFullName,
        link: 'baprotege://activity',
      });
      await emailService
        .sendEmail(cleanEmail, tpl.subject, tpl.text, tpl.html)
        .catch(() => {});
    } catch {}

    return {
      user,
      token: authData.idToken,
      refreshToken: authData.refreshToken,
      expiresIn: authData.expiresIn,
    };
  } catch (error: any) {
    if (error.code === 'auth/email-already-exists') {
      throw new AppError('El correo electrónico ya se encuentra registrado', 409);
    }
    if (error.code === 'auth/weak-password') {
      throw new AppError('La contraseña proporcionada es demasiado débil', 400);
    }
    throw error;
  }
}

/**
 * Autentica un usuario responsable y genera su token de sesión JWT.
 */
export async function loginUser(input: LoginUserInput, getAuthToken: AuthTokenFetcher) {
  const cleanEmail = input.email.toLowerCase().trim();

  try {
    const data = await getAuthToken(cleanEmail, input.password);

    let userProfile;

    if (env.USE_MOCK_DATA) {
      userProfile = mockDb.users.find((u) => u.id === data.localId || u.email === cleanEmail);
    } else {
      try {
        userProfile = await prisma.user.findUnique({
          where: { id: data.localId },
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            gender: true,
            birthDate: true,
            createdAt: true,
          },
        });

        if (!userProfile) {
          userProfile = await prisma.user.create({
            data: {
              id: data.localId,
              email: cleanEmail,
              fullName: data.displayName || 'Responsable',
              isActive: true,
            },
            select: {
              id: true,
              email: true,
              fullName: true,
              phone: true,
              gender: true,
              birthDate: true,
              createdAt: true,
            },
          });
        }
      } catch (dbErr: any) {
        console.warn(
          '[AuthService] Advertencia al sincronizar usuario con base de datos:',
          dbErr.message,
        );
      }
    }

    let isGoogleLinked = false;
    try {
      if (auth && typeof auth.getUser === 'function') {
        const fbUser = await auth.getUser(data.localId);
        isGoogleLinked = fbUser.providerData.some(
          (p: { providerId?: string }) => p.providerId === 'google.com',
        );
      }
    } catch {
      // Silencioso si Firebase Admin no está disponible
    }

    return {
      user: {
        ...(userProfile || {
          id: data.localId,
          email: data.email,
          fullName: data.displayName || 'Responsable',
        }),
        isGoogleLinked,
      },
      token: data.idToken,
      refreshToken: data.refreshToken,
      expiresIn: data.expiresIn,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('Credenciales inválidas o cuenta deshabilitada', 401);
  }
}
