// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Helpers de Dispositivos
// Archivo: src/services/device/device.helpers.ts
// Descripción: Parseo de fechas, mapeo de género, generación de códigos y resolución de permisos.
// ==============================================================================

import crypto from 'crypto';
import { Gender } from '@prisma/client';

export const MAX_DEVICES_PER_USER = 5;

export function generateRandomPairingCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function parseBirthDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const parts = trimmed.split(/[/.-]/);
  if (parts.length === 3) {
    if (parts[0].length <= 2 && parts[2].length === 4) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      return new Date(Date.UTC(year, month, day));
    }
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function mapGender(gender?: string): Gender | null {
  if (!gender) return null;
  const g = gender.toUpperCase().replace(/\s+/g, '_');
  if (['MASCULINO', 'FEMENINO', 'OTRO', 'NO_INFORMADO'].includes(g)) {
    return g as Gender;
  }
  return null;
}

/**
 * Resuelve el estado granular real de los 6 permisos de un dispositivo a partir
 * de `device_status.permissions_detail` (o fallback heredado si aún no envió detalle).
 */
export function resolveDevicePermissions(status?: {
  effectiveStatus?: string | null;
  vpnActive?: boolean | null;
  permissionsOk?: boolean | null;
  permissionsDetail?: unknown;
} | null) {
  const vpn = Boolean(status?.vpnActive);
  const detail =
    status?.permissionsDetail &&
    typeof status.permissionsDetail === 'object' &&
    !Array.isArray(status.permissionsDetail)
      ? (status.permissionsDetail as Record<string, unknown>)
      : null;

  const isLinked = status?.effectiveStatus !== 'INACTIVE';
  const permissionsOk = Boolean(status?.permissionsOk);

  const perms = detail
    ? {
        vpn: typeof detail.vpn === 'boolean' ? detail.vpn : vpn,
        accessibility: Boolean(detail.accessibility),
        notifications: Boolean(detail.notifications),
        batteryOptimization: Boolean(detail.batteryOptimization),
        location: Boolean(detail.location),
        usageStats: Boolean(detail.usageStats),
      }
    : {
        vpn,
        accessibility: isLinked && permissionsOk,
        notifications: isLinked && permissionsOk,
        batteryOptimization: isLinked && permissionsOk,
        location: isLinked && permissionsOk,
        usageStats: isLinked && permissionsOk,
      };

  const grantedCount = Object.values(perms).filter(Boolean).length;
  return {
    ...perms,
    grantedCount,
  };
}

export function maskEmail(email: string): string {
  const [localPart, domain] = email.split('@');
  const maskedLocal =
    localPart && localPart.length > 2
      ? `${localPart[0]}***${localPart[localPart.length - 1]}`
      : `${localPart ? localPart[0] : 't'}***`;
  return `${maskedLocal}@${domain || ''}`;
}
