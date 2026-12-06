// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Tipos de Telemetría y Seguridad
// Archivo: src/services/telemetry/types.ts
// Descripción: Contratos de eventos bloqueados, seguridad, pasatiempos y snapshots de uso.
// ==============================================================================

import { SecurityEventType } from '@prisma/client';
import {
  PasatiempoGameType,
  PasatiempoStatus,
  UpsertAppUsageItemInput,
} from '../activity-storage.service.js';

export interface RecordPasatiempoInput {
  deviceUuid: string;
  dateKey?: string;
  gameType: PasatiempoGameType;
  status: PasatiempoStatus;
  correctCount: number;
  wrongCount?: number;
  totalItems: number;
  attempts?: number;
  details?: Record<string, unknown> | null;
  completedAt?: string | null;
}

export interface RecordAppUsageInput {
  deviceUuid: string;
  dateKey?: string;
  apps: UpsertAppUsageItemInput[];
}

export interface RecordSelfAppUsageInput {
  userId: string;
  dateKey?: string;
  apps: UpsertAppUsageItemInput[];
}

export interface RecordBlockedEventInput {
  deviceUuid: string;
  attemptedDomain: string;
  sourceListType?: string;
  itemType?: string;
}

export interface RecordSelfBlockedEventInput {
  userId: string;
  attemptedDomain: string;
  sourceListType?: string;
  itemType?: string;
}

export interface RecordSecurityEventInput {
  deviceUuid: string;
  eventType: SecurityEventType;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface NotifiableDeviceContext {
  id: string;
  userId: string;
  childName?: string | null;
  deviceName: string;
  personType?: string | null;
  user?: { email: string; fullName: string } | null;
  config?: { notifyOnBlock?: boolean; notifyOnSecurity?: boolean } | null;
}
