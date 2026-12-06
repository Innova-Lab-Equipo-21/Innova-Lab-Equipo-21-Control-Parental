// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Fachada de Almacenamiento de Actividad
// Archivo: src/services/activity-storage.service.ts
// Descripción: Fachada modular que delega persistencia de pasatiempos, snapshots de apps
//              y cálculos de racha/precisión a los submódulos en src/services/activity/.
// ==============================================================================

import {
  computeStreakDays,
  computeWeeklyQuizAccuracyPct,
  formatDateKey,
} from './activity/dateAndStats.helpers.js';
import {
  listPasatiempoSessions,
  upsertPasatiempoSession,
} from './activity/pasatiempo.repository.js';
import {
  listAppUsageSnapshots,
  upsertAppUsageSnapshots,
} from './activity/appUsage.repository.js';
import type {
  PasatiempoGameType,
  PasatiempoStatus,
  StoredAppUsageSnapshot,
  StoredPasatiempoSession,
  UpsertAppUsageItemInput,
  UpsertPasatiempoSessionInput,
} from './activity/types.js';

export { formatDateKey };
export type {
  PasatiempoGameType,
  PasatiempoStatus,
  StoredAppUsageSnapshot,
  StoredPasatiempoSession,
  UpsertAppUsageItemInput,
  UpsertPasatiempoSessionInput,
};

export class ActivityStorageService {
  public upsertPasatiempoSession(
    input: UpsertPasatiempoSessionInput,
  ): Promise<StoredPasatiempoSession> {
    return upsertPasatiempoSession(input);
  }

  public listPasatiempoSessions(
    deviceIds: string[],
    daysBack: number = 30,
  ): Promise<StoredPasatiempoSession[]> {
    return listPasatiempoSessions(deviceIds, daysBack);
  }

  public upsertAppUsageSnapshots(
    deviceId: string,
    dateKey: string,
    apps: UpsertAppUsageItemInput[],
  ): Promise<StoredAppUsageSnapshot[]> {
    return upsertAppUsageSnapshots(deviceId, dateKey, apps);
  }

  public listAppUsageSnapshots(
    deviceIds: string[],
    dateKey: string = formatDateKey(),
  ): Promise<StoredAppUsageSnapshot[]> {
    return listAppUsageSnapshots(deviceIds, dateKey);
  }

  public computeStreakDays(
    sessions: StoredPasatiempoSession[],
    profileType: 'MENOR' | 'ADULTO',
    todayKey: string = formatDateKey(),
  ): number {
    return computeStreakDays(sessions, profileType, todayKey);
  }

  public computeWeeklyQuizAccuracyPct(
    sessions: StoredPasatiempoSession[],
    todayKey: string = formatDateKey(),
  ): number {
    return computeWeeklyQuizAccuracyPct(sessions, todayKey);
  }
}

export const activityStorageService = new ActivityStorageService();
