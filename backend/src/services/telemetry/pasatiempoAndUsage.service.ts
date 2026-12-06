// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Pasatiempos y Consumo Diario de Aplicaciones
// Archivo: src/services/telemetry/pasatiempoAndUsage.service.ts
// Descripción: Registro y consulta de sesiones de pasatiempos y snapshots de uso por dispositivo.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import {
  activityStorageService,
  formatDateKey,
} from '../activity-storage.service.js';
import { RecordAppUsageInput, RecordPasatiempoInput } from './types.js';

async function resolveDeviceId(
  deviceUuid: string,
): Promise<{ deviceId: string; personType: 'MENOR' | 'ADULTO' }> {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.deviceUuid === deviceUuid || d.id === deviceUuid,
    );
    const personType = device?.personType?.toUpperCase() === 'ADULTO' ? 'ADULTO' : 'MENOR';
    return {
      deviceId: device ? device.id : deviceUuid,
      personType,
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid }, { id: deviceUuid }],
    },
    select: { id: true, personType: true },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  return {
    deviceId: device.id,
    personType: device.personType === 'ADULTO' ? 'ADULTO' : 'MENOR',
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
 * Registra el consumo diario (en minutos) de las apps bloqueadas en el dispositivo.
 */
export async function recordAppUsageSnapshot(input: RecordAppUsageInput) {
  const { deviceId } = await resolveDeviceId(input.deviceUuid);
  const dateKey = input.dateKey || formatDateKey();
  const snapshots = await activityStorageService.upsertAppUsageSnapshots(
    deviceId,
    dateKey,
    input.apps,
  );

  return {
    deviceId,
    dateKey,
    apps: snapshots,
  };
}
