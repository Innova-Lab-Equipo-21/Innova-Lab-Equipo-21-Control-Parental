// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Tipos de Métricas y Actividad
// Archivo: src/services/metrics/types.ts
// Descripción: Contratos para resumen general, línea de tiempo y eventos de actividad.
// ==============================================================================

export type TimelineDay = 'lun' | 'mar' | 'mie' | 'jue' | 'vie' | 'sab' | 'dom';
export type TimelineSource = 'all' | 'lotba' | 'custom';

export interface TimelineInput {
  userId: string;
  day?: TimelineDay;
  source?: TimelineSource;
}

export interface HourBucket {
  total: number;
  lotba: number;
  custom: number;
}
