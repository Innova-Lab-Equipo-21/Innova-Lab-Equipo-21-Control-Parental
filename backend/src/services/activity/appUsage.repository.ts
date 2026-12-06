// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Repositorio de Uso Diario de Aplicaciones
// Archivo: src/services/activity/appUsage.repository.ts
// Descripción: Persistencia en PostgreSQL y MockDB para snapshots diarios de uso de apps.
// ==============================================================================

import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb, MockAppUsageSnapshot } from '../../config/mock-database.js';
import { formatDateKey, normalizeStoredAppUsage } from './dateAndStats.helpers.js';
import { StoredAppUsageSnapshot, UpsertAppUsageItemInput } from './types.js';

/**
 * Registra snapshots de uso diario de aplicaciones bloqueadas para un dispositivo.
 */
export async function upsertAppUsageSnapshots(
  deviceId: string,
  dateKey: string,
  apps: UpsertAppUsageItemInput[],
): Promise<StoredAppUsageSnapshot[]> {
  const now = new Date();
  const results: StoredAppUsageSnapshot[] = [];

  for (const app of apps) {
    const pkg = (app.packageName || app.appName).trim().toLowerCase();
    if (!pkg) continue;
    const usedMinutes = Math.max(0, Math.round(app.usedMinutes));
    const dailyLimitMinutes =
      app.dailyLimitMinutes === undefined || app.dailyLimitMinutes === null
        ? null
        : Math.max(0, Math.round(app.dailyLimitMinutes));
    const isBlocked = Boolean(app.isBlocked);

    if (env.USE_MOCK_DATA) {
      const existing = mockDb.appUsageSnapshots.find(
        (s) => s.deviceId === deviceId && s.dateKey === dateKey && s.packageName === pkg,
      );
      if (existing) {
        existing.appName = app.appName;
        existing.usedMinutes = usedMinutes;
        existing.dailyLimitMinutes = dailyLimitMinutes;
        existing.isBlocked = isBlocked;
        existing.updatedAt = now;
        results.push(normalizeStoredAppUsage(existing));
      } else {
        const created: MockAppUsageSnapshot = {
          id: `appu-${crypto.randomUUID()}`,
          deviceId,
          dateKey,
          packageName: pkg,
          appName: app.appName,
          usedMinutes,
          dailyLimitMinutes,
          isBlocked,
          createdAt: now,
          updatedAt: now,
        };
        mockDb.appUsageSnapshots.push(created);
        results.push(normalizeStoredAppUsage(created));
      }
      continue;
    }

    const id = crypto.randomUUID();
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO "public"."app_usage_snapshots" (
        "id", "device_id", "date_key", "package_name", "app_name",
        "used_minutes", "daily_limit_minutes", "is_blocked",
        "created_at", "updated_at"
      )
      VALUES (
        ${id}, ${deviceId}, ${dateKey}, ${pkg}, ${app.appName},
        ${usedMinutes}, ${dailyLimitMinutes}, ${isBlocked},
        ${now}, ${now}
      )
      ON CONFLICT ("device_id", "date_key", "package_name")
      DO UPDATE SET
        "app_name" = EXCLUDED."app_name",
        "used_minutes" = EXCLUDED."used_minutes",
        "daily_limit_minutes" = EXCLUDED."daily_limit_minutes",
        "is_blocked" = EXCLUDED."is_blocked",
        "updated_at" = EXCLUDED."updated_at"
      RETURNING *
    `;
    if (rows && rows[0]) {
      results.push(normalizeStoredAppUsage(rows[0]));
    }
  }

  return results;
}

/**
 * Lista snapshots de uso de aplicaciones para uno o más dispositivos en una fecha dada.
 */
export async function listAppUsageSnapshots(
  deviceIds: string[],
  dateKey: string = formatDateKey(),
): Promise<StoredAppUsageSnapshot[]> {
  if (deviceIds.length === 0) return [];

  if (env.USE_MOCK_DATA) {
    const idSet = new Set(deviceIds);
    return mockDb.appUsageSnapshots
      .filter((s) => idSet.has(s.deviceId) && s.dateKey === dateKey)
      .sort((a, b) => b.usedMinutes - a.usedMinutes)
      .map(normalizeStoredAppUsage);
  }

  const rows = await prisma.$queryRaw<any[]>`
    SELECT *
    FROM "public"."app_usage_snapshots"
    WHERE "device_id" = ANY(${deviceIds}::text[])
      AND "date_key" = ${dateKey}
    ORDER BY "used_minutes" DESC, "app_name" ASC
  `;
  return (rows || []).map(normalizeStoredAppUsage);
}
