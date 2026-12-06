// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Fachada del Servicio de Telemetría y Seguridad
// Archivo: src/services/telemetry.service.ts
// Descripción: Fachada modular que delega heartbeats, eventos bloqueados/seguridad,
//              pasatiempos y uso de apps a los submódulos en src/services/telemetry/.
// ==============================================================================

import { HeartbeatPayload } from '../types/index.js';
import { formatDateKey } from './activity-storage.service.js';
import { recordBlockedEvent, recordSecurityEvent } from './telemetry/events.service.js';
import { processHeartbeat } from './telemetry/heartbeat.service.js';
import {
  getDevicePasatiempos,
  recordAppUsageSnapshot,
  recordPasatiempoProgress,
} from './telemetry/pasatiempoAndUsage.service.js';
import type {
  RecordAppUsageInput,
  RecordBlockedEventInput,
  RecordPasatiempoInput,
  RecordSecurityEventInput,
} from './telemetry/types.js';

export type {
  RecordAppUsageInput,
  RecordBlockedEventInput,
  RecordPasatiempoInput,
  RecordSecurityEventInput,
};

export class TelemetryService {
  public processHeartbeat(payload: HeartbeatPayload) {
    return processHeartbeat(payload);
  }

  public recordBlockedEvent(input: RecordBlockedEventInput) {
    return recordBlockedEvent(input);
  }

  public recordSecurityEvent(input: RecordSecurityEventInput) {
    return recordSecurityEvent(input);
  }

  public recordPasatiempoProgress(input: RecordPasatiempoInput) {
    return recordPasatiempoProgress(input);
  }

  public getDevicePasatiempos(deviceUuid: string, dateKey: string = formatDateKey()) {
    return getDevicePasatiempos(deviceUuid, dateKey);
  }

  public recordAppUsageSnapshot(input: RecordAppUsageInput) {
    return recordAppUsageSnapshot(input);
  }
}

export const telemetryService = new TelemetryService();
