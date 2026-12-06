// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Protection Service Facade)
// Archivo: src/services/protection.service.ts
// Descripción: Fachada unificada para interactuar con el módulo nativo Android
//              (ProtectionModule) y la sincronización de reglas/telemetría,
//              delegando a submódulos especializados por dominio:
//              - protection/types: Tipos e interfaces compartidas
//              - protection/nativeBridge: Acceso seguro a NativeModules.ProtectionModule
//              - protection/devicePermissions.bridge: Hardware, QR y los 6 permisos Android
//              - protection/vpnRules.bridge: Ciclo de vida VPN, blocklists y colas nativas
//              - protection/appDomainMapping: Bloqueo recíproco App <-> Dominios web
//              - protection/telemetrySync.service: Heartbeats y drenaje de telemetría
// ==============================================================================

import type { NativeBlocklistInfo } from '../types';
import {
  APP_TO_WEB_DOMAINS,
  KNOWN_APPS_METADATA,
  collectCustomDomainsWithTotalBlockApps,
  devicePermissionsBridge,
  getProtectionModule,
  isAndroidPlatform,
  isRealDeviceUuid,
  mergeBlockedAppsWithDerived,
  protectionTelemetrySync,
  resolveAppsForWebDomains,
  resolveWebDomainsForApp,
  vpnRulesBridge,
} from './protection';
import type {
  BlockedAppRule,
  BlockedAppSyncInput,
  KnownAppMetadata,
  NativeAppUsageInfo,
  NativeBlockEvent,
  NativeDeviceInfo,
  NativeLocationInfo,
  NativeQrScanResult,
  NativeSecurityEvent,
  UserProtectionMode,
  VpnAlwaysOnStatus,
} from './protection';

export {
  APP_TO_WEB_DOMAINS,
  KNOWN_APPS_METADATA,
  devicePermissionsBridge,
  vpnRulesBridge,
  protectionTelemetrySync,
};

export type {
  BlockedAppRule,
  BlockedAppSyncInput,
  KnownAppMetadata,
  NativeAppUsageInfo,
  NativeBlockEvent,
  NativeDeviceInfo,
  NativeLocationInfo,
  NativeQrScanResult,
  NativeSecurityEvent,
  UserProtectionMode,
  VpnAlwaysOnStatus,
};

export class ProtectionService {
  /**
   * Mapa de aplicaciones populares a sus dominios web oficiales equivalentes.
   */
  public static readonly APP_TO_WEB_DOMAINS: Record<string, string[]> = APP_TO_WEB_DOMAINS;

  /**
   * Metadatos de aplicaciones conocidas para mapeo y derivación recíproca desde dominios web.
   */
  public static readonly KNOWN_APPS_METADATA: Record<string, KnownAppMetadata> =
    KNOWN_APPS_METADATA;

  // --------------------------------------------------------------------------
  // Hardware, QR y Permisos del Sistema Android
  // --------------------------------------------------------------------------

  public getDeviceInfo(): Promise<NativeDeviceInfo | null> {
    return devicePermissionsBridge.getDeviceInfo();
  }

  public openQrScanner(): Promise<NativeQrScanResult> {
    return devicePermissionsBridge.openQrScanner();
  }

  public prepareVpn(): Promise<boolean> {
    return devicePermissionsBridge.prepareVpn();
  }

  public isVpnPrepared(): Promise<boolean> {
    return devicePermissionsBridge.isVpnPrepared();
  }

  public openVpnSettings(): Promise<boolean> {
    return devicePermissionsBridge.openVpnSettings();
  }

  public getVpnAlwaysOnStatus(): Promise<VpnAlwaysOnStatus> {
    return devicePermissionsBridge.getVpnAlwaysOnStatus();
  }

  public openAccessibilitySettings(): Promise<boolean> {
    return devicePermissionsBridge.openAccessibilitySettings();
  }

