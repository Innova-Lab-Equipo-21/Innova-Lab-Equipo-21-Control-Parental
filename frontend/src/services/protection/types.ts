// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Protection Service Types)
// Archivo: src/services/protection/types.ts
// Descripción: Tipos e interfaces compartidas entre los submódulos del puente
//              nativo de protección Android (ProtectionModule).
// ==============================================================================

export type UserProtectionMode = 'PARENT' | 'ADULT' | 'CHILD';

export interface NativeDeviceInfo {
  deviceUuid: string;
  manufacturer: string;
  model: string;
  deviceModel: string;
  osVersion: string;
  sdkInt: number;
  appVersion: string;
  batteryLevel: number;
  isCharging: boolean;
}

export interface NativeQrScanResult {
  code?: string;
  rawValue?: string;
  cancelled?: boolean;
}

export interface VpnAlwaysOnStatus {
  isActive: boolean;
  isPrepared: boolean;
  alwaysOnSupported: boolean;
  isAlwaysOn: boolean;
  isLockdownEnabled: boolean;
}

export interface NativeLocationInfo {
  latitude: number;
  longitude: number;
  accuracy: number;
  provider: string;
  timestamp: number;
}

export interface NativeBlockEvent {
  type: string;
  target: string;
  timestamp: number;
  isLotba?: boolean;
}

export interface NativeSecurityEvent {
  eventType: string;
  description: string;
  timestamp: number;
}

export interface KnownAppMetadata {
  appName: string;
  packageName: string;
}

export interface BlockedAppRule {
  appName: string;
  packageName: string;
  dailyLimitMinutes?: number;
  webDomains: string[];
}

export interface BlockedAppSyncInput {
  appName: string;
  packageName?: string;
  dailyLimitMinutes?: number;
  webDomains?: string[];
}

export interface NativeAppUsageInfo {
  appName: string;
  packageName: string;
  usedMinutes: number;
  dailyLimitMinutes: number | null;
  remainingMinutes: number;
  isBlocked: boolean;
}

export interface BackendProtectionRules {
  lotbaDomains: string[];
  activeCustomDomains: string[];
  activeCustomApps: BlockedAppRule[];
}
