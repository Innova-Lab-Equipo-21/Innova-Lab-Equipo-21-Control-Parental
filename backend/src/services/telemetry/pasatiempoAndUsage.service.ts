// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Pasatiempos y Consumo Diario de Aplicaciones
// Archivo: src/services/telemetry/pasatiempoAndUsage.service.ts
// Descripción: Registro y consulta de sesiones de pasatiempos y snapshots de uso
//              por dispositivo, con alertas de límites diarios al Responsable.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import {
  activityStorageService,
  formatDateKey,
} from '../activity-storage.service.js';
import {
  notifyProtectedTimeLimitReachedIfNeeded,
  notifySelfProtectionTimeLimitIfNeeded,
} from './telemetryNotifications.service.js';
import {
  NotifiableDeviceContext,
  RecordAppUsageInput,
  RecordPasatiempoInput,
  RecordSelfAppUsageInput,
} from './types.js';

async function resolveDeviceId(
  deviceUuid: string,
): Promise<{
  deviceId: string;
  personType: 'MENOR' | 'ADULTO';
  notifiableDevice: NotifiableDeviceContext | null;
}> {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.deviceUuid === deviceUuid || d.id === deviceUuid,
    );
    const personType = device?.personType?.toUpperCase() === 'ADULTO' ? 'ADULTO' : 'MENOR';
    const user = device ? mockDb.users.find((u) => u.id === device.userId) : null;
    return {
      deviceId: device ? device.id : deviceUuid,
      personType,
      notifiableDevice: device
        ? {
            id: device.id,
            userId: device.userId,
            childName: device.childName,
            deviceName: device.deviceName,
            personType: device.personType,
            config: device.config,
            user: user ? { email: user.email, fullName: user.fullName } : null,
          }
        : null,
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid }, { id: deviceUuid }],
    },
    include: { user: true, config: true },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  return {
    deviceId: device.id,
    personType: device.personType === 'ADULTO' ? 'ADULTO' : 'MENOR',
    notifiableDevice: device,
  };
}

/**
 * Registra progreso o finalización diaria de un pasatiempo (Quiz, Sopa de letras o Memoria).
 */
export async function recordPasatiempoProgress(input: RecordPasatiempoInput) {
  const { deviceId, personType } = await resolveDeviceId(input.deviceUuid);
  const dateKey = input.dateKey || formatDateKey();
  const totalItems = Math.max(0, Math.round(input.totalItems));
  const correctCount = Math.max(0, Math.round(input.correctCount));
  const wrongCount =
    input.wrongCount !== undefined
      ? Math.max(0, Math.round(input.wrongCount))
      : Math.max(0, totalItems - correctCount);

  const session = await activityStorageService.upsertPasatiempoSession({
    deviceId,
    dateKey,
    gameType: input.gameType,
    status: input.status,
    correctCount,
    wrongCount,
    totalItems,
    attempts: Math.max(0, Math.round(input.attempts ?? 0)),
    details: input.details ?? null,
    completedAt: input.completedAt ?? null,
  });

  const history = await activityStorageService.listPasatiempoSessions([deviceId], 30);
  const streakDays = activityStorageService.computeStreakDays(history, personType, dateKey);
  const weeklyQuizAccuracyPct = activityStorageService.computeWeeklyQuizAccuracyPct(
    history,
    dateKey,
  );

  return {
    session,
    streakDays,
    weeklyQuizAccuracyPct,
  };
}

/**
 * Devuelve las sesiones de pasatiempos del dispositivo (hoy + historial reciente, racha y semanal).
 */
export async function getDevicePasatiempos(
  deviceUuid: string,
  dateKey: string = formatDateKey(),
) {
  const { deviceId, personType } = await resolveDeviceId(deviceUuid);
  const history = await activityStorageService.listPasatiempoSessions([deviceId], 30);
  const todaySessions = history.filter((s) => s.dateKey === dateKey);
  const streakDays = activityStorageService.computeStreakDays(history, personType, dateKey);
  const weeklyQuizAccuracyPct = activityStorageService.computeWeeklyQuizAccuracyPct(
    history,
    dateKey,
  );

  return {
    deviceId,
    dateKey,
    profileType: personType,
    today: todaySessions,
    history,
    streakDays,
    weeklyQuizAccuracyPct,
  };
}

/**
 * Registra el consumo diario (en minutos) de las apps bloqueadas en un dispositivo protegido
 * y notifica al Responsable si alguna alcanzó su límite diario.
 */
export async function recordAppUsageSnapshot(input: RecordAppUsageInput) {
  const { deviceId, notifiableDevice } = await resolveDeviceId(input.deviceUuid);
  const dateKey = input.dateKey || formatDateKey();
  const snapshots = await activityStorageService.upsertAppUsageSnapshots(
    deviceId,
    dateKey,
    input.apps,
  );

  if (notifiableDevice) {
    notifyProtectedTimeLimitReachedIfNeeded({
      device: notifiableDevice,
      dateKey,
      apps: input.apps,
    }).catch(() => {});
  }

  return {
    deviceId,
    dateKey,
    apps: snapshots,
  };
}

/**
 * Evalúa el consumo diario (en minutos) de apps en Autoprotección del Responsable
 * y dispara alerta preventiva al acercarse al límite (>= 80%).
 */
export async function recordSelfAppUsageSnapshot(input: RecordSelfAppUsageInput) {
  const dateKey = input.dateKey || formatDateKey();
  let responsableName = 'Responsable';
  let responsableEmail: string | null = null;

  if (env.USE_MOCK_DATA) {
    const user = mockDb.users.find((u) => u.id === input.userId);
    if (!user) {
      throw new AppError('Usuario no encontrado', 404);
    }
    responsableName = user.fullName || responsableName;
    responsableEmail = user.email || null;
  } else {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true, fullName: true, email: true },
    });
    if (!user) {
      throw new AppError('Usuario no encontrado', 404);
    }
    responsableName = user.fullName || responsableName;
    responsableEmail = user.email || null;
  }

  await notifySelfProtectionTimeLimitIfNeeded({
    userId: input.userId,
    responsableName,
    responsableEmail,
    dateKey,
    apps: input.apps,
  }).catch(() => {});

  return {
    deviceId: 'self',
    dateKey,
    appsCount: input.apps.length,
  };
}
