// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Fachada del Servicio de Métricas y Actividad
// Archivo: src/services/metrics.service.ts
// Descripción: Fachada modular que delega resumen, timeline y consolidados de actividad
//              a los submódulos en src/services/metrics/.
// ==============================================================================

import { formatDateKey } from './activity-storage.service.js';
import {
  getActivityOverview,
  getDeviceActivity,
  markSecurityEventAsRead,
} from './metrics/activityOverview.service.js';
import { getSummary, getTimeline } from './metrics/summaryAndTimeline.service.js';
import type { TimelineDay, TimelineInput, TimelineSource } from './metrics/types.js';

export type { TimelineDay, TimelineInput, TimelineSource };

export class MetricsService {
  public getSummary(userId: string) {
    return getSummary(userId);
  }

  public getTimeline(input: TimelineInput) {
    return getTimeline(input);
  }

  public getActivityOverview(userId: string, dateKey: string = formatDateKey()) {
    return getActivityOverview(userId, dateKey);
  }

  public markSecurityEventAsRead(userId: string, eventId: string) {
    return markSecurityEventAsRead(userId, eventId);
  }

  public getDeviceActivity(deviceUuid: string, dateKey: string = formatDateKey()) {
    return getDeviceActivity(deviceUuid, dateKey);
  }
}

export const metricsService = new MetricsService();
