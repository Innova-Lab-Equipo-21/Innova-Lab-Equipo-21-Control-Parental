// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Protection Telemetry & Backend Sync)
// Archivo: src/services/protection/telemetrySync.service.ts
// Descripción: Orquestación entre el estado nativo Android y el backend REST:
//              - Drenaje single-flight de eventos nativos de bloqueo y seguridad
//              - Envío de heartbeats reales con métricas de los 6 permisos y batería
//              - Descarga y normalización de reglas de bloqueo (LOTBA + personalizadas)
// ==============================================================================

import { apiService } from '../api.service';
import { resolveWebDomainsForApp } from './appDomainMapping';
import { devicePermissionsBridge } from './devicePermissions.bridge';
import { isRealDeviceUuid } from './nativeBridge';
import type { BackendProtectionRules, BlockedAppRule } from './types';
import { vpnRulesBridge } from './vpnRules.bridge';

class ProtectionTelemetrySync {
  private flushBlockEventsPromise: Promise<number> | null = null;
  private flushSecurityEventsPromise: Promise<number> | null = null;

  /**
   * Drena los eventos de bloqueo almacenados nativamente en Android (SharedPreferences)
   * y los reporta al backend REST (PostgreSQL) para reflejarlos en Actividad e Inicio.
   */
  public async flushNativeBlockEventsToTelemetry(
    activeDeviceId: string = 'self',
    lotbaDomains: string[] = []
  ): Promise<number> {
    if (!isRealDeviceUuid(activeDeviceId)) {
      return 0;
    }

    if (this.flushBlockEventsPromise) {
      return this.flushBlockEventsPromise;
    }

    const task = (async () => {
      try {
        const recentEvents = await vpnRulesBridge.getRecentBlockEvents();
        if (!Array.isArray(recentEvents) || recentEvents.length === 0) {
          return 0;
        }

        const normalizedLotba = lotbaDomains.map((d) => d.toLowerCase().trim());
        let flushed = 0;

        for (const ev of recentEvents) {
          const target = (ev?.target || '').trim();
          if (!target) continue;
          const cleanTarget = target.toLowerCase();
          const isApp = ev.type === 'APP';
          const isLotba =
            typeof ev.isLotba === 'boolean'
              ? ev.isLotba
              : !isApp &&
                normalizedLotba.some(
                  (d) => cleanTarget === d || cleanTarget.endsWith(`.${d}`)
                );

          try {
            await apiService.reportBlockedEvent({
              deviceUuid: activeDeviceId,
              deviceId: activeDeviceId,
              attemptedDomain: target,
              sourceListType: isLotba ? 'LOTBA' : 'CUSTOM',
              itemType: isApp ? 'app' : 'site',
              blockedAt: new Date(ev.timestamp || Date.now()).toISOString(),
            });
            flushed += 1;
          } catch {
            // Continuar con los eventos restantes
          }
        }

        return flushed;
      } catch {
        return 0;
      } finally {
        this.flushBlockEventsPromise = null;
      }
    })();

    this.flushBlockEventsPromise = task;
    return task;
  }

  /**
   * Drena los eventos de bloqueo nativos del propio dispositivo del Responsable
   * (Autoprotección) y los envía al endpoint autenticado `/telemetry/self/blocked`.
   */
  public async flushSelfNativeBlockEventsToTelemetry(
    lotbaDomains: string[] = []
  ): Promise<number> {
    if (this.flushBlockEventsPromise) {
      return this.flushBlockEventsPromise;
    }

    const task = (async () => {
      try {
        const recentEvents = await vpnRulesBridge.getRecentBlockEvents();
        if (!Array.isArray(recentEvents) || recentEvents.length === 0) {
          return 0;
        }

        const normalizedLotba = lotbaDomains.map((d) => d.toLowerCase().trim());
        let flushed = 0;

        for (const ev of recentEvents) {
          const target = (ev?.target || '').trim();
          if (!target) continue;
          const cleanTarget = target.toLowerCase();
          const isApp = ev.type === 'APP';
          const isLotba =
            typeof ev.isLotba === 'boolean'
              ? ev.isLotba
              : !isApp &&
                normalizedLotba.some(
                  (d) => cleanTarget === d || cleanTarget.endsWith(`.${d}`)
                );

          try {
            await apiService.reportSelfBlockedEvent({
              attemptedDomain: target,
              sourceListType: isLotba ? 'LOTBA' : 'CUSTOM',
              itemType: isApp ? 'app' : 'site',
              blockedAt: new Date(ev.timestamp || Date.now()).toISOString(),
            });
            flushed += 1;
          } catch {
            // Continuar con los eventos restantes
          }
        }

        return flushed;
      } catch {
        return 0;
      } finally {
        this.flushBlockEventsPromise = null;
      }
    })();

    this.flushBlockEventsPromise = task;
    return task;
  }

