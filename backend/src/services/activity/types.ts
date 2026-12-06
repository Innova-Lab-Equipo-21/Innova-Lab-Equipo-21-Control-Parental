// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Tipos de Almacenamiento de Actividad
// Archivo: src/services/activity/types.ts
// Descripción: Contratos de sesiones de pasatiempos y snapshots de uso diario de apps.
// ==============================================================================

export type PasatiempoGameType = 'QUIZ' | 'WORDSEARCH' | 'MEMORY';
export type PasatiempoStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export interface UpsertPasatiempoSessionInput {
  deviceId: string;
  dateKey: string;
  gameType: PasatiempoGameType;
  status: PasatiempoStatus;
  correctCount: number;
  wrongCount: number;
  totalItems: number;
  attempts: number;
  details?: Record<string, unknown> | null;
  completedAt?: string | Date | null;
}

export interface UpsertAppUsageItemInput {
  packageName: string;
  appName: string;
  usedMinutes: number;
  dailyLimitMinutes?: number | null;
  isBlocked?: boolean;
}

export interface StoredPasatiempoSession {
  id: string;
  deviceId: string;
  dateKey: string;
  gameType: PasatiempoGameType;
  status: PasatiempoStatus;
  correctCount: number;
  wrongCount: number;
  totalItems: number;
  attempts: number;
  details: Record<string, unknown> | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface StoredAppUsageSnapshot {
  id: string;
  deviceId: string;
  dateKey: string;
  packageName: string;
  appName: string;
  usedMinutes: number;
  dailyLimitMinutes: number | null;
  isBlocked: boolean;
  updatedAt: string;
}
