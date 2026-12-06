// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Notificaciones Push y Email de Telemetría
// Archivo: src/services/telemetry/telemetryNotifications.service.ts
// Descripción: Despacho de alertas push (FCM) y correos exclusivamente para el
//              Responsable en eventos de bloqueo, límites de tiempo, seguridad
//              y permisos revocados.
// ==============================================================================

import { SecurityEventType } from '@prisma/client';
import {
  getBlockedAppAlertEmail,
  getBlockedSiteAlertEmail,
  getCustomBlockedSiteAlertEmail,
  getPermissionDisabledAlertEmail,
  getProtectedTimeLimitReachedEmail,
  getSecurityBypassAlertEmail,
  getSelfProtectionAppLimitEmail,
  getSelfProtectionAppReminderEmail,
  getSelfProtectionSiteReminderEmail,
  getUninstallAttemptAlertEmail,
} from '../../templates/emails/index.js';
import { HeartbeatPayload } from '../../types/index.js';
import { UpsertAppUsageItemInput } from '../activity-storage.service.js';
import { emailService } from '../email.service.js';
import { notificationService } from '../notification.service.js';
import { NotifiableDeviceContext } from './types.js';

const ACTIVITY_LINK = 'baprotege://activity';
const SITES_AND_APPS_LINK = 'baprotege://sites-and-apps';
const LIMITS_LINK = 'baprotege://limits';
const DEVICES_LINK = 'baprotege://dispositivos';

const SELF_TIME_LIMIT_WARNING_RATIO = 0.8;

// Deduplicación diaria en memoria para alertas de límite de tiempo (evita spam en cada snapshot)
const sentTimeLimitAlerts = new Set<string>();

/**
 * Reinicia el registro en memoria de alertas de límite enviadas (uso en pruebas).
 */
export function resetTimeLimitAlertDeduplication() {
  sentTimeLimitAlerts.clear();
}

function formatPermissionName(raw?: string): string | undefined {
  const clean = raw?.trim();
  if (!clean) return undefined;
  const map: Record<string, string> = {
    vpn: 'VPN',
    accessibility: 'Accesibilidad',
    notifications: 'Notificaciones',
    batteryoptimization: 'Optimización de batería',
    battery_optimization: 'Optimización de batería',
    location: 'Ubicación',
    usagestats: 'Estadísticas de uso',
    usage_stats: 'Estadísticas de uso',
  };
  const key = clean.toLowerCase().replace(/\s+/g, '');
  return map[key] || clean;
}

function resolvePermissionNameFromSecurityEvent(
  description?: string,
  metadata?: Record<string, unknown>,
): string | undefined {
  const fromMeta =
    typeof metadata?.permissionName === 'string'
      ? metadata.permissionName
      : typeof metadata?.permission === 'string'
        ? metadata.permission
        : undefined;
  if (fromMeta?.trim()) {
    return formatPermissionName(fromMeta);
  }

  const descLower = (description || '').toLowerCase();
  if (descLower.includes('vpn')) return 'VPN';
  if (descLower.includes('accesib') || descLower.includes('accessib')) return 'Accesibilidad';
  if (descLower.includes('notific')) return 'Notificaciones';
  if (descLower.includes('bater') || descLower.includes('battery')) return 'Optimización de batería';
  if (descLower.includes('ubicac') || descLower.includes('location')) return 'Ubicación';
  if (descLower.includes('uso') || descLower.includes('usage')) return 'Estadísticas de uso';
  return undefined;
}

/**
 * Envía notificaciones (push + email) al Responsable cuando un dispositivo protegido
 * (Menor o Adulto vinculado) intenta acceder a un sitio o app bloqueada.
 */
export async function sendBlockedEventNotifications(
  device: NotifiableDeviceContext,
  attemptedDomain: string,
  sourceListType: string,
  itemType: 'SITE' | 'APP',
) {
  const userId = device.userId;
  const protectedName = device.childName || device.deviceName;
  const responsableName = device.user?.fullName || 'Responsable';
  const normalizedSource = sourceListType.toUpperCase();
  const isLotba = normalizedSource === 'LOTBA' || normalizedSource === 'OFFICIAL_LOTBA';

  try {
    if (itemType === 'APP') {
      await notificationService.sendBlockedAppAttemptAlert(
        userId,
        protectedName,
        attemptedDomain,
      );
    } else if (isLotba) {
      await notificationService.sendLotbaBlockedSiteAlert(userId, protectedName);
    } else {
      await notificationService.sendCustomBlockedSiteAlert(userId, protectedName);
    }
  } catch (pushError: any) {
    console.error(
      'Error enviando notificación push de evento bloqueado:',
      pushError?.message || pushError,
    );
  }

  if (device.user?.email) {
    if (itemType === 'APP') {
      const emailData = getBlockedAppAlertEmail({
        displayName: responsableName,
        protectedName,
        appName: attemptedDomain,
        link: ACTIVITY_LINK,
      });
      await emailService.sendEmail(
        device.user.email,
        emailData.subject,
        emailData.text,
        emailData.html,
      );
    } else if (isLotba) {
      const emailData = getBlockedSiteAlertEmail({
        displayName: responsableName,
        protectedName,
        link: ACTIVITY_LINK,
      });
      await emailService.sendEmail(
        device.user.email,
        emailData.subject,
        emailData.text,
        emailData.html,
      );
    } else {
      const emailData = getCustomBlockedSiteAlertEmail({
        displayName: responsableName,
        protectedName,
        link: ACTIVITY_LINK,
      });
      await emailService.sendEmail(
        device.user.email,
        emailData.subject,
        emailData.text,
        emailData.html,
      );
    }
  }
}

