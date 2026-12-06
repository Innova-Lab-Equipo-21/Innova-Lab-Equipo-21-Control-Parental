// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Teste automatizado de todos os 13 fluxos de e-mail
// Arquivo: tests/all-email-flows.test.ts
// Descrição: Aciona os serviços reais (authService, deviceService, telemetryService)
//            para validar que todos os 13 gatilhos disparam o e-mail correto sem
//            placeholders pendentes.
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
const telemetryMod = await import('../src/services/telemetry.service.js');
const emailMod = await import('../src/services/email.service.js');
const notificationMod = await import('../src/services/notification.service.js');

const { authService } = authMod;
const { deviceService } = deviceMod;
const { telemetryService } = telemetryMod;
const { emailService } = emailMod;
const { notificationService } = notificationMod;

const REAL_TARGET_EMAIL = process.env.SEND_REAL_EMAIL_TO?.trim() || '';
const TARGET_EMAIL = REAL_TARGET_EMAIL || 'teste-fluxos@baprotege.gob.ar';
const DISPLAY_NAME = 'Ricardo Bezerra';
const MINOR_NAME = 'Mateo (13 años)';
const MINOR_DEVICE_UUID = 'uuid-email-flow-minor-001';
const ADULT_DEVICE_UUID = 'uuid-email-flow-adult-001';
const TEST_USER_UID = 'usr-email-flow-001';

