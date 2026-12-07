// ==============================================================================
// Proyecto: BA Protege+
// Hook: useAppVersion
// Archivo: src/hooks/useAppVersion.ts
// Descripción: Hook compartido que consulta dinámicamente el versionName real
//              del APK Android desde ProtectionModule.getDeviceHardwareInfo()
//              (inyectado automáticamente por build.gradle / GitHub Actions)
//              con caché en memoria y fallback seguro.
// ==============================================================================

import { useEffect, useState } from 'react';
import { protectionService } from '../services/protection.service';

export const DEFAULT_APP_VERSION = '1.0.0';

let cachedAppVersion: string | null = null;

/**
 * Formatea el label institucional de versión mostrado en las pantallas Cuenta.
 */
export function formatAppVersionLabel(version: string): string {
  const cleaned = version.trim().replace(/^v/i, '');
  return `BA Protege+ v${cleaned || DEFAULT_APP_VERSION}`;
}

/**
 * Resuelve la versión real del paquete nativo Android con fallback seguro.
 */
export async function resolveNativeAppVersion(
  loader: () => Promise<{ appVersion?: string | null } | null> = () =>
    protectionService.getDeviceInfo()
): Promise<string> {
  try {
    const info = await loader();
    const version = info?.appVersion?.trim().replace(/^v/i, '');
    if (version && version.length > 0) {
      return version;
    }
  } catch {
    // Fallback silencioso a versión por defecto si el puente nativo no está disponible
  }
  return DEFAULT_APP_VERSION;
}

/**
 * Hook React compartido para obtener dinámicamente la versión instalada del APK.
 */
export function useAppVersion(): string {
  const [appVersion, setAppVersion] = useState<string>(
    () => cachedAppVersion ?? DEFAULT_APP_VERSION
  );

  useEffect(() => {
    if (cachedAppVersion) {
      setAppVersion(cachedAppVersion);
      return;
    }

    let isMounted = true;
    resolveNativeAppVersion().then((resolved) => {
      cachedAppVersion = resolved;
      if (isMounted) {
        setAppVersion(resolved);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  return appVersion;
}

export function resetAppVersionCache(): void {
  cachedAppVersion = null;
}
