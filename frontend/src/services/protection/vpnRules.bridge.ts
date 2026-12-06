// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (VPN & Native Rules Bridge)
// Archivo: src/services/protection/vpnRules.bridge.ts
// Descripción: Submódulo que controla el ciclo de vida del motor VPN nativo,
//              la persistencia de reglas (LOTBA, dominios y apps), consumo diario
//              y lectura de colas nativas de eventos de bloqueo y seguridad.
// ==============================================================================

import type { NativeBlocklistInfo } from '../../types';
import { resolveWebDomainsForApp } from './appDomainMapping';
import {
  getProtectionModule,
  hasNativeMethod,
  invokeNativeBoolean,
  isAndroidPlatform,
  isRealDeviceUuid,
} from './nativeBridge';
import type {
  BlockedAppSyncInput,
  NativeAppUsageInfo,
  NativeBlockEvent,
  NativeSecurityEvent,
  UserProtectionMode,
} from './types';

export const vpnRulesBridge = {
  /**
   * Inicia el servicio VPN local de bloqueo de dominios.
   */
  async startProtection(): Promise<boolean> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      console.warn('Modo simulado: Protección iniciada en plataforma no Android.');
      return true;
    }
    return mod.startProtection();
  },

  /**
   * Detiene el servicio VPN local.
   */
  async stopProtection(): Promise<boolean> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      console.warn('Modo simulado: Protección detenida en plataforma no Android.');
      return true;
    }
    return mod.stopProtection();
  },

  /**
   * Consulta el estado de ejecución real del motor VPN nativo.
   */
  async isProtectionActive(): Promise<boolean> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      return false;
    }
    return mod.isProtectionActive();
  },

  /**
   * Actualiza los dominios bloqueados en la memoria y caché persistente de Android.
   */
  async updateBlocklist(version: number, domains: string[]): Promise<NativeBlocklistInfo> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      return { version, totalDomains: domains.length };
    }
    return mod.updateBlocklist(version, domains);
  },

  /**
   * Actualiza las aplicaciones bloqueadas en la memoria y caché persistente de Android.
   */
  async updateBlockedApps(
    apps: Array<{ appName: string; packageName?: string }>
  ): Promise<boolean> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      return true;
    }
    if (typeof mod.updateBlockedApps !== 'function') {
      return false;
    }
    return Boolean(await mod.updateBlockedApps(apps));
  },

  /**
   * Sincroniza dominios y aplicaciones bloqueadas con los servicios nativos de Android,
   * diferenciando claramente dominios personalizados de la lista oficial de LOTBA.
   */
  async syncProtectionRules(
    domains: string[],
    apps: BlockedAppSyncInput[],
    lotbaDomains: string[] = []
  ): Promise<boolean> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      return true;
    }
    if (typeof mod.syncProtectionRules !== 'function') {
      await this.updateBlocklist(1, domains);
      await this.updateBlockedApps(apps);
      return true;
    }
    return Boolean(await mod.syncProtectionRules(domains, apps, lotbaDomains));
  },

  /**
   * Obtiene la versión actual y cantidad de dominios en la lista local.
   */
  async getBlocklistInfo(): Promise<NativeBlocklistInfo> {
    const mod = getProtectionModule();
    if (!isAndroidPlatform() || !mod) {
      return { version: 0, totalDomains: 0 };
    }
    return mod.getBlocklistInfo();
  },

  /**
   * Establece el modo de usuario activo en Android ("PARENT", "ADULT" o "CHILD")
   * para personalizar la pantalla de bloqueo y las sugerencias fuera de pantalla.
   */
  async setUserMode(userMode: UserProtectionMode): Promise<boolean> {
    return invokeNativeBoolean('setUserMode', {
      nonAndroidDefault: true,
      unavailableDefault: true,
      errorDefault: false,
      args: [userMode],
    });
  },

  /**
   * Persiste el UUID del dispositivo vinculado en Android nativo para que
   * ProtectionVpnService.onRevoke() pueda notificar alertas VPN_DISABLED al backend
   * inmediatamente incluso si la app está en segundo plano.
   */
  async setDeviceUuid(deviceUuid: string): Promise<boolean> {
    if (!isRealDeviceUuid(deviceUuid)) {
      return false;
    }
    return invokeNativeBoolean('setDeviceUuid', {
      nonAndroidDefault: false,
      unavailableDefault: false,
      errorDefault: false,
      args: [deviceUuid],
    });
  },

  /**
   * Obtiene eventos de bloqueo capturados nativamente por el servicio de accesibilidad.
   */
  async getRecentBlockEvents(): Promise<NativeBlockEvent[]> {
    if (!hasNativeMethod('getRecentBlockEvents')) {
      return [];
    }
    return getProtectionModule().getRecentBlockEvents();
  },

  /**
   * Obtiene eventos recientes de seguridad (ej. intentos de desinstalación o VPN desactivada)
   * capturados nativamente por los servicios de Android.
   */
  async getRecentSecurityEvents(): Promise<NativeSecurityEvent[]> {
    if (!hasNativeMethod('getRecentSecurityEvents')) {
      return [];
    }
    return getProtectionModule().getRecentSecurityEvents();
  },

  /**
   * Consulta en Android el consumo real del día (en minutos) para las apps de la lista de bloqueos.
   */
  async getBlockedAppsUsageToday(
    apps: Array<{
      appName: string;
      packageName?: string;
      dailyLimitMinutes?: number;
    }>
  ): Promise<NativeAppUsageInfo[]> {
    if (!hasNativeMethod('getBlockedAppsUsageToday')) {
      return [];
    }
    try {
      const payload = apps.map((a) => ({
        appName: a.appName,
        packageName: a.packageName || '',
        dailyLimitMinutes:
          typeof a.dailyLimitMinutes === 'number' ? a.dailyLimitMinutes : null,
        webDomains: resolveWebDomainsForApp(a.appName, a.packageName),
      }));
      const res = await getProtectionModule().getBlockedAppsUsageToday(payload);
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  },
};
