// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Tipos de Listas de Bloqueo
// Archivo: src/services/blocklist/types.ts
// Descripción: Contratos para gestión de dominios y aplicaciones bloqueadas.
// ==============================================================================

export type BlockOrigin = 'RESPONSABLE' | 'ADULTO_PROTEGIDO';

export interface AddCustomDomainInput {
  userId: string;
  domain: string;
  category?: string;
  applyToAll?: boolean;
  deviceIds?: string[];
  createdBy?: BlockOrigin;
  createdByName?: string;
  sourceDeviceId?: string;
}

export interface UpdateCustomDomainInput {
  userId: string;
  domainId: string;
  domain?: string;
  category?: string;
  isActive?: boolean;
  applyToAll?: boolean;
  deviceIds?: string[];
}

export interface RemoveCustomDomainInput {
  userId: string;
  domainId: string;
}

export interface AddCustomAppInput {
  userId: string;
  appName: string;
  packageName?: string;
  category?: string;
  applyToAll?: boolean;
  deviceIds?: string[];
  dailyLimitMinutes?: number | null;
  deviceLimits?: Record<string, number | null | undefined>;
  createdBy?: BlockOrigin;
  createdByName?: string;
  sourceDeviceId?: string;
}

export interface UpdateCustomAppInput {
  userId: string;
  appId: string;
  appName?: string;
  packageName?: string;
  category?: string;
  isActive?: boolean;
  applyToAll?: boolean;
  deviceIds?: string[];
  dailyLimitMinutes?: number | null;
  deviceLimits?: Record<string, number | null | undefined>;
}

export interface RemoveCustomAppInput {
  userId: string;
  appId: string;
}