/**
 * Envía notificaciones (push + email) al Responsable cuando ocurre un bloqueo
 * en su propio dispositivo (Autoprotección).
 */
export async function sendSelfProtectionBlockedEventNotifications(input: {
  userId: string;
  responsableName: string;
  responsableEmail?: string | null;
  attemptedDomain: string;
  itemType: 'SITE' | 'APP';
}) {
  const { userId, responsableName, responsableEmail, attemptedDomain, itemType } = input;

  try {
    if (itemType === 'APP') {
      await notificationService.sendSelfProtectionBlockedAppAlert(userId, attemptedDomain);
    } else {
      await notificationService.sendSelfProtectionBlockedSiteAlert(userId);
    }
  } catch (pushError: any) {
    console.error(
      'Error enviando notificación push de autoprotección:',
      pushError?.message || pushError,
    );
  }

  if (responsableEmail) {
    const emailData =
      itemType === 'APP'
        ? getSelfProtectionAppReminderEmail({
            displayName: responsableName,
            appName: attemptedDomain,
            link: SITES_AND_APPS_LINK,
          })
        : getSelfProtectionSiteReminderEmail({
            displayName: responsableName,
            siteName: attemptedDomain,
            link: SITES_AND_APPS_LINK,
          });
    await emailService
      .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
      .catch(() => {});
  }
}

/**
 * Evalúa el uso diario de apps en Autoprotección del Responsable y notifica cuando
 * el consumo alcanza al menos el 80% del límite configurado (1 vez por app y día).
 */