  public isAccessibilityEnabled(): Promise<boolean> {
    return devicePermissionsBridge.isAccessibilityEnabled();
  }

  public isAntiUninstallEnabled(): Promise<boolean> {
    return devicePermissionsBridge.isAntiUninstallEnabled();
  }

  public setAntiUninstallEnabled(enabled: boolean): Promise<boolean> {
    return devicePermissionsBridge.setAntiUninstallEnabled(enabled);
  }

  public isNotificationsEnabled(): Promise<boolean> {
    return devicePermissionsBridge.isNotificationsEnabled();
  }

  public showLocalAlertNotification(title: string, body: string): Promise<boolean> {
    return devicePermissionsBridge.showLocalAlertNotification(title, body);
  }

  public openNotificationSettings(): Promise<boolean> {
    return devicePermissionsBridge.openNotificationSettings();
  }

  public isBatteryOptimizationIgnored(): Promise<boolean> {
    return devicePermissionsBridge.isBatteryOptimizationIgnored();
  }

  public requestIgnoreBatteryOptimization(): Promise<boolean> {
    return devicePermissionsBridge.requestIgnoreBatteryOptimization();
  }

  public openBatterySettings(): Promise<boolean> {
    return devicePermissionsBridge.openBatterySettings();
  }

  public isLocationPermissionGranted(): Promise<boolean> {
    return devicePermissionsBridge.isLocationPermissionGranted();
  }

  public isLocationEnabled(): Promise<boolean> {
    return devicePermissionsBridge.isLocationEnabled();
  }

  public openLocationSettings(): Promise<boolean> {
    return devicePermissionsBridge.openLocationSettings();
  }

  public openAppSettings(): Promise<boolean> {
    return devicePermissionsBridge.openAppSettings();
  }

  public getLastKnownLocation(): Promise<NativeLocationInfo | null> {
    return devicePermissionsBridge.getLastKnownLocation();
  }

  public isUsageStatsPermissionGranted(): Promise<boolean> {
    return devicePermissionsBridge.isUsageStatsPermissionGranted();
  }

  public openUsageStatsSettings(): Promise<boolean> {
    return devicePermissionsBridge.openUsageStatsSettings();
  }

  // --------------------------------------------------------------------------
  // Ciclo de Vida VPN, Reglas Nativas y Consumo de Apps
  // --------------------------------------------------------------------------

  public startProtection(): Promise<boolean> {
    return vpnRulesBridge.startProtection();
  }

  public stopProtection(): Promise<boolean> {
    return vpnRulesBridge.stopProtection();
  }

  public isProtectionActive(): Promise<boolean> {
    return vpnRulesBridge.isProtectionActive();
  }

  public updateBlocklist(version: number, domains: string[]): Promise<NativeBlocklistInfo> {
    return vpnRulesBridge.updateBlocklist(version, domains);
  }

  public updateBlockedApps(
    apps: Array<{ appName: string; packageName?: string }>
  ): Promise<boolean> {
    return vpnRulesBridge.updateBlockedApps(apps);
  }

  public syncProtectionRules(
    domains: string[],
    apps: BlockedAppSyncInput[],
    lotbaDomains: string[] = []
  ): Promise<boolean> {
    return vpnRulesBridge.syncProtectionRules(domains, apps, lotbaDomains);
  }

  public getBlocklistInfo(): Promise<NativeBlocklistInfo> {
    return vpnRulesBridge.getBlocklistInfo();
  }

  public setUserMode(userMode: UserProtectionMode): Promise<boolean> {
    return vpnRulesBridge.setUserMode(userMode);
  }

  public setDeviceUuid(deviceUuid: string): Promise<boolean> {
    return vpnRulesBridge.setDeviceUuid(deviceUuid);
  }

  public getRecentBlockEvents(): Promise<NativeBlockEvent[]> {
    return vpnRulesBridge.getRecentBlockEvents();
  }

