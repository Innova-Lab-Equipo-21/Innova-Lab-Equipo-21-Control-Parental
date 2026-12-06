// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Gestión de Perfil, Recuperación y Baja de Cuenta
// Archivo: src/services/auth/profileAccount.service.ts
// Descripción: Recuperación de contraseña, actualización de perfil y eliminación en cascada.
// ==============================================================================

import { Gender } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { auth } from '../../config/firebase.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getAccountDeletedEmail, getPasswordResetEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import { formatArgentineE164Phone, parseBirthDate } from './auth.helpers.js';
import { AuthTokenFetcher, UpdateProfileInput } from './types.js';

/**
 * Procesa la solicitud de recuperación de contraseña enviando instrucciones al correo.
 */
export async function recoverUserPassword(email: string) {
  const cleanEmail = email.trim().toLowerCase();

  if (env.USE_MOCK_DATA) {
    const user = mockDb.users.find((u) => u.email === cleanEmail);
    const displayName = user?.fullName || 'Responsable';
    const link = `https://baprotegemas.netlify.app/reset-password?email=${encodeURIComponent(cleanEmail)}`;
    try {
      const tpl = getPasswordResetEmail({ displayName, link });
      await emailService.sendEmail(cleanEmail, tpl.subject, tpl.text, tpl.html);
    } catch {
      // Fallo de envío en mock no se revela
    }
    return {
      email: cleanEmail,
      message:
        'Si el correo está registrado en BA Protege+, recibirás las instrucciones de recuperación.',
      sent: true,
    };
  }

  try {
    let displayName = 'Responsable';
    try {
      const dbUser = await prisma.user.findUnique({
        where: { email: cleanEmail },
        select: { fullName: true },
      });
      if (dbUser) displayName = dbUser.fullName;
    } catch {
      // Error de BD no se revela
    }

    let link: string;
    try {
      if (typeof auth?.generatePasswordResetLink === 'function') {
        link = await auth.generatePasswordResetLink(cleanEmail);
      } else {
        throw new Error('Firebase Auth no disponible');
      }
    } catch {
      link = `https://baprotegemas.netlify.app/reset-password?email=${encodeURIComponent(cleanEmail)}`;
    }

    try {
      const tpl = getPasswordResetEmail({ displayName, link });
      await emailService.sendEmail(cleanEmail, tpl.subject, tpl.text, tpl.html);
    } catch {
      // Fallo de envío no se revela
    }

    return {
      email: cleanEmail,
      message:
        'Si el correo está registrado en BA Protege+, recibirás las instrucciones de recuperación.',
      sent: true,
    };
  } catch {
    return {
      email: cleanEmail,
      message:
        'Si el correo está registrado en BA Protege+, recibirás las instrucciones de recuperación.',
    };
  }
}

/**
 * Actualiza el perfil de un usuario responsable.
 */
