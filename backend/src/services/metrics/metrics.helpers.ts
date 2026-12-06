// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Helpers de Métricas y Clasificación de Eventos
// Archivo: src/services/metrics/metrics.helpers.ts
// Descripción: Funciones puras para porcentajes, rangos diarios, buckets horarios y clasificación.
// ==============================================================================

import { HourBucket, TimelineDay, TimelineSource } from './types.js';

const DAY_KEYS: TimelineDay[] = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function percentage(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

export function buildGroupName(fullName?: string | null): string {
  const name = fullName?.trim();
  if (!name) return 'Mi grupo familiar';
  const parts = name.split(/\s+/);
  if (parts.length < 2) return name;
  return `Familia ${parts[parts.length - 1]}`;
}

export function buildSummaryResponse(input: {
  groupName: string;
  activeDevices: number;
  vpnUptime: number;
  listVersion: string;
  bySource: Record<string, number>;
  totalBlocks: number;
  currentBlocks: number;
  previousBlocks: number;
}) {
  const {
    groupName,
    activeDevices,
    vpnUptime,
    listVersion,
    bySource,
    totalBlocks,
    currentBlocks,
    previousBlocks,
  } = input;

  const labels: Record<string, string> = {
    LOTBA: 'Oficial LOTBA',
    CUSTOM: 'Personalizada',
  };
  const sourceIds = Array.from(new Set(['LOTBA', 'CUSTOM', ...Object.keys(bySource)]));

  const sources = sourceIds.map((id) => {
    const count = bySource[id] ?? 0;
    return {
      id,
      label: labels[id] ?? id,
      count,
      pct: percentage(count, totalBlocks),
    };
  });

  const changePercentage =
    previousBlocks > 0
      ? Math.round(((currentBlocks - previousBlocks) / previousBlocks) * 100)
      : currentBlocks > 0
        ? 100
        : 0;

  return {
    groupName,
    activeDevices,
    vpnUptime,
    listVersion,
    totalBlocks,
    changePercentage,
    sources,
  };
}

export function getDayRange(day?: TimelineDay): { start: Date; end: Date } {
  const start = new Date();
  if (day) {
    const target = DAY_KEYS.indexOf(day);
    const diff = (start.getDay() - target + 7) % 7;
    start.setDate(start.getDate() - diff);
  }
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  return { start, end };
}

export function matchesSource(sourceListType: string, source: TimelineSource): boolean {
  if (source === 'all') return true;
  return sourceListType.toUpperCase() === source.toUpperCase();
}

export function buildTimelineResponse(events: Array<{ sourceListType: string; blockedAt: Date }>) {
  const hourly: HourBucket[] = Array.from({ length: 24 }, () => ({
    total: 0,
    lotba: 0,
    custom: 0,
  }));

  for (const event of events) {
    const bucket = hourly[event.blockedAt.getHours()];
    bucket.total += 1;
    if (event.sourceListType === 'CUSTOM') bucket.custom += 1;
    if (event.sourceListType === 'LOTBA') bucket.lotba += 1;
  }

  const points = hourly.map((bucket) => bucket.total);
  const peak = Math.max(...points);

  let liveHour = new Date().getHours();
  for (let hour = hourly.length - 1; hour >= 0; hour -= 1) {
    if (hourly[hour].total > 0) {
      liveHour = hour;
      break;
    }
  }

  const live = hourly[liveHour];

  return {
    live: {
      hour: `${String(liveHour).padStart(2, '0')}:00`,
      isPeak: peak > 0 && live.total === peak,
      total: live.total,
      lotba: live.lotba,
      custom: live.custom,
    },
    points,
  };
}

/**
 * Normaliza la fuente del evento de bloqueo y determina si corresponde a sitio o app.
 */
export function classifyBlockedEvent(event: {
  id: string;
  deviceId: string;
  deviceName: string;
  attemptedDomain: string;
  sourceListType: string;
  itemType?: string | null;
  blockedAt: Date;
}) {
  const rawSource = (event.sourceListType || 'LOTBA').toUpperCase();
  const isCustom =
    rawSource === 'CUSTOM' ||
    rawSource === 'CUSTOM_APP' ||
    rawSource === 'PERSONALIZADA';
  const isApp =
    event.itemType?.toUpperCase() === 'APP' ||
    rawSource.endsWith('_APP') ||
    event.attemptedDomain.toLowerCase().includes('(app)') ||
    event.attemptedDomain.toLowerCase().startsWith('app:');

  return {
    id: event.id,
    deviceId: event.deviceId,
    deviceName: event.deviceName,
    attemptedDomain: event.attemptedDomain,
    sourceListType: isCustom ? 'CUSTOM' : 'LOTBA',
    itemType: isApp ? 'app' : 'site',
    blockedAt: event.blockedAt.toISOString(),
  };
}
