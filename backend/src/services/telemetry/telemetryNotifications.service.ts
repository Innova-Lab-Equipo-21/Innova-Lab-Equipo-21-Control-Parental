// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Notificaciones Push y Email de Telemetría
// Archivo: src/services/telemetry/telemetryNotifications.service.ts
// Descripción: Despacho de alertas push (FCM) y correos para bloqueos, seguridad y permisos revocados.
// ==============================================================================

import { SecurityEventType } from '@prisma/client';
import {
  getAdultProtectedAppLimitEmail,
  getAdultProtectedSiteReminderEmail,
  getBlockedAppAlertEmail,
  getBlockedSiteAlertEmail,
  getCustomBlockedSiteAlertEmail,
  getPermissionDisabledAlertEmail,
  getSelfProtectionAppLimitEmail,
  getSelfProtectionSiteReminderEmail,
  getUninstallAttemptAlertEmail,
} from '../../templates/emails/index.js';
import { HeartbeatPayload } from '../../types/index.js';
import { emailService } from '../email.service.js';
import { notificationService } from '../notification.service.js';
import { NotifiableDeviceContext } from './types.js';

/**
 * Envía notificaciones (push + email) para eventos de bloqueo de sitios y apps.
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
  const activityLink = 'baprotege://activity';
  const sitesAndAppsLink = 'baprotege://sites-and-apps';
  const limitsLink = 'baprotege://limits';

  const isAdultDevice = device.personType === 'ADULTO';
  const isSelfProtection =
    isAdultDevice && (sourceListType === 'CUSTOM' || sourceListType === 'CUSTOM_APP');
  const isAdultProtected =
    isAdultDevice &&
    (sourceListType === 'ADULTO_PROTEGIDO' || sourceListType === 'ADULTO_PROTEGIDO_APP');

  try {
    if (itemType === 'APP') {
      if (isSelfProtection) {
        await notificationService.sendSelfProtectionTimeLimitAlert(userId, attemptedDomain);
      } else if (isAdultProtected) {
        await notificationService.sendSelfCareTimeLimitAlert(userId, attemptedDomain);
      } else {
        await notificationService.sendBlockedAppAttemptAlert(
          userId,
          protectedName,
          attemptedDomain,
        );
      }
    } else if (sourceListType === 'LOTBA' || sourceListType === 'OFFICIAL_LOTBA') {
      await notificationService.sendLotbaBlockedSiteAlert(userId, protectedName);
    } else if (isSelfProtection) {
      await notificationService.sendSelfProtectionBlockedSiteAlert(userId);
    } else if (isAdultProtected) {
      await notificationService.sendSelfCareBlockedSiteAlert(userId, attemptedDomain);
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
      if (isSelfProtection) {
        const emailData = getSelfProtectionAppLimitEmail({
          displayName: responsableName,
          appName: attemptedDomain,
          link: limitsLink,
        });
        await emailService.sendEmail(
          device.user.email,
          emailData.subject,
          emailData.text,
          emailData.html,
        );
      } else if (isAdultProtected) {
        const emailData = getAdultProtectedAppLimitEmail({
          displayName: responsableName,
          appName: attemptedDomain,
          link: activityLink,
        });
        await emailService.sendEmail(
          device.user.email,
          emailData.subject,
          emailData.text,
          emailData.html,
        );
      } else {
        const emailData = getBlockedAppAlertEmail({
          displayName: responsableName,
          protectedName,
          appName: attemptedDomain,
          link: activityLink,
        });
        await emailService.sendEmail(
          device.user.email,
          emailData.subject,
          emailData.text,
          emailData.html,
        );
      }
    } else if (sourceListType === 'LOTBA' || sourceListType === 'OFFICIAL_LOTBA') {
      const emailData = getBlockedSiteAlertEmail({
        displayName: responsableName,
        protectedName,
        link: activityLink,
      });
      await emailService.sendEmail(
        device.user.email,
        emailData.subject,
        emailData.text,
        emailData.html,
      );
    } else if (isSelfProtection) {
      const emailData = getSelfProtectionSiteReminderEmail({
        displayName: responsableName,
        siteName: attemptedDomain,
        link: sitesAndAppsLink,
      });
      await emailService.sendEmail(
        device.user.email,
        emailData.subject,
        emailData.text,
        emailData.html,
      );
    } else if (isAdultProtected) {
      const emailData = getAdultProtectedSiteReminderEmail({
        displayName: responsableName,
        siteName: attemptedDomain,
        link: sitesAndAppsLink,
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
        link: activityLink,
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
 * Envía notificaciones (push + email) para eventos críticos de seguridad (desinstalación / VPN).
 */
export async function sendSecurityEventNotifications(input: {
  userId: string;
  protectedName: string;
  responsableName: string;
  responsableEmail?: string | null;
  eventType: SecurityEventType;
  wasVpnActive: boolean;
}) {
  const { userId, protectedName, responsableName, responsableEmail, eventType, wasVpnActive } =
    input;
  const activityLink = 'baprotege://activity';

  if (eventType === 'UNINSTALL_ATTEMPT') {
    notificationService.sendUninstallAttemptAlert(userId, protectedName).catch(() => {});
    if (responsableEmail) {
      const emailData = getUninstallAttemptAlertEmail({
        displayName: responsableName,
        protectedName,
        link: activityLink,
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  } else if (eventType === 'VPN_DISABLED' && wasVpnActive) {
    notificationService.sendPermissionDisabledAlert(userId, protectedName).catch(() => {});
    if (responsableEmail) {
      const emailData = getPermissionDisabledAlertEmail({
        displayName: responsableName,
        protectedName,
        permissionName: 'VPN',
        link: 'https://baprotegemas.netlify.app/settings',
      });
      await emailService
        .sendEmail(responsableEmail, emailData.subject, emailData.text, emailData.html)
        .catch(() => {});
    }
  }
}

/**
 * Detecta si algún permiso se desactivó comparando con el estado anterior
 * y envía notificación al responsable.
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
  const settingsLink = 'https://baprotegemas.netlify.app/settings';

  try {
    await notificationService.sendPermissionDisabledAlert(device.userId, protectedName);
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
      permissionName: revokedPermissions.join(', '),
      link: settingsLink,
    });
    await emailService.sendEmail(
      device.user.email,
      emailData.subject,
      emailData.text,
      emailData.html,
    );
  }
}
