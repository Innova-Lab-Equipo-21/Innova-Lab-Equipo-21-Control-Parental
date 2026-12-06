// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile (Native Bridge Helpers)
// Archivo: src/services/protection/nativeBridge.ts
// Descripción: Utilidades compartidas para acceder de forma segura al módulo
//              nativo Android ProtectionModule con fallbacks multiplataforma.
// ==============================================================================

import { NativeModules, Platform } from 'react-native';
import type { VpnAlwaysOnStatus } from './types';

export const DEFAULT_VPN_ALWAYS_ON_STATUS: VpnAlwaysOnStatus = {
  isActive: false,
  isPrepared: false,
  alwaysOnSupported: false,
  isAlwaysOn: false,
  isLockdownEnabled: false,
};

export function isAndroidPlatform(): boolean {
  return Platform.OS === 'android';
}

export function getProtectionModule(): any | null {
  return NativeModules?.ProtectionModule ?? null;
}

export function hasNativeMethod(methodName: string): boolean {
  const mod = getProtectionModule();
  return isAndroidPlatform() && Boolean(mod) && typeof mod[methodName] === 'function';
}

export function isRealDeviceUuid(deviceUuid?: string | null): deviceUuid is string {
  return Boolean(deviceUuid && deviceUuid !== 'self' && deviceUuid !== 'local');
}

interface BooleanMethodOptions {
  nonAndroidDefault?: boolean;
  unavailableDefault?: boolean;
  errorDefault?: boolean;
  args?: any[];
}

/**
 * Invoca un método booleano de ProtectionModule con manejo uniforme de
 * plataforma no Android, método ausente y errores opcionales.
 */
export async function invokeNativeBoolean(
  methodName: string,
  options: BooleanMethodOptions = {}
): Promise<boolean> {
  const {
    nonAndroidDefault = true,
    unavailableDefault = false,
    errorDefault,
    args = [],
  } = options;

  if (!isAndroidPlatform()) {
    return nonAndroidDefault;
  }

  const mod = getProtectionModule();
  if (!mod || typeof mod[methodName] !== 'function') {
    return unavailableDefault;
  }

  if (errorDefault !== undefined) {
    try {
      return Boolean(await mod[methodName](...args));
    } catch {
      return errorDefault;
    }
  }

  return Boolean(await mod[methodName](...args));
}
