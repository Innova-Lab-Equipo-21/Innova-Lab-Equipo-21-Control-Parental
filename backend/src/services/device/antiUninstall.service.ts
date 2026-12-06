// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Servicio de Códigos OTP Antidesinstalación
// Archivo: src/services/device/antiUninstall.service.ts
// Descripción: Emisión, invalidación y verificación de códigos OTP de 6 dígitos para
//              desactivar la protección antidesinstalación en dispositivos protegidos.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getAntiUninstallOtpEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import { notificationService } from '../notification.service.js';
import { maskEmail } from './device.helpers.js';

interface ActiveAntiUninstallCode {
  code: string;
  expiresAt: Date;
  createdAt: Date;
  email: string;
}

const activeAntiUninstallCodes = new Map<string, ActiveAntiUninstallCode>();

async function resolveAntiUninstallKey(deviceUuidOrId: string): Promise<string> {
  if (env.USE_MOCK_DATA) {
    const dev = mockDb.devices.find(
      (d) => d.deviceUuid === deviceUuidOrId || d.id === deviceUuidOrId,
    );
    return dev?.deviceUuid || deviceUuidOrId;
  }

  const dev = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid: deviceUuidOrId }, { id: deviceUuidOrId }],
    },
    select: { deviceUuid: true },
  });
  return dev?.deviceUuid || deviceUuidOrId;
}

/**
 * Genera y envía por correo electrónico un código de 6 dígitos al responsable
 * para autorizar la desactivación de la protección antidesinstalación en un dispositivo protegido.
 * Los códigos se persisten en PostgreSQL (`anti_uninstall_codes`).
 */
export async function requestAntiUninstallCode(input: { deviceUuid: string }) {
  let responsableEmail: string | null = null;
  let responsableUserId: string | null = null;
  let deviceName = 'Dispositivo Protegido';
  let tutorName = 'Responsable';
  let canonicalKey = input.deviceUuid;

  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.deviceUuid === input.deviceUuid || d.id === input.deviceUuid,
    );
    if (device) {
      canonicalKey = device.deviceUuid;
      responsableUserId = device.userId;
      deviceName = device.childName || device.deviceName || deviceName;
      const user = mockDb.users.find((u) => u.id === device.userId);
      if (user?.email) {
        responsableEmail = user.email;
      }
      if (user?.fullName) {
        tutorName = user.fullName;
      }
    }
  } else {
    const device = await prisma.device.findFirst({
      where: {
        isActive: true,
        OR: [{ deviceUuid: input.deviceUuid }, { id: input.deviceUuid }],
      },
      include: { user: true },
    });
    if (!device || !device.user?.email) {
      throw new AppError(
        'No se encontró un responsable vinculado con correo válido para este dispositivo.',
        404,
      );
    }
    canonicalKey = device.deviceUuid;
    responsableUserId = device.userId;
    deviceName = device.childName || device.deviceName || deviceName;
    responsableEmail = device.user.email;
    if (device.user.fullName) {
      tutorName = device.user.fullName;
    }
  }

  if (!responsableEmail) {
    throw new AppError(
      'No se encontró un correo electrónico del responsable para enviar el código.',
      404,
    );
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

  if (env.USE_MOCK_DATA) {
    activeAntiUninstallCodes.set(canonicalKey, {
      code,
      expiresAt,
      createdAt: now,
      email: responsableEmail,
    });
  } else {
    await prisma.antiUninstallCode.upsert({
      where: { deviceUuid: canonicalKey },
      update: {
        code,
        email: responsableEmail,
        expiresAt,
        createdAt: now,
      },
      create: {
        deviceUuid: canonicalKey,
        code,
        email: responsableEmail,
        expiresAt,
        createdAt: now,
      },
    });
  }

  const tpl = getAntiUninstallOtpEmail({
    displayName: tutorName,
    protectedName: deviceName,
    code,
    link: 'baprotege://actividad',
  });
  const mailResult = await emailService.sendEmail(
    responsableEmail,
    tpl.subject,
    tpl.text,
    tpl.html,
  );
  if (!mailResult.success && !env.USE_MOCK_DATA) {
    await prisma.antiUninstallCode
      .deleteMany({ where: { deviceUuid: canonicalKey } })
      .catch(() => {});
    throw new AppError(
      'No se pudo enviar el código al correo del responsable. Intentá nuevamente en unos minutos.',
      502,
    );
  }

  if (responsableUserId) {
    notificationService
      .sendAntiUninstallOtpRequestedAlert(responsableUserId, deviceName)
      .catch(() => {});
  }

  return {
    message: 'Código de verificación enviado al correo del responsable',
    maskedEmail: maskEmail(responsableEmail),
    expiresAt,
    code: env.NODE_ENV !== 'production' ? code : undefined,
  };
}

/**
 * Invalida el código de desactivación activo para un dispositivo.
 */
export async function invalidateAntiUninstallCode(input: { deviceUuid: string }) {
  const canonicalKey = await resolveAntiUninstallKey(input.deviceUuid);

  if (env.USE_MOCK_DATA) {
    activeAntiUninstallCodes.delete(canonicalKey);
    activeAntiUninstallCodes.delete(input.deviceUuid);
  } else {
    await prisma.antiUninstallCode.deleteMany({
      where: {
        deviceUuid: { in: Array.from(new Set([canonicalKey, input.deviceUuid])) },
      },
    });
  }
  return { success: true, message: 'Código invalidado con éxito' };
}

/**
 * Verifica el código de 6 dígitos ingresado por el usuario y lo consume si es válido.
 */
export async function verifyAntiUninstallCode(input: { deviceUuid: string; code: string }) {
  const canonicalKey = await resolveAntiUninstallKey(input.deviceUuid);

  const record = env.USE_MOCK_DATA
    ? activeAntiUninstallCodes.get(canonicalKey) ||
      activeAntiUninstallCodes.get(input.deviceUuid)
    : await prisma.antiUninstallCode.findFirst({
        where: {
          deviceUuid: { in: Array.from(new Set([canonicalKey, input.deviceUuid])) },
        },
      });

  if (!record) {
    throw new AppError(
      'No hay un código activo para este dispositivo o ya fue invalidado. Solicitá uno nuevo.',
      400,
    );
  }

  if (new Date() > record.expiresAt) {
    if (env.USE_MOCK_DATA) {
      activeAntiUninstallCodes.delete(canonicalKey);
    } else {
      await prisma.antiUninstallCode
        .deleteMany({ where: { deviceUuid: canonicalKey } })
        .catch(() => {});
    }
    throw new AppError('El código de verificación ha expirado. Solicitá uno nuevo.', 400);
  }

  if (record.code !== input.code.trim()) {
    throw new AppError(
      'El código ingresado es incorrecto. Verificá el código enviado al correo del responsable.',
      400,
    );
  }

  if (env.USE_MOCK_DATA) {
    activeAntiUninstallCodes.delete(canonicalKey);
    activeAntiUninstallCodes.delete(input.deviceUuid);
  } else {
    await prisma.antiUninstallCode.deleteMany({
      where: {
        deviceUuid: { in: Array.from(new Set([canonicalKey, input.deviceUuid])) },
      },
    });
  }

  return {
    success: true,
    message: 'Código de verificación aceptado',
  };
}
