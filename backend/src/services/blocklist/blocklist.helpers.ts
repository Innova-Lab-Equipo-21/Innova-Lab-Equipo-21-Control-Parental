// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Helpers de Listas de Bloqueo
// Archivo: src/services/blocklist/blocklist.helpers.ts
// Descripción: Normalización de deviceIds, límites diarios, nombres de paquete y filtros de alcance.
// ==============================================================================

export const SAFE_PLATFORM_DOMAINS = new Set([
  'play.google.com',
  'google.com',
  'googleapis.com',
  'gstatic.com',
  'android.com',
  'clients3.google.com',
  'connectivitycheck.gstatic.com',
]);

export function normalizeDeviceIds(deviceIds?: string[]): string[] {
  if (!Array.isArray(deviceIds)) return [];
  return Array.from(
    new Set(deviceIds.map((id) => String(id || '').trim()).filter((id) => id.length > 0)),
  );
}

export function normalizeDeviceLimits(
  limits?: Record<string, number | null | undefined> | null,
): Record<string, number> | null {
  if (!limits || typeof limits !== 'object') return null;
  const cleaned: Record<string, number> = {};
  for (const [key, val] of Object.entries(limits)) {
    const cleanKey = key.trim();
    if (!cleanKey) continue;
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      cleaned[cleanKey] = Math.round(val);
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

export function normalizeDailyLimit(limit?: number | null): number | null {
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    return Math.round(limit);
  }
  return null;
}

export function normalizePackageName(appName: string, packageName?: string): string {
  const trimmed = (packageName || '').trim().toLowerCase();
  if (trimmed.length > 0) return trimmed;
  const slug = appName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  return `com.${slug || 'custom'}.app`;
}

export function ruleAppliesToDevice(
  rule: {
    isActive?: boolean;
    applyToAll?: boolean;
    deviceIds?: string[];
    sourceDeviceId?: string | null;
  },
  device: { id: string; deviceUuid: string },
): boolean {
  if (rule.isActive === false) return false;
  if (rule.applyToAll !== false) return true;
  if (
    rule.sourceDeviceId &&
    (rule.sourceDeviceId === device.id || rule.sourceDeviceId === device.deviceUuid)
  ) {
    return true;
  }
  const ids = Array.isArray(rule.deviceIds) ? rule.deviceIds : [];
  return ids.includes(device.id) || ids.includes(device.deviceUuid);
}

export function resolveLimitForDevice(
  app: {
    dailyLimitMinutes?: number | null;
    deviceLimits?: unknown;
  },
  device: { id: string; deviceUuid: string },
): number | undefined {
  const limitsObj =
    app.deviceLimits && typeof app.deviceLimits === 'object'
      ? (app.deviceLimits as Record<string, unknown>)
      : null;
  if (limitsObj) {
    const byId = limitsObj[device.id];
    if (typeof byId === 'number' && Number.isFinite(byId) && byId > 0) {
      return Math.round(byId);
    }
    const byUuid = limitsObj[device.deviceUuid];
    if (typeof byUuid === 'number' && Number.isFinite(byUuid) && byUuid > 0) {
      return Math.round(byUuid);
    }
  }
  if (
    typeof app.dailyLimitMinutes === 'number' &&
    Number.isFinite(app.dailyLimitMinutes) &&
    app.dailyLimitMinutes > 0
  ) {
    return Math.round(app.dailyLimitMinutes);
  }
  return undefined;
}