  /**
   * Drena eventos de seguridad nativos (ej. UNINSTALL_ATTEMPT, VPN_DISABLED)
   * y los envía a PostgreSQL.
   */
  public async flushNativeSecurityEventsToTelemetry(deviceUuid: string): Promise<number> {
    if (!isRealDeviceUuid(deviceUuid)) {
      return 0;
    }

    if (this.flushSecurityEventsPromise) {
      return this.flushSecurityEventsPromise;
    }

    const task = (async () => {
      try {
        const recentEvents = await vpnRulesBridge.getRecentSecurityEvents();
        if (!Array.isArray(recentEvents) || recentEvents.length === 0) {
          return 0;
        }

        let flushed = 0;
        for (const ev of recentEvents) {
          const eventType = (ev?.eventType || '').trim().toUpperCase();
          if (!eventType) continue;
          try {
            await apiService.reportSecurityEvent({
              deviceUuid,
              eventType,
              description: ev.description || 'Alerta de seguridad detectada en el dispositivo',
              metadata: ev.timestamp ? { nativeTimestamp: ev.timestamp } : undefined,
            });
            flushed += 1;
          } catch {
            // Continuar con los eventos restantes
          }
        }
        return flushed;
      } catch {
        return 0;
      } finally {
        this.flushSecurityEventsPromise = null;
      }
    })();

    this.flushSecurityEventsPromise = task;
    return task;
  }

