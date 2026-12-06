// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Teste automatizado de todos os 17 fluxos de e-mail
// Arquivo: tests/all-email-flows.test.ts
// Descrição: Aciona os serviços reais (authService, deviceService, blocklistService,
//            telemetryService) para validar que todos os 17 templates (+ cadastro
//            Google pela primeira vez) disparam o e-mail correto exclusivamente
//            para o Responsable, sem placeholders pendentes nem entidades HTML cruas.
//            Por padrão (CI / `npm test`), intercepta o envio SMTP sem disparar
//            e-mails externos. Para testar entrega real via SMTP/Brevo, execute com:
//              SEND_REAL_EMAIL_TO=destino@exemplo.com npx tsx --test tests/all-email-flows.test.ts
// ==============================================================================

process.env.USE_MOCK_DATA = 'true';

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mockDb } from '../src/config/mock-database.js';
import { auth as firebaseAuth } from '../src/config/firebase.js';

const authMod = await import('../src/services/auth.service.js');
const deviceMod = await import('../src/services/device.service.js');
const blocklistMod = await import('../src/services/blocklist.service.js');
const telemetryMod = await import('../src/services/telemetry.service.js');
const telemetryNotifMod = await import('../src/services/telemetry/telemetryNotifications.service.js');
const emailMod = await import('../src/services/email.service.js');
const notificationMod = await import('../src/services/notification.service.js');

const { authService } = authMod;
const { deviceService } = deviceMod;
const { blocklistService } = blocklistMod;
const { telemetryService } = telemetryMod;
const { resetTimeLimitAlertDeduplication } = telemetryNotifMod;
const { emailService } = emailMod;
const { notificationService } = notificationMod;

const REAL_TARGET_EMAIL = process.env.SEND_REAL_EMAIL_TO?.trim() || '';
const TARGET_EMAIL = REAL_TARGET_EMAIL || 'teste-fluxos@baprotege.gob.ar';
const GOOGLE_NEW_EMAIL = REAL_TARGET_EMAIL || 'google-nuevo@baprotege.gob.ar';
const DISPLAY_NAME = 'Ricardo Bezerra';
const MINOR_NAME = 'Mateo (13 años)';
const ADULT_NAME = 'Martín (Adulto)';
const MINOR_DEVICE_UUID = 'uuid-email-flow-minor-001';
const ADULT_DEVICE_UUID = 'uuid-email-flow-adult-001';
const TEST_USER_UID = 'usr-email-flow-001';

const PLACEHOLDER_REGEX = /%[A-Z_]+%/;
const RAW_HTML_ENTITY_REGEX = /&(zwnj|middot|nbsp|amp|lt|gt|quot|apos|#39);/i;
const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

interface CapturedEmail {
  index: number;
  to: string;
  subject: string;
  text: string;
  html?: string;
  result?: { success: boolean; provider?: string; error?: string };
}

const capturedEmails: CapturedEmail[] = [];
const originalSendEmail = emailService.sendEmail.bind(emailService);
const originalSendToUser = notificationService.sendToUser.bind(notificationService);
const originalCreateUser = (firebaseAuth as any).createUser;
const originalGetAuthToken = (authService as any).getAuthToken;

let sendQueue: Promise<unknown> = Promise.resolve();
const pendingPromises: Promise<unknown>[] = [];

(emailService as any).sendEmail = (
  to: string,
  subject: string,
  text: string,
  html?: string,
) => {
  const entry: CapturedEmail = {
    index: capturedEmails.length + 1,
    to,
    subject,
    text,
    html,
  };
  capturedEmails.push(entry);

  if (!REAL_TARGET_EMAIL) {
    entry.result = { success: true, provider: 'mock' };
    return Promise.resolve(entry.result);
  }

  // Serializa envios reais para evitar limite de conexões simultâneas do Gmail SMTP
  const job = sendQueue.then(async () => {
    const res = await originalSendEmail(to, subject, text, html);
    entry.result = res;
    console.log(
      `[${String(entry.index).padStart(2, '0')}/18] ${res.success ? 'OK' : 'FAIL'} (${res.provider ?? 'n/a'}) -> ${to} | ${subject}${res.error ? ` | ${res.error}` : ''}`,
    );
    return res;
  });
  sendQueue = job.catch(() => {});
  pendingPromises.push(job);
  return job;
};

// Evita chamadas reais ao FCM durante o teste dos fluxos de e-mail
(notificationService as any).sendToUser = async () => ({ success: true, results: [] });

// Evita criar usuário real no Firebase Auth durante authService.register
(firebaseAuth as any).createUser = async (payload: { email: string; displayName?: string }) => ({
  uid: TEST_USER_UID,
  email: payload.email,
  displayName: payload.displayName,
});
(authService as any).getAuthToken = async () => ({
  idToken: 'mock-id-token-email-flow',
  refreshToken: 'mock-refresh-token-email-flow',
  expiresIn: '3600',
});

after(() => {
  (emailService as any).sendEmail = originalSendEmail;
  (notificationService as any).sendToUser = originalSendToUser;
  (firebaseAuth as any).createUser = originalCreateUser;
  (authService as any).getAuthToken = originalGetAuthToken;
});

async function waitForAllEmails(expectedCount: number, timeoutMs = 60_000) {
  const start = Date.now();
  while (capturedEmails.length < expectedCount && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 25));
  }
  await Promise.all(pendingPromises);
}

