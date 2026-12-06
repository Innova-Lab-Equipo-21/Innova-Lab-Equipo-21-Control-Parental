import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatArgentinaDateKey,
  getArgentinaDateParts,
  getArgentinaDayRange,
} from '../src/utils/timezone.js';

describe('Utilidades de zona horaria Argentina (UTC-3)', () => {
  it('calcula fecha y hora en Argentina aunque el instante cruce la medianoche en UTC', () => {
    // 2026-12-07T01:30:00Z equivale a 2026-12-06 22:30:00 en Argentina (UTC-3)
    const instant = new Date('2026-12-07T01:30:00.000Z');
    const parts = getArgentinaDateParts(instant);

    assert.equal(parts.year, 2026);
    assert.equal(parts.month, 12);
    assert.equal(parts.day, 6);
    assert.equal(parts.hour, 22);
    assert.equal(parts.minute, 30);
    assert.equal(parts.dayOfWeek, 0); // domingo
    assert.equal(formatArgentinaDateKey(instant), '2026-12-06');
  });

  it('construye el rango diario de 00:00 a 24:00 hora Argentina en instantes UTC', () => {
    const instant = new Date('2026-12-07T01:30:00.000Z'); // domingo 22:30 ART
    const { start, end } = getArgentinaDayRange(undefined, instant);

    assert.equal(start.toISOString(), '2026-12-06T03:00:00.000Z');
    assert.equal(end.toISOString(), '2026-12-07T03:00:00.000Z');
    assert.ok(instant >= start && instant < end);
  });

  it('resuelve el día de la semana más reciente hacia atrás en Argentina', () => {
    const sundayNightArt = new Date('2026-12-07T02:59:59.000Z'); // domingo 23:59:59 ART
    // Viernes (5) más reciente hacia atrás es 2026-12-04
    const { start, end } = getArgentinaDayRange(5, sundayNightArt);

    assert.equal(start.toISOString(), '2026-12-04T03:00:00.000Z');
    assert.equal(end.toISOString(), '2026-12-05T03:00:00.000Z');
  });
});