  public getRecentSecurityEvents(): Promise<NativeSecurityEvent[]> {
    return vpnRulesBridge.getRecentSecurityEvents();
  }

  public getBlockedAppsUsageToday(
    apps: Array<{
      appName: string;
      packageName?: string;
      dailyLimitMinutes?: number;
    }>
  ): Promise<NativeAppUsageInfo[]> {
    return vpnRulesBridge.getBlockedAppsUsageToday(apps);
  }

  // --------------------------------------------------------------------------
  // Mapeo Recíproco Aplicaciones <-> Dominios Web
  // --------------------------------------------------------------------------

  public getAppsForWebDomains(domains: string[]): BlockedAppRule[] {
    return resolveAppsForWebDomains(domains);
  }

  public getWebDomainsForApp(appName: string, packageName?: string): string[] {
    return resolveWebDomainsForApp(appName, packageName);
  }

  // --------------------------------------------------------------------------
  // Telemetría, Heartbeat y Sincronización Integral con Android Nativo
  // --------------------------------------------------------------------------

  public flushNativeBlockEventsToTelemetry(
    activeDeviceId: string = 'self',
    lotbaDomains: string[] = []
  ): Promise<number> {
    return protectionTelemetrySync.flushNativeBlockEventsToTelemetry(activeDeviceId, lotbaDomains);
  }

  public flushSelfNativeBlockEventsToTelemetry(lotbaDomains: string[] = []): Promise<number> {
    return protectionTelemetrySync.flushSelfNativeBlockEventsToTelemetry(lotbaDomains);
  }

  public flushNativeSecurityEventsToTelemetry(deviceUuid: string): Promise<number> {
    return protectionTelemetrySync.flushNativeSecurityEventsToTelemetry(deviceUuid);
  }

  public sendRealDeviceHeartbeat(deviceUuid: string): Promise<boolean> {
    return protectionTelemetrySync.sendRealDeviceHeartbeat(deviceUuid);
  }

  /**
   * Sincroniza integralmente las reglas de dominios bloqueados (LOTBA + personalizados)
   * y aplicaciones restringidas con Android nativo.
   */
  public async syncProtectionRulesWithNative(
    activeDeviceId: string = 'self',
    userMode?: UserProtectionMode
  ): Promise<boolean> {
    if (!isAndroidPlatform() || !getProtectionModule()) {
      return true;
    }

    try {
      if (userMode) {
        await this.setUserMode(userMode);
      }

      const isProtectedDeviceMode =
        (userMode === 'CHILD' || userMode === 'ADULT') && isRealDeviceUuid(activeDeviceId);

      if (isProtectedDeviceMode) {
        await this.setDeviceUuid(activeDeviceId);
      }

      const { lotbaDomains, activeCustomDomains, activeCustomApps } =
        await protectionTelemetrySync.fetchProtectionRulesFromBackend(
          activeDeviceId,
          isProtectedDeviceMode
        );

      const customDomainsOnly = collectCustomDomainsWithTotalBlockApps(
        activeCustomDomains,
        activeCustomApps
      );

      const appsFromBlockedSites = this.getAppsForWebDomains(activeCustomDomains);
      const allBlockedApps = mergeBlockedAppsWithDerived(activeCustomApps, appsFromBlockedSites);

      await this.syncProtectionRules(customDomainsOnly, allBlockedApps, lotbaDomains);

      if (isProtectedDeviceMode) {
        await this.flushNativeBlockEventsToTelemetry(activeDeviceId, lotbaDomains);
        await this.flushNativeSecurityEventsToTelemetry(activeDeviceId);
      } else if (userMode === 'PARENT') {
        await this.flushSelfNativeBlockEventsToTelemetry(lotbaDomains);
      }

      return true;
    } catch (err) {
      console.warn('[ProtectionService] Error sincronizando reglas con Android nativo:', err);
      return false;
    }
  }
}

export const protectionService = new ProtectionService();
export default protectionService;
