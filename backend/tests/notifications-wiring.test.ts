process.env.USE_MOCK_DATA = 'true';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mockDb } from '../src/config/mock-database.js';

const telemetryMod = await import('../src/services/telemetry.service.js');
const telemetryNotificationsMod = await import(
  '../src/services/telemetry/telemetryNotifications.service.js'
);
const deviceMod = await import('../src/services/device.service.js');
const blocklistMod = await import('../src/services/blocklist.service.js');
const emailMod = await import('../src/services/email.service.js');
const notificationMod = await import('../src/services/notification.service.js');

const { telemetryService } = telemetryMod;
const { resetTimeLimitAlertDeduplication } = telemetryNotificationsMod;
const { deviceService } = deviceMod;
const { blocklistService } = blocklistMod;
const { emailService } = emailMod;
const { notificationService } = notificationMod;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TUTOR_ID = 'usr-mock-tutor-001';
const MATEO_UUID = 'uuid-samsung-mateo-a54';
const ADULTO_DEVICE_UUID = 'uuid-adulto-test-001';
const LINK = 'baprotege://activity';

mockDb.devices.push({
  id: 'dev-mock-adulto-001',
  userId: TUTOR_ID,
  deviceUuid: ADULTO_DEVICE_UUID,
  deviceName: 'Dispositivo Adulto Test',
  childName: 'Adulto Test',
  personType: 'ADULTO',
  model: 'Test',
  osVersion: 'Test',
  appVersion: '1.0.0',
  isActive: true,
  lastSeenAt: new Date(),
  createdAt: new Date(),
  status: {
    effectiveStatus: 'ACTIVE',
    vpnActive: true,
    permissionsOk: true,
    permissionsDetail: {
      vpn: true,
      accessibility: true,
      notifications: true,
      batteryOptimization: true,
      location: true,
      usageStats: true,
    },
    batteryLevel: 100,
    isCharging: false,
    blocklistVersion: 1,
    appVersion: '1.0.0',
    lastHeartbeatAt: new Date(),
  },
  config: {
    protectionEnabled: true,
    blockGambling: true,
    blockCustomList: true,
    notifyOnBlock: true,
    notifyOnSecurity: true,
    heartbeatIntervalSec: 30,
  },
});

type EmailCall = { to: string; subject: string; text: string; html?: string };
type PushCall = { userId: string; title: string; body: string; data: Record<string, string> };

const emailCalls: EmailCall[] = [];
const pushCalls: PushCall[] = [];

(emailService as any).sendEmail = async (...args: any[]) => {
  emailCalls.push({ to: args[0], subject: args[1], text: args[2], html: args[3] });
  return { success: true };
};

(notificationService as any).sendToUser = async (...args: any[]) => {
  pushCalls.push({ userId: args[0], title: args[1], body: args[2], data: args[3] ?? {} });
  return { success: true, results: [] };
};

function flush() {
  return new Promise<void>((resolve) => setTimeout(resolve, 40));
}

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;
const noEmailPlaceholder = (html: string) =>
  assert.ok(!/%[A-Z_]+%/.test(html), 'html no debe contener placeholders sin reemplazar');
const noPushPlaceholder = (text: string) =>
  assert.ok(!/\{\{[a-zA-Z0-9_]+\}\}/.test(text), `push contiene placeholder sin resolver: ${text}`);
const noEmoji = (text: string) =>
  assert.ok(!EMOJI_REGEX.test(text), `texto no debe contener emojis: ${text}`);

test('templates.json solo contempla Responsable, cubre los 13 casos y no contiene emojis', () => {
  const templatesPath = path.resolve(__dirname, '../src/templates/push/templates.json');
  const raw = JSON.parse(fs.readFileSync(templatesPath, 'utf-8'));

  assert.equal('protegido_mayor' in raw, false, 'protegido_mayor debe haberse eliminado');
  assert.ok(raw.responsable, 'debe existir el grupo responsable');

  const expectedKeys = [
    'lotba_blocked_site',
    'custom_blocked_site',
    'blocked_app_attempt',
    'protected_time_limit_reached',
    'permission_disabled',
    'uninstall_attempt',
    'anti_uninstall_otp_requested',
    'security_bypass_attempt',
    'device_linked',
    'adult_added_block',
    'self_protection_blocked_site',
    'self_protection_blocked_app',
    'self_protection_time_limit',
  ];

  const actualKeys = Object.keys(raw.responsable).sort();
  assert.deepEqual(actualKeys, [...expectedKeys].sort());

  for (const key of expectedKeys) {
    const tpl = raw.responsable[key];
    assert.ok(typeof tpl.title === 'string' && tpl.title.length > 0, `${key}.title vacío`);
    assert.ok(typeof tpl.body === 'string' && tpl.body.length > 0, `${key}.body vacío`);
    noEmoji(tpl.title);
    noEmoji(tpl.body);
  }
});