export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
  getAuthToken: AuthTokenFetcher,
) {
  const computedFullName =
    input.fullName || [input.firstName, input.lastName].filter(Boolean).join(' ') || undefined;
  const cleanPhone = input.phone !== undefined ? input.phone.trim() : undefined;
  const birthDateObj =
    input.birthDate !== undefined ? parseBirthDate(input.birthDate) : undefined;
  const genderEnum = input.gender
    ? (input.gender.toUpperCase().replace(/\s+/g, '_') as Gender)
    : undefined;

  if (env.USE_MOCK_DATA) {
    const user = mockDb.users.find((u) => u.id === userId) as any;
    if (!user) {
      throw new AppError('Usuario no encontrado', 404);
    }
    if (computedFullName) user.fullName = computedFullName;
    if (cleanPhone !== undefined) user.phone = cleanPhone || null;
    if (genderEnum !== undefined) user.gender = genderEnum;
    if (birthDateObj !== undefined) user.birthDate = birthDateObj;
    return user;
  }

  if (input.password && input.password.length >= 6 && input.currentPassword) {
    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, passwordHash: true },
    });

    if (!existingUser) {
      throw new AppError('Usuario no encontrado', 404);
    }

    let currentPasswordValid = false;
    if (existingUser.passwordHash && existingUser.passwordHash !== 'GOOGLE_AUTH_FEDERATED') {
      currentPasswordValid = bcrypt.compareSync(input.currentPassword, existingUser.passwordHash);
    }

    if (!currentPasswordValid && existingUser.email) {
      try {
        await getAuthToken(existingUser.email, input.currentPassword);
        currentPasswordValid = true;
      } catch {
        currentPasswordValid = false;
      }
    }

    if (!currentPasswordValid) {
      throw new AppError('La contraseña actual es incorrecta.', 400);
    }
  }

  if (auth) {
    const fbUpdate: any = {};
    if (computedFullName) fbUpdate.displayName = computedFullName;
    if (input.password && input.password.length >= 6) fbUpdate.password = input.password;
    if (cleanPhone) {
      const formattedE164 = formatArgentineE164Phone(cleanPhone);
      if (formattedE164) {
        fbUpdate.phoneNumber = formattedE164;
      }
    }

    if (Object.keys(fbUpdate).length > 0) {
      try {
        await auth.updateUser(userId, fbUpdate);
      } catch (fbErr: any) {
        console.warn('⚠️ No se pudo sincronizar actualización con Firebase:', fbErr?.message);
      }
    }
  }

  const dataToUpdate: any = {};
  if (computedFullName !== undefined) dataToUpdate.fullName = computedFullName;
  if (cleanPhone !== undefined) dataToUpdate.phone = cleanPhone || null;
  if (birthDateObj !== undefined) dataToUpdate.birthDate = birthDateObj;
  if (genderEnum !== undefined) dataToUpdate.gender = genderEnum;
  if (input.password && input.password.length >= 6) {
    dataToUpdate.passwordHash = bcrypt.hashSync(input.password, 10);
  }

  return prisma.user.update({
    where: { id: userId },
    data: dataToUpdate,
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      gender: true,
      birthDate: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/**
 * Elimina definitivamente la cuenta de un usuario responsable y todos sus datos en cascada.
 */
export async function deleteUserAccount(userId: string) {
  if (env.USE_MOCK_DATA) {
    const idx = mockDb.users.findIndex((u) => u.id === userId);
    const deletedUser = idx !== -1 ? mockDb.users[idx] : null;
    if (idx !== -1) {
      mockDb.users.splice(idx, 1);
    }
    if (deletedUser?.email) {
      const tpl = getAccountDeletedEmail({
        displayName: deletedUser.fullName || 'Responsable',
      });
      emailService.sendEmail(deletedUser.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
    }
    return { success: true, message: 'Cuenta eliminada exitosamente' };
  }

  const existingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, fullName: true },
  });

  if (auth) {
    try {
      await auth.deleteUser(userId);
    } catch (fbErr: any) {
      console.warn('⚠️ No se pudo eliminar usuario en Firebase Auth:', fbErr?.message);
    }
  }

  await prisma.$transaction(async (tx) => {
    const devices = await tx.device.findMany({
      where: { userId },
      select: { id: true },
    });
    const deviceIds = devices.map((d) => d.id);

    if (deviceIds.length > 0) {
      await tx.deviceStatus.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.protectionConfig.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.blockedEvent.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.securityEvent.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.pasatiempoSession.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.appUsageSnapshot.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.devicePairing.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await tx.device.deleteMany({ where: { id: { in: deviceIds } } });
    }

    const blocklists = await tx.blocklist.findMany({
      where: { userId },
      select: { id: true },
    });
    const blocklistIds = blocklists.map((b) => b.id);
    if (blocklistIds.length > 0) {
      await tx.blocklistDomain.deleteMany({ where: { blocklistId: { in: blocklistIds } } });
      await tx.blocklist.deleteMany({ where: { id: { in: blocklistIds } } });
    }

    await tx.devicePairing.deleteMany({ where: { userId } });
    await tx.auditLog.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });

  if (existingUser?.email) {
    const tpl = getAccountDeletedEmail({
      displayName: existingUser.fullName || 'Responsable',
    });
    emailService.sendEmail(existingUser.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
  }

  return { success: true, message: 'Cuenta y datos asociados eliminados definitivamente' };
}