  /**
   * Recopila el estado real del dispositivo Android (VPN, 6 permisos, batería, versión de
   * blocklist y versión de app) y envía un heartbeat al backend PostgreSQL.
   */
  public async sendRealDeviceHeartbeat(deviceUuid: string): Promise<boolean> {
    if (!isRealDeviceUuid(deviceUuid)) {
      return false;
    }

    vpnRulesBridge.setDeviceUuid(deviceUuid).catch(() => {});

    try {
      const [
        vpnActive,
        accessibility,
        notifications,
        batteryOptimization,
        location,
        usageStats,
        deviceInfo,
        blocklistInfo,
      ] = await Promise.all([
        vpnRulesBridge.isProtectionActive().catch(() => false),
        devicePermissionsBridge.isAccessibilityEnabled().catch(() => false),
        devicePermissionsBridge.isNotificationsEnabled().catch(() => false),
        devicePermissionsBridge.isBatteryOptimizationIgnored().catch(() => false),
        devicePermissionsBridge.isLocationPermissionGranted().catch(() => false),
        devicePermissionsBridge.isUsageStatsPermissionGranted().catch(() => false),
        devicePermissionsBridge.getDeviceInfo().catch(() => null),
        vpnRulesBridge.getBlocklistInfo().catch(() => ({ version: 1, totalDomains: 0 })),
      ]);

      const permissionsOk = Boolean(
        vpnActive && accessibility && notifications && batteryOptimization && usageStats
      );
      const batteryLevel =
        typeof deviceInfo?.batteryLevel === 'number' &&
        deviceInfo.batteryLevel >= 0 &&
        deviceInfo.batteryLevel <= 100
          ? deviceInfo.batteryLevel
          : undefined;

      await apiService.sendHeartbeat({
        deviceUuid,
        vpnActive: Boolean(vpnActive),
        permissionsOk,
        batteryLevel,
        isCharging: typeof deviceInfo?.isCharging === 'boolean' ? deviceInfo.isCharging : undefined,
        blocklistVersion: blocklistInfo?.version || 1,
        appVersion: deviceInfo?.appVersion || undefined,
        permissions: {
          vpn: Boolean(vpnActive),
          accessibility: Boolean(accessibility),
          notifications: Boolean(notifications),
          batteryOptimization: Boolean(batteryOptimization),
          location: Boolean(location),
          usageStats: Boolean(usageStats),
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Descarga y normaliza las reglas activas (LOTBA + sitios personalizados + apps)
   * desde el backend según el modo (dispositivo protegido o responsable).
   */
  public async fetchProtectionRulesFromBackend(
    activeDeviceId: string,
    isProtectedDeviceMode: boolean
  ): Promise<BackendProtectionRules> {
    let lotbaDomains: string[] = [];
    let activeCustomDomains: string[] = [];
    let activeCustomApps: BlockedAppRule[] = [];

    if (isProtectedDeviceMode) {
      const deviceRes = await apiService.getDeviceBlocklist(activeDeviceId);
      const payload = deviceRes?.data;

      lotbaDomains = Array.isArray(payload?.lotbaDomains)
        ? payload.lotbaDomains.map((d: string) => d.toLowerCase().trim())
        : [];

      if (lotbaDomains.length === 0) {
        lotbaDomains = await this.fetchOfficialLotbaDomainsSafe();
      }

      activeCustomDomains = (payload?.customDomains || [])
        .filter((d: any) => d.isActive !== false)
        .map((d: any) => d.domain.toLowerCase().trim());

      activeCustomApps = (payload?.customApps || [])
        .filter((a: any) => a.isActive !== false)
        .map((a: any) => ({
          appName: a.appName || '',
          packageName: a.packageName || '',
          dailyLimitMinutes:
            typeof a.dailyLimitMinutes === 'number' && a.dailyLimitMinutes > 0
              ? a.dailyLimitMinutes
              : undefined,
          webDomains: resolveWebDomainsForApp(a.appName, a.packageName),
        }));
    } else {
      const customRes = await apiService.getCustomBlocklist();
      const customList = customRes?.data || { domains: [], apps: [] };

      lotbaDomains = await this.fetchOfficialLotbaDomainsSafe();

      activeCustomDomains = (customList.domains || [])
        .filter(
          (d: any) =>
            d.isActive !== false &&
            (d.applyToAll === true ||
              (Array.isArray(d.deviceIds) && d.deviceIds.includes(activeDeviceId)))
        )
        .map((d: any) => d.domain.toLowerCase().trim());

      activeCustomApps = (customList.apps || [])
        .filter(
          (a: any) =>
            a.isActive !== false &&
            (a.applyToAll === true ||
              (Array.isArray(a.deviceIds) && a.deviceIds.includes(activeDeviceId)))
        )
        .map((a: any) => {
          const limit =
            a.deviceLimits?.[activeDeviceId] !== undefined
              ? a.deviceLimits[activeDeviceId]
              : a.dailyLimitMinutes;
          return {
            appName: a.appName || '',
            packageName: a.packageName || '',
            dailyLimitMinutes: typeof limit === 'number' && limit > 0 ? limit : undefined,
            webDomains: resolveWebDomainsForApp(a.appName, a.packageName),
          };
        });
    }

    return {
      lotbaDomains,
      activeCustomDomains,
      activeCustomApps,
    };
  }

  private async fetchOfficialLotbaDomainsSafe(): Promise<string[]> {
    try {
      const lotbaRes = await apiService.getOfficialLotbaList();
      return (lotbaRes?.data?.domains || []).map((d: any) =>
        (typeof d === 'string' ? d : d.domain).toLowerCase().trim()
      );
    } catch {
      return [];
    }
  }
}

export const protectionTelemetrySync = new ProtectionTelemetrySync();
