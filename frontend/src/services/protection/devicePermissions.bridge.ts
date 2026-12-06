// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Device & Permissions Native Bridge)
// Archivo: src/services/protection/devicePermissions.bridge.ts
// Descripción: Submódulo encargado de la interacción con el hardware Android,
//              escáner QR nativo y los 6 permisos del sistema (VPN, Accesibilidad,
//              Notificaciones, Batería, Ubicación GPS y Estadísticas de uso).
// ==============================================================================

import {
  DEFAULT_VPN_ALWAYS_ON_STATUS,
  getProtectionModule,
  hasNativeMethod,
  invokeNativeBoolean,
  isAndroidPlatform,
} from './nativeBridge';
import type {
  NativeDeviceInfo,
  NativeLocationInfo,
  NativeQrScanResult,
  VpnAlwaysOnStatus,
} from './types';

export const devicePermissionsBridge = {
  /**
   * Obtiene información real del hardware, sistema operativo, versión de app y batería.
   */
  async getDeviceInfo(): Promise<NativeDeviceInfo | null> {
    if (!hasNativeMethod('getDeviceInfo')) {
      return null;
    }
    try {
      const info = await getProtectionModule().getDeviceInfo();
      return info || null;
    } catch {
      return null;
    }
  },

  /**
   * Abre el lector nativo de código QR (CameraX + ML Kit) en Android
   * y retorna el código de vinculación de 6 dígitos detectado o estado de cancelación.
   */
  async openQrScanner(): Promise<NativeQrScanResult> {
    if (!hasNativeMethod('openQrScanner')) {
      throw new Error('El lector de código QR nativo solo está disponible en dispositivos Android.');
    }
    const result = await getProtectionModule().openQrScanner();
    return result || { cancelled: true };
  },

  // --------------------------------------------------------------------------
  // Permiso VPN y VPN siempre activa
  // --------------------------------------------------------------------------

  async prepareVpn(): Promise<boolean> {
    if (!isAndroidPlatform()) {
      console.warn('ProtectionModule no disponible en esta plataforma.');
      return true;
    }
    if (!hasNativeMethod('prepareVpn')) {
      return false;
    }
    const prepared = await getProtectionModule().prepareVpn();
    if (!prepared) {
      return false;
    }
    return this.isVpnPrepared();
  },

  async isVpnPrepared(): Promise<boolean> {
    return invokeNativeBoolean('isVpnPrepared');
  },

  async openVpnSettings(): Promise<boolean> {
    return invokeNativeBoolean('openVpnSettings');
  },

  async getVpnAlwaysOnStatus(): Promise<VpnAlwaysOnStatus> {
    if (!hasNativeMethod('getVpnAlwaysOnStatus')) {
      return { ...DEFAULT_VPN_ALWAYS_ON_STATUS };
    }
    try {
      const res = await getProtectionModule().getVpnAlwaysOnStatus();
      return {
        isActive: Boolean(res?.isActive),
        isPrepared: Boolean(res?.isPrepared),
        alwaysOnSupported: Boolean(res?.alwaysOnSupported),
        isAlwaysOn: Boolean(res?.isAlwaysOn),
        isLockdownEnabled: Boolean(res?.isLockdownEnabled),
      };
    } catch {
      return { ...DEFAULT_VPN_ALWAYS_ON_STATUS };
    }
  },

  // --------------------------------------------------------------------------
  // Accesibilidad y Protección Antidesinstalación
  // --------------------------------------------------------------------------

  async openAccessibilitySettings(): Promise<boolean> {
    const opened = await invokeNativeBoolean('openAccessibilitySettings');
    if (!isAndroidPlatform() || !opened) {
      return opened;
    }
    return this.isAccessibilityEnabled();
  },

  async isAccessibilityEnabled(): Promise<boolean> {
    return invokeNativeBoolean('isAccessibilityEnabled');
  },

  async isAntiUninstallEnabled(): Promise<boolean> {
    return invokeNativeBoolean('isAntiUninstallEnabled', {
      nonAndroidDefault: true,
      unavailableDefault: true,
      errorDefault: true,
    });
  },

  async setAntiUninstallEnabled(enabled: boolean): Promise<boolean> {
    return invokeNativeBoolean('setAntiUninstallEnabled', {
      nonAndroidDefault: true,
      unavailableDefault: false,
      errorDefault: false,
      args: [enabled],
    });
  },

  // --------------------------------------------------------------------------
  // Notificaciones del Sistema y Alertas Locales
  // --------------------------------------------------------------------------

  async isNotificationsEnabled(): Promise<boolean> {
    return invokeNativeBoolean('isNotificationsEnabled');
  },

  async showLocalAlertNotification(title: string, body: string): Promise<boolean> {
    return invokeNativeBoolean('showLocalAlertNotification', {
      nonAndroidDefault: false,
      unavailableDefault: false,
      errorDefault: false,
      args: [title, body],
    });
  },

  async openNotificationSettings(): Promise<boolean> {
    const opened = await invokeNativeBoolean('openNotificationSettings');
    if (!isAndroidPlatform() || !opened) {
      return opened;
    }
    return this.isNotificationsEnabled();
  },

  // --------------------------------------------------------------------------
  // Optimización de Batería
  // --------------------------------------------------------------------------

  async isBatteryOptimizationIgnored(): Promise<boolean> {
    return invokeNativeBoolean('isBatteryOptimizationIgnored');
  },

  async requestIgnoreBatteryOptimization(): Promise<boolean> {
    const granted = await invokeNativeBoolean('requestIgnoreBatteryOptimization');
    if (!isAndroidPlatform() || !granted) {
      return granted;
    }
    return this.isBatteryOptimizationIgnored();
  },

  async openBatterySettings(): Promise<boolean> {
    const opened = await invokeNativeBoolean('openBatterySettings');
    if (!isAndroidPlatform() || !opened) {
      return opened;
    }
    return this.isBatteryOptimizationIgnored();
  },

  // --------------------------------------------------------------------------
  // Ubicación, GPS y Ajustes Generales de la App
  // --------------------------------------------------------------------------

  async isLocationPermissionGranted(): Promise<boolean> {
    return invokeNativeBoolean('isLocationPermissionGranted');
  },

  async isLocationEnabled(): Promise<boolean> {
    return invokeNativeBoolean('isLocationEnabled');
  },

  async openLocationSettings(): Promise<boolean> {
    const opened = await invokeNativeBoolean('openLocationSettings');
    if (!isAndroidPlatform() || !opened) {
      return opened;
    }
    return this.isLocationPermissionGranted();
  },

  async openAppSettings(): Promise<boolean> {
    return invokeNativeBoolean('openAppSettings');
  },

  async getLastKnownLocation(): Promise<NativeLocationInfo | null> {
    if (!hasNativeMethod('getLastKnownLocation')) {
      return null;
    }
    try {
      return await getProtectionModule().getLastKnownLocation();
    } catch {
      return null;
    }
  },

  // --------------------------------------------------------------------------
  // Estadísticas de Uso (PACKAGE_USAGE_STATS)
  // --------------------------------------------------------------------------

  async isUsageStatsPermissionGranted(): Promise<boolean> {
    return invokeNativeBoolean('isUsageStatsPermissionGranted');
  },

  async openUsageStatsSettings(): Promise<boolean> {
    const opened = await invokeNativeBoolean('openUsageStatsSettings');
    if (!isAndroidPlatform() || !opened) {
      return opened;
    }
    return this.isUsageStatsPermissionGranted();
  },
};
