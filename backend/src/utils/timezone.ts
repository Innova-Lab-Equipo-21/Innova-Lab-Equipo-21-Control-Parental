// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Utilidades de Zona Horaria (Argentina UTC-3)
// Archivo: src/utils/timezone.ts
// Descripción: Centraliza el cálculo de fechas calendario, rangos diarios y horas
//              en zona horaria de Argentina (America/Argentina/Buenos_Aires),
//              independientemente de la zona horaria del servidor donde corra Node.js.
// ==============================================================================

export const ARGENTINA_TIMEZONE = 'America/Argentina/Buenos_Aires';
const ARGENTINA_UTC_OFFSET_MS = 3 * 60 * 60 * 1000; // UTC-03:00 (sin horario de verano)

const argentinaPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ARGENTINA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface ArgentinaDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = domingo ... 6 = sábado
}

/**
 * Descompone un Date en sus componentes calendario y horarios en Argentina (UTC-3).
 */
export function getArgentinaDateParts(date: Date = new Date()): ArgentinaDateParts {
  const parts = argentinaPartsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  return { year, month, day, hour, minute, second, dayOfWeek };
}

/**
 * Formatea una fecha como YYYY-MM-DD según el calendario de Argentina (UTC-3).
 */
export function formatArgentinaDateKey(date: Date = new Date()): string {
  const { year, month, day } = getArgentinaDateParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Devuelve el rango [inicio, fin) de 24 horas en instantes UTC correspondiente
 * al día actual o al día de la semana más reciente (0=dom ... 6=sáb) en Argentina.
 */
export function getArgentinaDayRange(
  targetDayOfWeek?: number,
  referenceDate: Date = new Date(),
): { start: Date; end: Date } {
  const { year, month, day, dayOfWeek } = getArgentinaDateParts(referenceDate);
  const diff = targetDayOfWeek !== undefined ? (dayOfWeek - targetDayOfWeek + 7) % 7 : 0;
  const startUtcMs = Date.UTC(year, month - 1, day - diff) + ARGENTINA_UTC_OFFSET_MS;
  const start = new Date(startUtcMs);
  const end = new Date(startUtcMs + 24 * 60 * 60 * 1000);
  return { start, end };
}
