// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile — Servicio de Notificaciones Push (FCM)
// Archivo: src/services/pushNotifications.service.ts
// Descripción: Centraliza el registro y renovación del token FCM con el backend,
//              el manejo de mensajes en primer plano (onMessage) y el handler
//              en segundo plano (setBackgroundMessageHandler).
// ==============================================================================

import { apiService } from './api.service';
import { protectionService } from './protection.service';

export type PushTargetTab = 'actividad' | 'dispositivos' | 'sitios';

export function mapPushScreenToDashboardTab(screen?: string | null): PushTargetTab {
  switch (String(screen || '').trim().toLowerCase()) {
    case 'devices':
    case 'settings':
    case 'dispositivos':
      return 'dispositivos';
    case 'sites_and_apps':
    case 'limits':
    case 'sitios':
      return 'sitios';
    case 'activity':
    case 'actividad':
    default:
      return 'actividad';
  }
}

async function getMessagingInstance(): Promise<any | null> {
  try {
    // @ts-ignore
    const messagingModule: any = await import('@react-native-firebase/messaging');
    const messaging = messagingModule?.default || messagingModule;
    return typeof messaging === 'function' ? messaging() : null;
  } catch {
    return null;
  }
}

/**
 * Obtiene el token FCM actual del dispositivo y lo registra en el backend
 * únicamente para el Responsable autenticado (requiere JWT válido).
 */
export async function syncFcmTokenWithBackend(): Promise<string | null> {
  try {
    const messagingInstance = await getMessagingInstance();
    if (!messagingInstance) {
      return null;
    }

    if (typeof messagingInstance.registerDeviceForRemoteMessages === 'function') {
      await messagingInstance.registerDeviceForRemoteMessages().catch(() => {});
    }

    const fcmToken: string | null = await messagingInstance.getToken();
    if (fcmToken) {
      await apiService.registerFcmToken(fcmToken);
      return fcmToken;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Registra el handler obligatorio para mensajes FCM recibidos con la app
 * en segundo plano o terminada (debe invocarse en index.js antes de AppRegistry).
 */
export function registerBackgroundPushHandler(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const messagingModule = require('@react-native-firebase/messaging');
    const messaging = messagingModule?.default || messagingModule;
    if (typeof messaging === 'function') {
      messaging().setBackgroundMessageHandler(async (_remoteMessage: any) => {
        // Las notificaciones con payload `notification` son mostradas por el sistema Android
        // en el canal configurado (`ba_protege_alerts_channel`).
      });
    }
  } catch {
    // Entorno sin módulo nativo de Firebase Messaging (tests / web)
  }
}

/**
 * Suscribe listeners de primer plano (`onMessage`), apertura al tocar la notificación
 * (`onNotificationOpenedApp` / `getInitialNotification`) y rotación de token (`onTokenRefresh`).
 * Solo se activa para la sesión autenticada del Responsable (nunca en dispositivos protegidos).
 */
export function subscribeToPushNotifications(
  isResponsibleAuthenticated: boolean,
  onNotificationTap?: (tab: PushTargetTab) => void,
  onNotificationReceived?: () => void
): () => void {
  if (!isResponsibleAuthenticated) {
    return () => {};
  }

  let active = true;
  const unsubscribers: Array<() => void> = [];

  getMessagingInstance()
    .then((messagingInstance) => {
      if (!active || !messagingInstance) {
        return;
      }

      if (typeof messagingInstance.onMessage === 'function') {
        const unsubMessage = messagingInstance.onMessage(async (remoteMessage: any) => {
          const title =
            remoteMessage?.notification?.title ||
            remoteMessage?.data?.title ||
            'BA Protege+';
          const body =
            remoteMessage?.notification?.body ||
            remoteMessage?.data?.body ||
            '';
          if (title || body) {
            await protectionService.showLocalAlertNotification(String(title), String(body));
          }
          onNotificationReceived?.();
        });
        if (typeof unsubMessage === 'function') {
          unsubscribers.push(unsubMessage);
        }
      }

      if (onNotificationTap && typeof messagingInstance.onNotificationOpenedApp === 'function') {
        const unsubOpened = messagingInstance.onNotificationOpenedApp((remoteMessage: any) => {
          const targetTab = mapPushScreenToDashboardTab(remoteMessage?.data?.screen);
          onNotificationTap(targetTab);
        });
        if (typeof unsubOpened === 'function') {
          unsubscribers.push(unsubOpened);
        }
      }

      if (onNotificationTap && typeof messagingInstance.getInitialNotification === 'function') {
        messagingInstance
          .getInitialNotification()
          .then((remoteMessage: any) => {
            if (!active || !remoteMessage) return;
            const targetTab = mapPushScreenToDashboardTab(remoteMessage?.data?.screen);
            onNotificationTap(targetTab);
          })
          .catch(() => {});
      }

      if (typeof messagingInstance.onTokenRefresh === 'function') {
        const unsubRefresh = messagingInstance.onTokenRefresh(async (newToken: string) => {
          if (newToken) {
            await apiService.registerFcmToken(newToken);
          }
        });
        if (typeof unsubRefresh === 'function') {
          unsubscribers.push(unsubRefresh);
        }
      }
    })
    .catch(() => {});

  return () => {
    active = false;
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignorar errores al desuscribir
      }
    }
  };
}