function assertValidEmail(
  entry: CapturedEmail | undefined,
  label: string,
  expectedSubject: string,
  expectedSnippets: string[],
  expectedTo: string = TARGET_EMAIL,
) {
  assert.ok(entry, `[${label}] e-mail não foi disparado`);
  assert.strictEqual(entry.to, expectedTo, `[${label}] destinatário incorreto`);
  assert.strictEqual(entry.subject, expectedSubject, `[${label}] assunto incorreto`);
  assert.ok(entry.html && entry.html.length > 0, `[${label}] HTML vazio`);
  assert.ok(entry.text && entry.text.length > 0, `[${label}] texto plano vazio`);
  assert.ok(
    !PLACEHOLDER_REGEX.test(entry.html!),
    `[${label}] HTML contém placeholder não substituído: ${entry.html!.match(PLACEHOLDER_REGEX)?.[0]}`,
  );
  assert.ok(
    !PLACEHOLDER_REGEX.test(entry.subject),
    `[${label}] assunto contém placeholder não substituído`,
  );
  assert.ok(
    !RAW_HTML_ENTITY_REGEX.test(entry.text),
    `[${label}] texto plano contém entidade HTML crua: ${entry.text.match(RAW_HTML_ENTITY_REGEX)?.[0]}`,
  );
  assert.ok(
    !EMOJI_REGEX.test(entry.subject) && !EMOJI_REGEX.test(entry.text),
    `[${label}] e-mail não deve conter emojis`,
  );
  for (const snippet of expectedSnippets) {
    assert.ok(
      entry.html!.includes(snippet),
      `[${label}] HTML deveria conter "${snippet}"`,
    );
  }
  assert.strictEqual(
    entry.result?.success,
    true,
    `[${label}] envio falhou: ${entry.result?.error ?? 'erro desconhecido'}`,
  );
}