export async function notifySelfProtectionTimeLimitIfNeeded(input: {
  userId: string;
  responsableName: string;
  responsableEmail?: string | null;
  dateKey: string;
  apps: UpsertAppUsageItemInput[];
}) {
  const { userId, responsableName, responsableEmail, dateKey, apps } = input;

  for (const app of apps) {
    const limit = typeof app.dailyLimitMinutes === 'number' ? app.dailyLimitMinutes : 0;
    if (limit <= 0) continue;

    const warningThreshold = Math.ceil(limit * SELF_TIME_LIMIT_WARNING_RATIO);
    const isNearLimit = app.usedMinutes >= warningThreshold && app.usedMinutes < limit;
    if (!isNearLimit) continue;

    const dedupeKey = `self:${userId}:${dateKey}:${(app.packageName || app.appName).toLowerCase()}`;
    if (sentTimeLimitAlerts.has(dedupeKey)) continue;
    sentTimeLimitAlerts.add(dedupeKey);

    try {
      await notificationService.sendSelfProtectionTimeLimitAlert(userId, app.appName);
    } catch (pushError: any) {
      console.error(
        'Error enviando notificación push de límite de tiempo (autoprotección):',
        pushError?.message || pushError,
      );
    }

    if (responsableEmail) {
      const emailData = getSelfProtectionAppLimitEmail({
        displayName: responsableName,
        appName: app.appName,
        link: LIMITS_LINK,
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  }
}

/**
 * Evalúa el uso diario de apps de un dispositivo protegido y notifica al Responsable
 * (push + email) cuando una app alcanza o supera su límite diario (1 vez por dispositivo, app y día).
 */
export async function notifyProtectedTimeLimitReachedIfNeeded(input: {
  device: NotifiableDeviceContext;
  dateKey: string;
  apps: UpsertAppUsageItemInput[];
}) {
  const { device, dateKey, apps } = input;
  if (device.config?.notifyOnBlock === false) {
    return;
  }

  const protectedName = device.childName || device.deviceName;
  const responsableName = device.user?.fullName || 'Responsable';

  for (const app of apps) {
    const limit = typeof app.dailyLimitMinutes === 'number' ? app.dailyLimitMinutes : 0;
    if (limit <= 0) continue;
    if (app.usedMinutes < limit) continue;

    const dedupeKey = `dev:${device.id}:${dateKey}:${(app.packageName || app.appName).toLowerCase()}`;
    if (sentTimeLimitAlerts.has(dedupeKey)) continue;
    sentTimeLimitAlerts.add(dedupeKey);

    try {
      await notificationService.sendProtectedTimeLimitReachedAlert(
        device.userId,
        protectedName,
        app.appName,
      );
    } catch (pushError: any) {
      console.error(
        'Error enviando notificación push de límite alcanzado (protegido):',
        pushError?.message || pushError,
      );
    }

    if (device.user?.email) {
      const emailData = getProtectedTimeLimitReachedEmail({
        displayName: responsableName,
        protectedName,
        appName: app.appName,
        link: ACTIVITY_LINK,
      });
      await emailService
        .sendEmail(device.user.email, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  }
}

/**
 * Envía notificaciones (push + email) al Responsable para eventos críticos de seguridad
 * (desinstalación, VPN desactivada, permiso revocado, cierre forzado o manipulación DNS).
 */
export async function sendSecurityEventNotifications(input: {
  userId: string;
  protectedName: string;
  responsableName: string;
  responsableEmail?: string | null;
  eventType: SecurityEventType;
  wasVpnActive: boolean;
  description?: string;
  metadata?: Record<string, unknown>;
}) {
  const {
    userId,
    protectedName,
    responsableName,
    responsableEmail,
    eventType,
    wasVpnActive,
    description,
    metadata,
  } = input;

  if (eventType === 'UNINSTALL_ATTEMPT') {
    notificationService.sendUninstallAttemptAlert(userId, protectedName).catch(() => {});
    if (responsableEmail) {
      const emailData = getUninstallAttemptAlertEmail({
        displayName: responsableName,
        protectedName,
        link: ACTIVITY_LINK,
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  } else if (eventType === 'VPN_DISABLED' && wasVpnActive) {
    notificationService.sendPermissionDisabledAlert(userId, protectedName, 'VPN').catch(() => {});
    if (responsableEmail) {
      const emailData = getPermissionDisabledAlertEmail({
        displayName: responsableName,
        protectedName,
        permissionName: 'VPN',
        link: DEVICES_LINK,
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  } else if (eventType === 'PERMISSION_REVOKED') {
    const permissionName = resolvePermissionNameFromSecurityEvent(description, metadata);
    notificationService
      .sendPermissionDisabledAlert(userId, protectedName, permissionName)
      .catch(() => {});
    if (responsableEmail) {
      const emailData = getPermissionDisabledAlertEmail({
        displayName: responsableName,
        protectedName,
        permissionName: permissionName || 'Permiso requerido',
        link: DEVICES_LINK,
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  } else if (eventType === 'APP_FORCE_STOP' || eventType === 'DNS_TAMPERING') {
    notificationService.sendSecurityBypassAttemptAlert(userId, protectedName).catch(() => {});
    if (responsableEmail) {
      const emailData = getSecurityBypassAlertEmail({
        displayName: responsableName,
        protectedName,
        link: ACTIVITY_LINK,
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  }
}

/**
 * Detecta si algún permiso se desactivó comparando con el estado anterior
 * y envía notificación al Responsable.
 */
export async function checkAndNotifyPermissionChanges(
  device: NotifiableDeviceContext,
  payload: HeartbeatPayload,
  previousStatus: { permissionsDetail?: unknown } | null,
) {
  if (!payload.permissions || !previousStatus?.permissionsDetail) {
    return;
  }

  const prevDetail = previousStatus.permissionsDetail as Record<string, boolean> | null;
  if (!prevDetail) {
    return;
  }

  const newDetail = {
    vpn: Boolean(payload.permissions.vpn ?? payload.vpnActive),
    accessibility: Boolean(payload.permissions.accessibility),
    notifications: Boolean(payload.permissions.notifications),
    batteryOptimization: Boolean(payload.permissions.batteryOptimization),
    location: Boolean(payload.permissions.location),
    usageStats: Boolean(payload.permissions.usageStats),
  };

  const permissionNames: Record<string, string> = {
    vpn: 'VPN',
    accessibility: 'Accesibilidad',
    notifications: 'Notificaciones',
    batteryOptimization: 'Optimización de batería',
    location: 'Ubicación',
    usageStats: 'Estadísticas de uso',
  };

  const revokedPermissions: string[] = [];
  for (const [key, value] of Object.entries(newDetail)) {
    if (prevDetail[key] === true && value === false) {
      revokedPermissions.push(permissionNames[key] || key);
    }
  }

  if (revokedPermissions.length === 0) {
    return;
  }

  const protectedName = device.childName || device.deviceName;
  const responsableName = device.user?.fullName || 'Responsable';
  const revokedLabel = revokedPermissions.join(', ');

  try {
    await notificationService.sendPermissionDisabledAlert(
      device.userId,
      protectedName,
      revokedLabel,
    );
  } catch (pushError: any) {
    console.error(
      'Error enviando notificación push de permiso desactivado:',
      pushError?.message || pushError,
    );
  }

  if (device.user?.email) {
    const emailData = getPermissionDisabledAlertEmail({
      displayName: responsableName,
      protectedName,
      permissionName: revokedLabel,
      link: DEVICES_LINK,
    });
    await emailService.sendEmail(
      device.user.email,
      emailData.subject,
      emailData.text,
      emailData.html,
    );
  }
}
