// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API
// Archivo: src/services/notification.service.ts
// Descripción: Envío de notificaciones push exclusivamente a los responsables
//              mediante Firebase Cloud Messaging (FCM).
// ==============================================================================

import { messaging } from '../config/firebase.js';
import { env } from '../config/environment.js';
import { mockDb } from '../config/mock-database.js';
import { prisma } from '../config/database.js';
import { AppError } from '../middlewares/error.middleware.js';
import { getResponsableTemplate } from '../templates/push/index.js';

export interface SendNotificationInput {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export class NotificationService {
  /**
   * Envía una notificación push a un token FCM específico.
   */
  public async sendToToken(input: SendNotificationInput) {
    if (!messaging) {
      const errorMsg = 'Firebase Messaging no inicializado (faltan credenciales de Firebase Admin)';
      console.error('Error enviando notificación FCM:', errorMsg);
      return { success: false, error: errorMsg };
    }

    try {
      const message = {
        token: input.token,
        notification: {
          title: input.title,
          body: input.body,
        },
        android: {
          priority: 'high' as const,
          notification: {
            channelId: 'ba_protege_alerts_channel',
            sound: 'default',
          },
        },
        data: input.data || {},
      };

      const response = await messaging.send(message);
      return { success: true, messageId: response };
    } catch (error: any) {
      console.error('Error enviando notificación FCM:', error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Envía una notificación a todos los tokens FCM registrados de un usuario responsable.
   */
  public async sendToUser(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, string>,
  ) {
    let tokens: string[] = [];

    if (env.USE_MOCK_DATA) {
      const user = mockDb.users.find((u) => u.id === userId);
      if (user && (user as any).fcmToken) {
        tokens = [(user as any).fcmToken];
      }
    } else {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { fcmToken: true } as any,
      });
      if (user && (user as any).fcmToken) {
        tokens = [(user as any).fcmToken];
      }
    }

    if (tokens.length === 0) {
      return { success: false, error: 'No hay tokens FCM registrados para este usuario' };
    }

    const results = await Promise.all(
      tokens.map((token) => this.sendToToken({ token, title, body, data })),
    );

    return { success: true, results };
  }

  /**
   * Registra o actualiza el token FCM de un usuario responsable.
   */
  public async registerToken(userId: string, fcmToken: string) {
    if (env.USE_MOCK_DATA) {
      const user = mockDb.users.find((u) => u.id === userId);
      if (!user) {
        throw new AppError('Usuario no encontrado', 404);
      }
      (user as any).fcmToken = fcmToken;
      return { success: true };
    }

    await prisma.user.update({
      where: { id: userId },
      data: { fcmToken } as any,
    });

    return { success: true };
  }

  // ========================================================================
  // Métodos basados en plantillas de notificaciones push (solo Responsable)
  // ========================================================================

  /**
   * 1. Sitio no autorizado por LOTBA bloqueado en un dispositivo protegido.
   */
  public async sendLotbaBlockedSiteAlert(userId: string, protectedName: string) {
    const template = getResponsableTemplate('lotba_blocked_site', { protectedName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 2. Sitio de la lista personalizada bloqueado en un dispositivo protegido.
   */
  public async sendCustomBlockedSiteAlert(userId: string, protectedName: string) {
    const template = getResponsableTemplate('custom_blocked_site', { protectedName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 3. Intento de abrir una app bloqueada en un dispositivo protegido.
   */
  public async sendBlockedAppAttemptAlert(
    userId: string,
    protectedName: string,
    appName: string,
  ) {
    const template = getResponsableTemplate('blocked_app_attempt', { protectedName, appName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 4. Límite de tiempo diario alcanzado en una app de un dispositivo protegido.
   */
  public async sendProtectedTimeLimitReachedAlert(
    userId: string,
    protectedName: string,
    appName: string,
  ) {
    const template = getResponsableTemplate('protected_time_limit_reached', {
      protectedName,
      appName,
    });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 5. Permiso desactivado en un dispositivo protegido.
   */
  public async sendPermissionDisabledAlert(
    userId: string,
    protectedName: string,
    permissionName?: string,
  ) {
    const cleanPerm = this.formatPermissionDisplayName(permissionName);
    const permissionLabel = cleanPerm ? `el permiso de ${cleanPerm}` : 'un permiso';
    const template = getResponsableTemplate('permission_disabled', {
      protectedName,
      permissionLabel,
    });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  private formatPermissionDisplayName(permissionName?: string): string | undefined {
    const raw = permissionName?.trim();
    if (!raw) return undefined;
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
    const key = raw.toLowerCase().replace(/\s+/g, '');
    return map[key] || raw;
  }

  /**
   * 6. Intento de desinstalar la app en un dispositivo protegido.
   */
  public async sendUninstallAttemptAlert(userId: string, protectedName: string) {
    const template = getResponsableTemplate('uninstall_attempt', { protectedName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 7. Solicitud de código OTP para desactivar la antidesinstalación.
   */
  public async sendAntiUninstallOtpRequestedAlert(userId: string, protectedName: string) {
    const template = getResponsableTemplate('anti_uninstall_otp_requested', { protectedName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 8. Evento de evasión o alteración de la protección (APP_FORCE_STOP / DNS_TAMPERING).
   */
  public async sendSecurityBypassAttemptAlert(userId: string, protectedName: string) {
    const template = getResponsableTemplate('security_bypass_attempt', { protectedName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 9. Vinculación completada de un dispositivo protegido.
   */
  public async sendDeviceLinkedAlert(userId: string, protectedName: string) {
    const template = getResponsableTemplate('device_linked', { protectedName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 10. Adulto protegido agregó voluntariamente un sitio o app a su lista de bloqueos.
   */
  public async sendAdultAddedBlockAlert(
    userId: string,
    protectedName: string,
    itemName: string,
  ) {
    const template = getResponsableTemplate('adult_added_block', { protectedName, itemName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 11. Autoprotección del responsable: intento de acceso a sitio bloqueado.
   */
  public async sendSelfProtectionBlockedSiteAlert(userId: string) {
    const template = getResponsableTemplate('self_protection_blocked_site', {});
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 12. Autoprotección del responsable: intento de abrir una app bloqueada.
   */
  public async sendSelfProtectionBlockedAppAlert(userId: string, appName: string) {
    const template = getResponsableTemplate('self_protection_blocked_app', { appName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }

  /**
   * 13. Autoprotección del responsable: límite de tiempo casi superado.
   */
  public async sendSelfProtectionTimeLimitAlert(userId: string, appName: string) {
    const template = getResponsableTemplate('self_protection_time_limit', { appName });
    return this.sendToUser(userId, template.title, template.body, template.data);
  }
}

export const notificationService = new NotificationService();