test('todos os 17 templates de e-mail (+ boas-vindas no Google Login) disparam corretamente pelos serviços', async () => {
  capturedEmails.length = 0;
  resetTimeLimitAlertDeduplication();

  // 1. Boas-vindas por cadastro tradicional (authService.register)
  const registered = await authService.register({
    email: TARGET_EMAIL,
    password: 'Password123!',
    fullName: DISPLAY_NAME,
  });
  const userId = registered.user.id;
  assert.strictEqual(userId, TEST_USER_UID);

  // 2. Boas-vindas no primeiro cadastro com Google Sign-In (e não reenviar no segundo login)
  if (!REAL_TARGET_EMAIL) {
    await authService.googleLogin({
      email: GOOGLE_NEW_EMAIL,
      fullName: 'Lucía Google',
    });
    await authService.googleLogin({
      email: GOOGLE_NEW_EMAIL,
      fullName: 'Lucía Google',
    });
  }

  // 3. Redefinição de senha (authService.recoverPassword)
  await authService.recoverPassword(TARGET_EMAIL);

  // 4. Dispositivo vinculado (deviceService.generatePairingCode + confirmPairing)
  const pairing = await deviceService.generatePairingCode({
    userId,
    childName: MINOR_NAME,
    personType: 'MENOR',
  });
  await deviceService.confirmPairing({
    pairingCode: pairing.pairingCode,
    deviceUuid: MINOR_DEVICE_UUID,
    deviceName: 'Samsung Galaxy Mateo',
  });

  // 5. Código OTP anti-desinstalação (deviceService.requestAntiUninstallCode)
  const otpResult = await deviceService.requestAntiUninstallCode({
    deviceUuid: MINOR_DEVICE_UUID,
  });
  assert.ok(otpResult.code && /^\d{6}$/.test(otpResult.code), 'OTP de 6 dígitos esperado');

  // 6. Site bloqueado LOTBA (telemetryService.recordBlockedEvent)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    attemptedDomain: 'apuestas-online-ilegal.bet',
    sourceListType: 'LOTBA',
    itemType: 'SITE',
  });

  // 7. Site bloqueado lista personalizada (telemetryService.recordBlockedEvent)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    attemptedDomain: 'juegos-violentos-online.com',
    sourceListType: 'CUSTOM',
    itemType: 'SITE',
  });

  // 8. App bloqueado (telemetryService.recordBlockedEvent)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    attemptedDomain: 'TikTok',
    sourceListType: 'CUSTOM',
    itemType: 'APP',
  });

  // 9. Protegido atingiu limite de tempo em app (telemetryService.recordAppUsageSnapshot >= 100%)
  await telemetryService.recordAppUsageSnapshot({
    deviceUuid: MINOR_DEVICE_UUID,
    dateKey: '2026-04-17',
    apps: [
      {
        packageName: 'com.google.android.youtube',
        appName: 'YouTube',
        usedMinutes: 60,
        dailyLimitMinutes: 60,
      },
    ],
  });

  // 10. Permissão desativada (telemetryService.processHeartbeat: todas ativas -> VPN e Accesibilidad revogadas)
  await telemetryService.processHeartbeat({
    deviceUuid: MINOR_DEVICE_UUID,
    vpnActive: true,
    permissionsOk: true,
    blocklistVersion: 1,
    permissions: {
      vpn: true,
      accessibility: true,
      notifications: true,
      batteryOptimization: true,
      location: true,
      usageStats: true,
    },
  });
  await telemetryService.processHeartbeat({
    deviceUuid: MINOR_DEVICE_UUID,
    vpnActive: false,
    permissionsOk: false,
    blocklistVersion: 1,
    permissions: {
      vpn: false,
      accessibility: false,
      notifications: true,
      batteryOptimization: true,
      location: true,
      usageStats: true,
    },
  });

  // 11. Tentativa de desinstalação (telemetryService.recordSecurityEvent UNINSTALL_ATTEMPT)
  await telemetryService.recordSecurityEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    eventType: 'UNINSTALL_ATTEMPT',
    description: 'Intento de desinstalación detectado no dispositivo de teste',
  });

  // 12. Tentativa de evasão de proteção (telemetryService.recordSecurityEvent DNS_TAMPERING)
  await telemetryService.recordSecurityEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    eventType: 'DNS_TAMPERING',
    description: 'Manipulación de DNS detectada',
  });

  // Registra dispositivo Adulto Protegido vinculado ao mesmo usuário
  mockDb.devices.push({
    id: 'dev-email-flow-adult-001',
    userId,
    deviceUuid: ADULT_DEVICE_UUID,
    deviceName: 'Celular Adulto',
    childName: ADULT_NAME,
    personType: 'ADULTO',
    model: 'Pixel 8',
    osVersion: 'Android 14',
    appVersion: '1.0.0',
    isActive: true,
    lastSeenAt: new Date(),
    createdAt: new Date(),
    status: {
      effectiveStatus: 'ACTIVE',
      vpnActive: true,
      permissionsOk: true,
      permissionsDetail: null,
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

  // 13. Adulto Protegido adicionou novo bloqueio (blocklistService.addDeviceCustomDomain)
  await blocklistService.addDeviceCustomDomain(ADULT_DEVICE_UUID, {
    domain: 'apuestas-deportivas.bet',
    category: 'Apuestas',
  });

  // 14. Autoproteção — lembrete de site bloqueado (próprio Responsable)
  await telemetryService.recordSelfBlockedEvent({
    userId,
    attemptedDomain: 'casino-online-prohibido.com',
    sourceListType: 'CUSTOM',
    itemType: 'SITE',
  });

  // 15. Autoproteção — lembrete de app bloqueado (próprio Responsable)
  await telemetryService.recordSelfBlockedEvent({
    userId,
    attemptedDomain: 'Bet365',
    sourceListType: 'CUSTOM',
    itemType: 'APP',
  });

  // 16. Autoproteção — limite de tempo em app (próprio Responsable, >= 80% e < 100%)
  await telemetryService.recordSelfAppUsageSnapshot({
    userId,
    dateKey: '2026-04-17',
    apps: [
      {
        packageName: 'com.instagram.android',
        appName: 'Instagram',
        usedMinutes: 50,
        dailyLimitMinutes: 60,
      },
    ],
  });

  // 17. Dispositivo desvinculado (deviceService.deleteDevice)
  await deviceService.deleteDevice(userId, MINOR_DEVICE_UUID);

  // 18. Conta eliminada (authService.deleteAccount) — sempre por último
  await authService.deleteAccount(userId);

  const expectedCount = REAL_TARGET_EMAIL ? 17 : 18;
  await waitForAllEmails(expectedCount);

  assert.strictEqual(
    capturedEmails.length,
    expectedCount,
    `Esperados exatamente ${expectedCount} e-mails disparados, recebidos ${capturedEmails.length}`,
  );

  // Validação individual dos casos
  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Te damos la bienvenida a BA Protege +' && e.to === TARGET_EMAIL),
    '1. Boas-vindas (registro)',
    'Te damos la bienvenida a BA Protege +',
    [DISPLAY_NAME, 'baprotege://activity'],
  );

  if (!REAL_TARGET_EMAIL) {
    const googleWelcomeEmails = capturedEmails.filter(
      (e) => e.subject === 'Te damos la bienvenida a BA Protege +' && e.to === GOOGLE_NEW_EMAIL,
    );
    assert.strictEqual(googleWelcomeEmails.length, 1, 'Google Login deve enviar boas-vindas apenas no 1º acesso');
    assertValidEmail(
      googleWelcomeEmails[0],
      '2. Boas-vindas (Google Sign-In)',
      'Te damos la bienvenida a BA Protege +',
      ['Lucía Google', 'baprotege://activity'],
      GOOGLE_NEW_EMAIL,
    );
  }

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Restablecé tu contraseña de BA Protege +'),
    '3. Redefinição de senha',
    'Restablecé tu contraseña de BA Protege +',
    [DISPLAY_NAME, 'https://baprotegemas.netlify.app/reset-password'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === `¡Listo! Ya vinculaste el dispositivo de ${MINOR_NAME}`),
    '4. Dispositivo vinculado',
    `¡Listo! Ya vinculaste el dispositivo de ${MINOR_NAME}`,
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Código para desactivar la protección en BA Protege +'),
    '5. Código OTP anti-desinstalação',
    'Código para desactivar la protección en BA Protege +',
    [DISPLAY_NAME, otpResult.code!, 'baprotege://actividad'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó acceder a un sitio no autorizado por LOTBA'),
    '6. Site bloqueado LOTBA',
    'Se intentó acceder a un sitio no autorizado por LOTBA',
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó acceder a un sitio de la lista personalizada'),
    '7. Site lista personalizada',
    'Se intentó acceder a un sitio de la lista personalizada',
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó utilizar una app bloqueada'),
    '8. App bloqueado',
    'Se intentó utilizar una app bloqueada',
    [DISPLAY_NAME, MINOR_NAME, 'TikTok', 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === `${MINOR_NAME} alcanzó el límite en YouTube`),
    '9. Protegido atingiu limite de tempo',
    `${MINOR_NAME} alcanzó el límite en YouTube`,
    [DISPLAY_NAME, MINOR_NAME, 'YouTube', 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se desactivó un permiso'),
    '10. Permissão desativada',
    'Se desactivó un permiso',
    [DISPLAY_NAME, MINOR_NAME, 'VPN, Accesibilidad', 'baprotege://dispositivos'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó desinstalar la app'),
    '11. Tentativa de desinstalação',
    'Se intentó desinstalar la app',
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === `Revisá la protección de ${MINOR_NAME}`),
    '12. Tentativa de evasão de proteção (DNS/Force stop)',
    `Revisá la protección de ${MINOR_NAME}`,
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === `${ADULT_NAME} sumó un bloqueo a su lista`),
    '13. Adulto Protegido somou bloqueio',
    `${ADULT_NAME} sumó un bloqueo a su lista`,
    [DISPLAY_NAME, ADULT_NAME, 'apuestas-deportivas.bet', 'baprotege://sites-and-apps'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Recordá que bloqueaste este sitio para tu bienestar'),
    '14. Autoproteção — site bloqueado',
    'Recordá que bloqueaste este sitio para tu bienestar',
    [DISPLAY_NAME, 'casino-online-prohibido.com', 'baprotege://sites-and-apps'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Recordá que bloqueaste Bet365 para tu bienestar'),
    '15. Autoproteção — app bloqueado',
    'Recordá que bloqueaste Bet365 para tu bienestar',
    [DISPLAY_NAME, 'Bet365', 'baprotege://sites-and-apps'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Estás por superar el tiempo límite en Instagram'),
    '16. Autoproteção — limite de app',
    'Estás por superar el tiempo límite en Instagram',
    [DISPLAY_NAME, 'Instagram', 'baprotege://limits'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === `Desvinculaste el dispositivo de ${MINOR_NAME}`),
    '17. Dispositivo desvinculado',
    `Desvinculaste el dispositivo de ${MINOR_NAME}`,
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://dispositivos'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Eliminaste tu cuenta de BA Protege +'),
    '18. Conta eliminada',
    'Eliminaste tu cuenta de BA Protege +',
    [DISPLAY_NAME, 'https://baprotegemas.netlify.app/'],
  );
});
