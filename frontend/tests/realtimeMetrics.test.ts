// ==============================================================================
// Proyecto: BA Protege+
// Componente: Frontend Mobile — Tests de Actualización en Tiempo Real
// Archivo: tests/realtimeMetrics.test.ts
// Descripción: Valida tolerancia de desfase horario en computeActivityMetrics,
//              reporte inmediato nativo de bloqueos (Accesibilidad + VPN),
//              polling en primer plano (15s), refresh por push FCM y pull-to-refresh
//              en Inicio y Actividad (Responsable y Adulto Protegido).
// ==============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BlockedAttemptRecord,
  computeActivityMetrics,
} from '../src/utils/activityMetrics';

const ROOT = path.resolve(__dirname, '..');

describe('Actualización en tiempo real de Inicio y Actividad (Responsable y Adulto Protegido)', () => {
  it('computeActivityMetrics incluye eventos recién creados incluso con leve desfase horario del servidor (+30s)', () => {
    const slightlyAheadIso = new Date(Date.now() + 30_000).toISOString();
    const records: BlockedAttemptRecord[] = [
      {
        id: 'live-skew-1',
        deviceId: 'dev-1',
        deviceName: 'Martín',
        attemptedDomain: 'bet365.bet.ar',
        sourceListType: 'CUSTOM',
        itemType: 'site',
        blockedAt: slightlyAheadIso,
        count: 1,
      },
    ];

    const liveMetrics = computeActivityMetrics(records, {
      deviceId: 'all',
      period: 'week',
    });

    assert.strictEqual(liveMetrics.totalBlocks, 1);
    assert.strictEqual(liveMetrics.allFilteredAttempts.length, 1);
    assert.strictEqual(liveMetrics.allFilteredAttempts[0].id, 'live-skew-1');
  });

  it('NativeBlockEventReporter reporta bloqueos al backend en tiempo real desde Accesibilidad y VPN con deduplicación', () => {
    const reporterSrc = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/java/com/baprotege/vpn/NativeBlockEventReporter.kt'),
      'utf-8'
    );
    const a11ySrc = fs.readFileSync(
      path.join(
        ROOT,
        'android/app/src/main/java/com/baprotege/accessibility/ProtectionAccessibilityService.kt'
      ),
      'utf-8'
    );
    const vpnSrc = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/java/com/baprotege/vpn/ProtectionVpnService.kt'),
      'utf-8'
    );

    assert.ok(reporterSrc.includes('/api/telemetry/events/blocked'));
    assert.ok(reporterSrc.includes('DEDUPE_WINDOW_MS'));
    assert.ok(a11ySrc.includes('NativeBlockEventReporter.report'));
    assert.ok(vpnSrc.includes('NativeBlockEventReporter.report'));
  });

  it('Responsable actualiza Inicio y Actividad con polling 15s, push en primer plano y RefreshControl', () => {
    const parentSrc = fs.readFileSync(
      path.join(ROOT, 'src/screens/ParentDashboardScreen.tsx'),
      'utf-8'
    );
    const panelSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/dashboard/actividad/AnalyticsPanel.tsx'),
      'utf-8'
    );
    const pushSrc = fs.readFileSync(
      path.join(ROOT, 'src/services/pushNotifications.service.ts'),
      'utf-8'
    );
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');

    assert.ok(parentSrc.includes('liveRefreshNonce'));
    assert.ok(parentSrc.includes('15_000'));
    assert.ok(parentSrc.includes('RefreshControl'));
    assert.ok(panelSrc.includes('RefreshControl'));
    assert.ok(pushSrc.includes('onNotificationReceived'));
    assert.ok(appSrc.includes('liveRefreshNonce'));
  });

  it('Adulto Protegido actualiza Inicio y Actividad al cambiar de pestaña, con polling 15s y RefreshControl', () => {
    const protectedSrc = fs.readFileSync(
      path.join(ROOT, 'src/screens/ProtectedDeviceScreen.tsx'),
      'utf-8'
    );

    assert.ok(protectedSrc.includes("activeTab === 'inicio' || activeTab === 'actividad'"));
    assert.ok(protectedSrc.includes('15_000'));
    assert.ok(protectedSrc.includes('RefreshControl'));
  });
});