const PLACEHOLDER_REGEX = /%[A-Z_]+%/;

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
      `[${String(entry.index).padStart(2, '0')}/13] ${res.success ? 'OK' : 'FAIL'} (${res.provider ?? 'n/a'}) -> ${to} | ${subject}${res.error ? ` | ${res.error}` : ''}`,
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
) {
  assert.ok(entry, `[${label}] e-mail não foi disparado`);
  assert.strictEqual(entry.to, TARGET_EMAIL, `[${label}] destinatário incorreto`);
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

test('todos os 13 gatilhos de e-mail disparam corretamente pelos serviços (auth, device, telemetry)', async () => {
  capturedEmails.length = 0;

  // 1. Boas-vindas (authService.register)
  const registered = await authService.register({
    email: TARGET_EMAIL,
    password: 'Password123!',
    fullName: DISPLAY_NAME,
  });
  const userId = registered.user.id;
  assert.strictEqual(userId, TEST_USER_UID);

  // 2. Redefinição de senha (authService.recoverPassword)
  await authService.recoverPassword(TARGET_EMAIL);

  // 3. Dispositivo vinculado (deviceService.generatePairingCode + confirmPairing)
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

  // 4. Código OTP anti-desinstalação (deviceService.requestAntiUninstallCode)
  const otpResult = await deviceService.requestAntiUninstallCode({
    deviceUuid: MINOR_DEVICE_UUID,
  });
  assert.ok(otpResult.code && /^\d{6}$/.test(otpResult.code), 'OTP de 6 dígitos esperado');

  // 5. Site bloqueado LOTBA (telemetryService.recordBlockedEvent)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    attemptedDomain: 'apuestas-online-ilegal.bet',
    sourceListType: 'LOTBA',
    itemType: 'SITE',
  });

  // 6. Site bloqueado lista personalizada (telemetryService.recordBlockedEvent)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    attemptedDomain: 'juegos-violentos-online.com',
    sourceListType: 'CUSTOM',
    itemType: 'SITE',
  });

  // 7. App bloqueado (telemetryService.recordBlockedEvent)
  await telemetryService.recordBlockedEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    attemptedDomain: 'TikTok',
    sourceListType: 'CUSTOM',
    itemType: 'APP',
  });

  // 8. Permissão desativada (telemetryService.processHeartbeat: todas ativas -> VPN e Accesibilidad revogadas)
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

  // 9. Tentativa de desinstalação (telemetryService.recordSecurityEvent)
  await telemetryService.recordSecurityEvent({
    deviceUuid: MINOR_DEVICE_UUID,
    eventType: 'UNINSTALL_ATTEMPT',
    description: 'Intento de desinstalación detectado no dispositivo de teste',
  });

  // Registra dispositivo adulto vinculado ao mesmo usuário para os 4 fluxos de autoproteção / adulto protegido
  mockDb.devices.push({
    id: 'dev-email-flow-adult-001',
    userId,
    deviceUuid: ADULT_DEVICE_UUID,
    deviceName: 'Celular Adulto',
    childName: DISPLAY_NAME,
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

  // 10. Autoproteção — lembrete de site bloqueado
  await telemetryService.recordBlockedEvent({
    deviceUuid: ADULT_DEVICE_UUID,
    attemptedDomain: 'casino-online-prohibido.com',
    sourceListType: 'CUSTOM',
    itemType: 'SITE',
  });

  // 11. Autoproteção — limite de tempo em app
  await telemetryService.recordBlockedEvent({
    deviceUuid: ADULT_DEVICE_UUID,
    attemptedDomain: 'Instagram',
    sourceListType: 'CUSTOM',
    itemType: 'APP',
  });

  // 12. Adulto protegido — lembrete de site bloqueado
  await telemetryService.recordBlockedEvent({
    deviceUuid: ADULT_DEVICE_UUID,
    attemptedDomain: 'apuestas-deportivas.bet',
    sourceListType: 'ADULTO_PROTEGIDO',
    itemType: 'SITE',
  });

  // 13. Adulto protegido — limite de tempo em app
  await telemetryService.recordBlockedEvent({
    deviceUuid: ADULT_DEVICE_UUID,
    attemptedDomain: 'YouTube',
    sourceListType: 'ADULTO_PROTEGIDO_APP',
    itemType: 'APP',
  });

  await waitForAllEmails(13);

  assert.strictEqual(
    capturedEmails.length,
    13,
    `Esperados exatamente 13 e-mails disparados, recebidos ${capturedEmails.length}`,
  );

  // Validação individual dos 13 casos
  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Te damos la bienvenida a BA Protege +'),
    '1. Boas-vindas',
    'Te damos la bienvenida a BA Protege +',
    [DISPLAY_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Restablecé tu contraseña de BA Protege +'),
    '2. Redefinição de senha',
    'Restablecé tu contraseña de BA Protege +',
    [DISPLAY_NAME, 'https://baprotegemas.netlify.app/reset-password'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === `¡Listo! Ya vinculaste el dispositivo de ${MINOR_NAME}`),
    '3. Dispositivo vinculado',
    `¡Listo! Ya vinculaste el dispositivo de ${MINOR_NAME}`,
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Código para desactivar la protección en BA Protege +'),
    '4. Código OTP anti-desinstalação',
    'Código para desactivar la protección en BA Protege +',
    [DISPLAY_NAME, otpResult.code!, 'baprotege://actividad'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó acceder a un sitio no autorizado por LOTBA'),
    '5. Site bloqueado LOTBA',
    'Se intentó acceder a un sitio no autorizado por LOTBA',
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó acceder a un sitio de la lista personalizada'),
    '6. Site lista personalizada',
    'Se intentó acceder a un sitio de la lista personalizada',
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó utilizar una app bloqueada'),
    '7. App bloqueado',
    'Se intentó utilizar una app bloqueada',
    [DISPLAY_NAME, MINOR_NAME, 'TikTok', 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se desactivó un permiso'),
    '8. Permissão desativada',
    'Se desactivó un permiso',
    [DISPLAY_NAME, MINOR_NAME, 'VPN, Accesibilidad', 'https://baprotegemas.netlify.app/settings'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Se intentó desinstalar la app'),
    '9. Tentativa de desinstalação',
    'Se intentó desinstalar la app',
    [DISPLAY_NAME, MINOR_NAME, 'baprotege://activity'],
  );

  assertValidEmail(
    capturedEmails.find(
      (e) =>
        e.subject === 'Recordá que bloqueaste este sitio para tu bienestar' &&
        e.html?.includes('casino-online-prohibido.com'),
    ),
    '10. Autoproteção — site bloqueado',
    'Recordá que bloqueaste este sitio para tu bienestar',
    [DISPLAY_NAME, 'casino-online-prohibido.com', 'Queríamos recordarte que intentaste entrar a', 'baprotege://sites-and-apps'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Estás por superar el tiempo límite en Instagram'),
    '11. Autoproteção — limite de app',
    'Estás por superar el tiempo límite en Instagram',
    [DISPLAY_NAME, 'Instagram', 'baprotege://limits'],
  );

  assertValidEmail(
    capturedEmails.find(
      (e) =>
        e.subject === 'Recordá que bloqueaste este sitio para tu bienestar' &&
        e.html?.includes('apuestas-deportivas.bet'),
    ),
    '12. Adulto protegido — site bloqueado',
    'Recordá que bloqueaste este sitio para tu bienestar',
    [DISPLAY_NAME, 'apuestas-deportivas.bet', 'Notamos que intentaste entrar a', 'baprotege://sites-and-apps'],
  );

  assertValidEmail(
    capturedEmails.find((e) => e.subject === 'Estás por alcanzar el límite de tiempo en YouTube'),
    '13. Adulto protegido — limite de app',
    'Estás por alcanzar el límite de tiempo en YouTube',
    [DISPLAY_NAME, 'YouTube', 'baprotege://activity'],
  );
});