test('cableado de notificaciones push y emails para los 13 casos del Responsable (mock)', async () => {
  emailCalls.length = 0;
  pushCalls.length = 0;
  resetTimeLimitAlertDeduplication();

  // 1-3. Bloqueos de dispositivo MENOR (Mateo)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MATEO_UUID,
    attemptedDomain: 'apuestas-online-ilegal.bet',
    sourceListType: 'LOTBA',
    itemType: 'SITE',
  });
  await telemetryService.recordBlockedEvent({
    deviceUuid: MATEO_UUID,
    attemptedDomain: 'juegos-violentos-online.com',
    sourceListType: 'CUSTOM',
    itemType: 'SITE',
  });
  await telemetryService.recordBlockedEvent({
    deviceUuid: MATEO_UUID,
    attemptedDomain: 'TikTok',
    sourceListType: 'CUSTOM',
    itemType: 'APP',
  });

  // 4. Dispositivo ADULTO vinculado debe enviar alertas de protegido al Responsable (NO self_protection)
  await telemetryService.recordBlockedEvent({
    deviceUuid: ADULTO_DEVICE_UUID,
    attemptedDomain: 'sitio-adulto-bloqueado.com',
    sourceListType: 'CUSTOM',
    itemType: 'SITE',
  });
  await telemetryService.recordBlockedEvent({
    deviceUuid: ADULTO_DEVICE_UUID,
    attemptedDomain: 'Instagram',
    sourceListType: 'CUSTOM_APP',
    itemType: 'APP',
  });

  // 5. Límite diario alcanzado en dispositivo protegido + deduplicación diaria
  await telemetryService.recordAppUsageSnapshot({
    deviceUuid: MATEO_UUID,
    dateKey: '2026-04-17',
    apps: [
      {
        packageName: 'com.zhiliaoapp.musically',
        appName: 'TikTok',
        usedMinutes: 60,
        dailyLimitMinutes: 60,
        isBlocked: true,
      },
    ],
  });
  // Repetido el mismo día no debe duplicar el push
  await telemetryService.recordAppUsageSnapshot({
    deviceUuid: MATEO_UUID,
    dateKey: '2026-04-17',
    apps: [
      {
        packageName: 'com.zhiliaoapp.musically',
        appName: 'TikTok',
        usedMinutes: 65,
        dailyLimitMinutes: 60,
        isBlocked: true,
      },
    ],
  });

  // 6. Eventos de seguridad: UNINSTALL_ATTEMPT, PERMISSION_REVOKED, APP_FORCE_STOP, DNS_TAMPERING
  await telemetryService.recordSecurityEvent({
    deviceUuid: MATEO_UUID,
    eventType: 'UNINSTALL_ATTEMPT',
    description: 'Intento de desinstalación',
  });
  await telemetryService.recordSecurityEvent({
    deviceUuid: MATEO_UUID,
    eventType: 'PERMISSION_REVOKED',
    description: 'Se desactivó Accesibilidad',
    metadata: { permissionName: 'accessibility' },
  });
  await telemetryService.recordSecurityEvent({
    deviceUuid: MATEO_UUID,
    eventType: 'APP_FORCE_STOP',
    description: 'Intento de detención forzada',
  });
  await telemetryService.recordSecurityEvent({
    deviceUuid: MATEO_UUID,
    eventType: 'DNS_TAMPERING',
    description: 'Cambio de DNS privado',
  });

  // 7. Solicitud de código OTP antidesinstalación
  await deviceService.requestAntiUninstallCode({ deviceUuid: MATEO_UUID });

  // 8. Vinculación completada de un nuevo dispositivo protegido
  const pairing = await deviceService.generatePairingCode({
    userId: TUTOR_ID,
    childName: 'Sofía',
    personType: 'MENOR',
  });
  await deviceService.confirmPairing({
    pairingCode: pairing.pairingCode,
    deviceUuid: 'uuid-sofia-new-001',
    deviceName: 'Moto G Sofía',
    model: 'Moto G54',
    osVersion: 'Android 14',
  });

  // 9. Adulto protegido agrega sitio y app desde su dispositivo
  await blocklistService.addDeviceCustomDomain(ADULTO_DEVICE_UUID, {
    domain: 'casino-auto-agregado.com',
  });
  await blocklistService.addDeviceCustomApp(ADULTO_DEVICE_UUID, {
    appName: 'Twitch',
    packageName: 'tv.twitch.android.app',
  });

  // 10-12. Autoprotección del propio Responsable (sitio, app, 80% límite diario + deduplicación)
  await telemetryService.recordSelfBlockedEvent({
    userId: TUTOR_ID,
    attemptedDomain: 'apuestas-propias.bet',
    sourceListType: 'LOTBA',
    itemType: 'SITE',
  });
  await telemetryService.recordSelfBlockedEvent({
    userId: TUTOR_ID,
    attemptedDomain: 'Instagram',
    sourceListType: 'CUSTOM_APP',
    itemType: 'APP',
  });
  await telemetryService.recordSelfAppUsageSnapshot({
    userId: TUTOR_ID,
    dateKey: '2026-04-17',
    apps: [
      // < 80% -> no debe disparar
      { packageName: 'com.reddit.frontpage', appName: 'Reddit', usedMinutes: 30, dailyLimitMinutes: 60 },
      // >= 80% y < 100% -> debe disparar
      { packageName: 'com.instagram.android', appName: 'Instagram', usedMinutes: 50, dailyLimitMinutes: 60 },
      // >= 100% -> ya alcanzó el límite, no es aviso previo del 80%
      { packageName: 'com.zhiliaoapp.musically', appName: 'TikTok', usedMinutes: 60, dailyLimitMinutes: 60 },
    ],
  });
  // Repetido el mismo día no debe duplicar el push
  await telemetryService.recordSelfAppUsageSnapshot({
    userId: TUTOR_ID,
    dateKey: '2026-04-17',
    apps: [
      { packageName: 'com.instagram.android', appName: 'Instagram', usedMinutes: 54, dailyLimitMinutes: 60 },
    ],
  });

  await flush();

  // Validaciones globales: todos los pushes van al Responsable, sin emojis ni placeholders
  assert.ok(pushCalls.length >= 14, `se esperaban al menos 14 pushes, recibidos: ${pushCalls.length}`);
  for (const push of pushCalls) {
    assert.equal(push.userId, TUTOR_ID, `push ${push.data.type} debe ir únicamente al Responsable`);
    noEmoji(push.title);
    noEmoji(push.body);
    noPushPlaceholder(push.title);
    noPushPlaceholder(push.body);
  }

  // 1. Sitio LOTBA (Mateo)
  const lotbaEmail = emailCalls.find(
    (e) => e.subject === 'Se intentó acceder a un sitio no autorizado por LOTBA'
  );
  assert.ok(lotbaEmail, 'email LOTBA bloqueado no enviado');
  assert.ok(lotbaEmail!.html!.includes('Mateo (13 años)'));
  assert.ok(lotbaEmail!.html!.includes(LINK));
  noEmailPlaceholder(lotbaEmail!.html!);
  const lotbaPush = pushCalls.find((p) => p.data.type === 'lotba_blocked_site');
  assert.ok(lotbaPush, 'push LOTBA bloqueado no enviado');
  assert.ok(lotbaPush!.title.includes('Mateo (13 años)'));

  // 2. Sitio lista personalizada (Mateo y Adulto Test)
  const customPushes = pushCalls.filter((p) => p.data.type === 'custom_blocked_site');
  assert.ok(
    customPushes.some((p) => p.title.includes('Mateo (13 años)')),
    'push custom_blocked_site de Mateo no enviado'
  );
  assert.ok(
    customPushes.some((p) => p.title.includes('Adulto Test')),
    'push custom_blocked_site de Adulto Test no enviado'
  );

  // 3. App bloqueada (Mateo y Adulto Test)
  const appPushes = pushCalls.filter((p) => p.data.type === 'blocked_app_attempt');
  assert.ok(
    appPushes.some((p) => p.title.includes('TikTok') && p.title.includes('Mateo (13 años)')),
    'push blocked_app_attempt de Mateo no enviado'
  );
  assert.ok(
    appPushes.some((p) => p.title.includes('Instagram') && p.title.includes('Adulto Test')),
    'push blocked_app_attempt de Adulto Test no enviado'
  );

  // 4. Límite diario alcanzado (protegido) deduplicado
  const limitReachedPushes = pushCalls.filter(
    (p) => p.data.type === 'protected_time_limit_reached'
  );
  assert.equal(limitReachedPushes.length, 1, 'protected_time_limit_reached debe deduplicarse por día');
  assert.ok(limitReachedPushes[0].title.includes('TikTok'));
  assert.ok(limitReachedPushes[0].title.includes('Mateo (13 años)'));

  // 5. Desinstalación (sin duplicar security_alert genérico)
  const uninstallPush = pushCalls.find((p) => p.data.type === 'uninstall_attempt');
  assert.ok(uninstallPush, 'push uninstall_attempt no enviado');
  assert.ok(
    !pushCalls.some((p) => p.data.type === 'security_alert'),
    'no debe enviarse push genérico security_alert'
  );

  // 6. Permiso deshabilitado con etiqueta legible
  const permPush = pushCalls.find((p) => p.data.type === 'permission_disabled');
  assert.ok(permPush, 'push permission_disabled no enviado');
  assert.ok(permPush!.body.includes('Accesibilidad'));

  // 7. Alteración de protección (APP_FORCE_STOP y DNS_TAMPERING)
  const bypassPushes = pushCalls.filter((p) => p.data.type === 'security_bypass_attempt');
  assert.equal(bypassPushes.length, 2, 'APP_FORCE_STOP y DNS_TAMPERING deben disparar security_bypass_attempt');

  // 8. OTP antidesinstalación solicitado
  const otpPush = pushCalls.find((p) => p.data.type === 'anti_uninstall_otp_requested');
  assert.ok(otpPush, 'push anti_uninstall_otp_requested no enviado');
  assert.ok(otpPush!.body.includes('Mateo (13 años)'));

  // 9. Dispositivo vinculado
  const linkedPush = pushCalls.find((p) => p.data.type === 'device_linked');
  assert.ok(linkedPush, 'push device_linked no enviado');
  assert.ok(linkedPush!.title.includes('Sofía'));

  // 10. Adulto protegido agregó sitio y app
  const adultAddedPushes = pushCalls.filter((p) => p.data.type === 'adult_added_block');
  assert.equal(adultAddedPushes.length, 2, 'altas de sitio y app de Adulto Protegido deben notificar al Responsable');
  assert.ok(adultAddedPushes.some((p) => p.body.includes('casino-auto-agregado.com')));
  assert.ok(adultAddedPushes.some((p) => p.body.includes('Twitch')));

  // 11. Autoprotección del Responsable: sitio, app y 80% límite diario
  const selfSitePush = pushCalls.find((p) => p.data.type === 'self_protection_blocked_site');
  assert.ok(selfSitePush, 'push self_protection_blocked_site no enviado');
  assert.ok(selfSitePush!.title.includes('sitio bloqueado'));

  const selfAppPush = pushCalls.find((p) => p.data.type === 'self_protection_blocked_app');
  assert.ok(selfAppPush, 'push self_protection_blocked_app no enviado');
  assert.ok(selfAppPush!.title.includes('Instagram'));

  const selfLimitPushes = pushCalls.filter((p) => p.data.type === 'self_protection_time_limit');
  assert.equal(
    selfLimitPushes.length,
    1,
    'self_protection_time_limit debe enviarse una vez por día solo para la app en [80%, 100%)'
  );
  assert.ok(selfLimitPushes[0].title.includes('Instagram'));

  // Confirmar que ningún tipo legado self_care_* existe
  assert.ok(
    !pushCalls.some((p) => String(p.data.type || '').startsWith('self_care_')),
    'no deben emitirse pushes legados self_care_*'
  );
});
