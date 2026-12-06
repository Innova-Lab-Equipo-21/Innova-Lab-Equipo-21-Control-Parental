// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Helpers de Fechas, Normalización y Estadísticas
// Archivo: src/services/activity/dateAndStats.helpers.ts
// Descripción: Formateo de claves de fecha, normalización de registros y cálculos de racha/quiz.
// ==============================================================================

import {
  PasatiempoGameType,
  PasatiempoStatus,
  StoredAppUsageSnapshot,
  StoredPasatiempoSession,
} from './types.js';
import { formatArgentinaDateKey } from '../../utils/timezone.js';

export function formatDateKey(date: Date = new Date()): string {
  return formatArgentinaDateKey(date);
}

export function getPreviousDateKey(dateKey: string, daysBack: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - daysBack));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeStoredSession(row: any): StoredPasatiempoSession {
  let parsedDetails: Record<string, unknown> | null = null;
  if (row.details && typeof row.details === 'object') {
    parsedDetails = row.details as Record<string, unknown>;
  } else if (typeof row.details === 'string') {
    try {
      parsedDetails = JSON.parse(row.details);
    } catch {
      parsedDetails = null;
    }
  }

  const completedAtRaw = row.completed_at ?? row.completedAt ?? null;
  const updatedAtRaw = row.updated_at ?? row.updatedAt ?? new Date();

  return {
    id: String(row.id),
    deviceId: String(row.device_id ?? row.deviceId),
    dateKey: String(row.date_key ?? row.dateKey),
    gameType: String(row.game_type ?? row.gameType).toUpperCase() as PasatiempoGameType,
    status: String(row.status || 'PENDING').toUpperCase() as PasatiempoStatus,
    correctCount: Number(row.correct_count ?? row.correctCount ?? 0),
    wrongCount: Number(row.wrong_count ?? row.wrongCount ?? 0),
    totalItems: Number(row.total_items ?? row.totalItems ?? 0),
    attempts: Number(row.attempts ?? 0),
    details: parsedDetails,
    completedAt: completedAtRaw ? new Date(completedAtRaw).toISOString() : null,
    updatedAt: new Date(updatedAtRaw).toISOString(),
  };
}

export function normalizeStoredAppUsage(row: any): StoredAppUsageSnapshot {
  const rawLimit = row.daily_limit_minutes ?? row.dailyLimitMinutes;
  const updatedAtRaw = row.updated_at ?? row.updatedAt ?? new Date();
  return {
    id: String(row.id),
    deviceId: String(row.device_id ?? row.deviceId),
    dateKey: String(row.date_key ?? row.dateKey),
    packageName: String(row.package_name ?? row.packageName),
    appName: String(row.app_name ?? row.appName),
    usedMinutes: Math.max(0, Number(row.used_minutes ?? row.usedMinutes ?? 0)),
    dailyLimitMinutes:
      rawLimit === null || rawLimit === undefined ? null : Math.max(0, Number(rawLimit)),
    isBlocked: Boolean(row.is_blocked ?? row.isBlocked ?? false),
    updatedAt: new Date(updatedAtRaw).toISOString(),
  };
}

/**
 * Calcula la racha (días consecutivos) de un dispositivo a partir de sus sesiones.
 * - Para ADULTO: días consecutivos con QUIZ completado.
 * - Para MENOR: días consecutivos con al menos un juego completado.
 */
export function computeStreakDays(
  sessions: StoredPasatiempoSession[],
  profileType: 'MENOR' | 'ADULTO',
  todayKey: string = formatDateKey(),
): number {
  const completedDates = new Set<string>();
  for (const s of sessions) {
    if (s.status !== 'COMPLETED') continue;
    if (profileType === 'ADULTO' && s.gameType !== 'QUIZ') continue;
    completedDates.add(s.dateKey);
  }

  if (completedDates.size === 0) return 0;

  let streak = 0;
  let offset = completedDates.has(todayKey) ? 0 : 1;

  while (offset < 365) {
    const checkKey = getPreviousDateKey(todayKey, offset);
    if (completedDates.has(checkKey)) {
      streak += 1;
      offset += 1;
    } else {
      break;
    }
  }

  return streak;
}

/**
 * Calcula porcentaje semanal de aciertos de Quiz (últimos 7 días).
 */
export function computeWeeklyQuizAccuracyPct(
  sessions: StoredPasatiempoSession[],
  todayKey: string = formatDateKey(),
): number {
  const minKey = getPreviousDateKey(todayKey, 6);
  const quizSessions = sessions.filter(
    (s) => s.gameType === 'QUIZ' && s.dateKey >= minKey && s.dateKey <= todayKey,
  );
  const totalCorrect = quizSessions.reduce((sum, s) => sum + s.correctCount, 0);
  const totalQuestions = quizSessions.reduce(
    (sum, s) => sum + Math.max(s.totalItems, s.correctCount + s.wrongCount),
    0,
  );
  if (totalQuestions <= 0) return 0;
  return Math.round((totalCorrect / totalQuestions) * 100);
}
