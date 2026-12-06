// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Repositorio de Sesiones de Pasatiempos
// Archivo: src/services/activity/pasatiempo.repository.ts
// Descripción: Persistencia en PostgreSQL y MockDB para sesiones diarias de pasatiempos.
// ==============================================================================

import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb, MockPasatiempoSession } from '../../config/mock-database.js';
import {
  formatDateKey,
  getPreviousDateKey,
  normalizeStoredSession,
} from './dateAndStats.helpers.js';
import { StoredPasatiempoSession, UpsertPasatiempoSessionInput } from './types.js';

/**
 * Crea o actualiza la sesión diaria de un pasatiempo para un dispositivo.
 */
export async function upsertPasatiempoSession(
  input: UpsertPasatiempoSessionInput,
): Promise<StoredPasatiempoSession> {
  const now = new Date();
  const completedAt =
    input.status === 'COMPLETED'
      ? input.completedAt
        ? new Date(input.completedAt)
        : now
      : null;

  if (env.USE_MOCK_DATA) {
    const existing = mockDb.pasatiempoSessions.find(
      (s) =>
        s.deviceId === input.deviceId &&
        s.dateKey === input.dateKey &&
        s.gameType === input.gameType,
    );

    if (existing) {
      existing.status = input.status;
      existing.correctCount = input.correctCount;
      existing.wrongCount = input.wrongCount;
      existing.totalItems = input.totalItems;
      existing.attempts = input.attempts;
      existing.details = input.details ?? null;
      existing.completedAt = completedAt ?? existing.completedAt ?? null;
      existing.updatedAt = now;
      return normalizeStoredSession(existing);
    }

    const created: MockPasatiempoSession = {
      id: `pas-${crypto.randomUUID()}`,
      deviceId: input.deviceId,
      dateKey: input.dateKey,
      gameType: input.gameType,
      status: input.status,
      correctCount: input.correctCount,
      wrongCount: input.wrongCount,
      totalItems: input.totalItems,
      attempts: input.attempts,
      details: input.details ?? null,
      completedAt,
      createdAt: now,
      updatedAt: now,
    };
    mockDb.pasatiempoSessions.push(created);
    return normalizeStoredSession(created);
  }

  const id = crypto.randomUUID();
  const detailsJson = input.details ? JSON.stringify(input.details) : null;

  const rows = await prisma.$queryRaw<any[]>`
    INSERT INTO "public"."pasatiempo_sessions" (
      "id", "device_id", "date_key", "game_type", "status",
      "correct_count", "wrong_count", "total_items", "attempts",
      "details", "completed_at", "created_at", "updated_at"
    )
    VALUES (
      ${id}, ${input.deviceId}, ${input.dateKey}, ${input.gameType}, ${input.status},
      ${input.correctCount}, ${input.wrongCount}, ${input.totalItems}, ${input.attempts},
      CAST(${detailsJson} AS jsonb), ${completedAt}, ${now}, ${now}
    )
    ON CONFLICT ("device_id", "date_key", "game_type")
    DO UPDATE SET
      "status" = EXCLUDED."status",
      "correct_count" = EXCLUDED."correct_count",
      "wrong_count" = EXCLUDED."wrong_count",
      "total_items" = EXCLUDED."total_items",
      "attempts" = EXCLUDED."attempts",
      "details" = EXCLUDED."details",
      "completed_at" = COALESCE(EXCLUDED."completed_at", "public"."pasatiempo_sessions"."completed_at"),
      "updated_at" = EXCLUDED."updated_at"
    RETURNING *
  `;

  return normalizeStoredSession(rows[0]);
}

/**
 * Obtiene sesiones de pasatiempos para uno o más dispositivos en un rango de días.
 */
export async function listPasatiempoSessions(
  deviceIds: string[],
  daysBack: number = 30,
): Promise<StoredPasatiempoSession[]> {
  if (deviceIds.length === 0) return [];
  const todayKey = formatDateKey();
  const minDateKey = getPreviousDateKey(todayKey, daysBack);

  if (env.USE_MOCK_DATA) {
    const idSet = new Set(deviceIds);
    return mockDb.pasatiempoSessions
      .filter((s) => idSet.has(s.deviceId) && s.dateKey >= minDateKey)
      .map(normalizeStoredSession);
  }

  const rows = await prisma.$queryRaw<any[]>`
    SELECT *
    FROM "public"."pasatiempo_sessions"
    WHERE "device_id" = ANY(${deviceIds}::text[])
      AND "date_key" >= ${minDateKey}
    ORDER BY "date_key" DESC, "updated_at" DESC
  `;
  return (rows || []).map(normalizeStoredSession);
}
