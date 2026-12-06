import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getWelcomeEmail,
  getPasswordResetEmail,
  getAccountDeletedEmail,
  getDeviceLinkedEmail,
  getDeviceUnlinkedEmail,
  getAntiUninstallOtpEmail,
  getBlockedSiteAlertEmail,
  getCustomBlockedSiteAlertEmail,
  getBlockedAppAlertEmail,
  getProtectedTimeLimitReachedEmail,
  getPermissionDisabledAlertEmail,
  getUninstallAttemptAlertEmail,
  getSecurityBypassAlertEmail,
  getAdultAddedBlockEmail,
  getSelfProtectionSiteReminderEmail,
  getSelfProtectionAppReminderEmail,
  getSelfProtectionAppLimitEmail,
} from '../src/templates/emails/index.js';

const DISPLAY_NAME = 'Carlos Gutiérrez';
const PROTECTED_NAME = 'Mateo (13 años)';
const APP_NAME = 'Juegos Violentos';
const SITE_NAME = 'apuestas-online-ilegal.bet';
const ITEM_NAME = 'casino-online.bet';
const PERMISSION_NAME = 'VPN, Accesibilidad';
const LINK = 'https://baprotegemas.netlify.app/activity';

const PLACEHOLDER = /%[A-Z_]+%/;
const RAW_HTML_ENTITY = /&(zwnj|middot|nbsp|amp|lt|gt|quot|apos|#39);/i;
const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

function checkTemplate(
  tpl: { subject: string; html: string; text: string },
  expectedSubject: string,
  contains: string[],
) {
  assert.strictEqual(tpl.subject, expectedSubject);
  assert.ok(!PLACEHOLDER.test(tpl.html), 'html no debe contener placeholders sin reemplazar');
  assert.ok(!PLACEHOLDER.test(tpl.subject), 'subject no debe contener placeholders sin reemplazar');
  assert.ok(!PLACEHOLDER.test(tpl.text), 'text no debe contener placeholders sin reemplazar');
  assert.ok(!RAW_HTML_ENTITY.test(tpl.text), `text no debe contener entidades HTML crudas: ${tpl.text.match(RAW_HTML_ENTITY)?.[0]}`);
  assert.ok(!EMOJI_REGEX.test(tpl.subject), `subject no debe contener emojis: ${tpl.subject}`);
  assert.ok(!EMOJI_REGEX.test(tpl.html), 'html no debe contener emojis');
  assert.ok(!EMOJI_REGEX.test(tpl.text), 'text no debe contener emojis');
  assert.ok(tpl.html.includes(LINK), 'html debe incluir el link');
  for (const c of contains) {
    assert.ok(tpl.html.includes(c), `html debe incluir "${c}"`);
  }
}

test('inventario de plantillas HTML contiene exactamente 17 templates del Responsable y ninguno legado', () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const templatesDir = path.resolve(testDir, '../src/templates/emails');
  const htmlFiles = fs
    .readdirSync(templatesDir)
    .filter((f) => f.endsWith('.html'))
    .sort();

  assert.strictEqual(htmlFiles.length, 17, `Esperados 17 archivos HTML, encontrados ${htmlFiles.length}: ${htmlFiles.join(', ')}`);
  assert.ok(!htmlFiles.includes('email-adult-protected-site-reminder.html'), 'Plantilla legada de sitio para adulto protegido debe estar eliminada');
  assert.ok(!htmlFiles.includes('email-adult-protected-app-limit.html'), 'Plantilla legada de límite para adulto protegido debe estar eliminada');
});

test('1. getWelcomeEmail renderiza nombre y link sin placeholders', () => {
  const tpl = getWelcomeEmail({ displayName: DISPLAY_NAME, link: LINK });
  checkTemplate(tpl, 'Te damos la bienvenida a BA Protege +', [DISPLAY_NAME, LINK]);
});

test('2. getPasswordResetEmail incluye nombre y link de restablecimiento', () => {
  const tpl = getPasswordResetEmail({ displayName: DISPLAY_NAME, link: LINK });
  checkTemplate(tpl, 'Restablecé tu contraseña de BA Protege +', [DISPLAY_NAME, LINK]);
});

test('3. getAccountDeletedEmail renderiza nombre y link de confirmación de baja', () => {
  const tpl = getAccountDeletedEmail({ displayName: DISPLAY_NAME, link: LINK });
  checkTemplate(tpl, 'Eliminaste tu cuenta de BA Protege +', [DISPLAY_NAME, LINK]);
});

test('4. getDeviceLinkedEmail renderiza nombre, protegido y link', () => {
  const tpl = getDeviceLinkedEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, link: LINK });
  checkTemplate(tpl, `¡Listo! Ya vinculaste el dispositivo de ${PROTECTED_NAME}`, [DISPLAY_NAME, PROTECTED_NAME, LINK]);
});

test('5. getDeviceUnlinkedEmail renderiza nombre, protegido y link', () => {
  const tpl = getDeviceUnlinkedEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, link: LINK });
  checkTemplate(tpl, `Desvinculaste el dispositivo de ${PROTECTED_NAME}`, [DISPLAY_NAME, PROTECTED_NAME, LINK]);
});

test('6. getAntiUninstallOtpEmail renderiza nombre, protegido, código OTP y link', () => {
  const code = '482913';
  const tpl = getAntiUninstallOtpEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, code, link: LINK });
  checkTemplate(tpl, 'Código para desactivar la protección en BA Protege +', [DISPLAY_NAME, PROTECTED_NAME, code, LINK]);
});

test('7. getBlockedSiteAlertEmail renderiza nombre, protegido y link', () => {
  const tpl = getBlockedSiteAlertEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, link: LINK });
  checkTemplate(tpl, 'Se intentó acceder a un sitio no autorizado por LOTBA', [DISPLAY_NAME, PROTECTED_NAME, LINK]);
});

test('8. getCustomBlockedSiteAlertEmail renderiza nombre, protegido y link', () => {
  const tpl = getCustomBlockedSiteAlertEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, link: LINK });
  checkTemplate(tpl, 'Se intentó acceder a un sitio de la lista personalizada', [DISPLAY_NAME, PROTECTED_NAME, LINK]);
});

test('9. getBlockedAppAlertEmail usa BLOCKED_APP_NAME y no deja placeholders', () => {
  const tpl = getBlockedAppAlertEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, appName: APP_NAME, link: LINK });
  checkTemplate(tpl, 'Se intentó utilizar una app bloqueada', [DISPLAY_NAME, PROTECTED_NAME, APP_NAME, LINK]);
});

test('10. getProtectedTimeLimitReachedEmail renderiza protegido, app y link', () => {
  const tpl = getProtectedTimeLimitReachedEmail({
    displayName: DISPLAY_NAME,
    protectedName: PROTECTED_NAME,
    appName: APP_NAME,
    link: LINK,
  });
  checkTemplate(tpl, `${PROTECTED_NAME} alcanzó el límite en ${APP_NAME}`, [DISPLAY_NAME, PROTECTED_NAME, APP_NAME, LINK]);
});

test('11. getPermissionDisabledAlertEmail renderiza permiso y link', () => {
  const tpl = getPermissionDisabledAlertEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, permissionName: PERMISSION_NAME, link: LINK });
  checkTemplate(tpl, 'Se desactivó un permiso', [DISPLAY_NAME, PROTECTED_NAME, PERMISSION_NAME, LINK]);
});

test('12. getUninstallAttemptAlertEmail renderiza protegido y link', () => {
  const tpl = getUninstallAttemptAlertEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, link: LINK });
  checkTemplate(tpl, 'Se intentó desinstalar la app', [DISPLAY_NAME, PROTECTED_NAME, LINK]);
});

test('13. getSecurityBypassAlertEmail renderiza protegido y link', () => {
  const tpl = getSecurityBypassAlertEmail({ displayName: DISPLAY_NAME, protectedName: PROTECTED_NAME, link: LINK });
  checkTemplate(tpl, `Revisá la protección de ${PROTECTED_NAME}`, [DISPLAY_NAME, PROTECTED_NAME, LINK]);
});

test('14. getAdultAddedBlockEmail renderiza protegido, ítem y link', () => {
  const tpl = getAdultAddedBlockEmail({
    displayName: DISPLAY_NAME,
    protectedName: PROTECTED_NAME,
    itemName: ITEM_NAME,
    link: LINK,
  });
  checkTemplate(tpl, `${PROTECTED_NAME} sumó un bloqueo a su lista`, [DISPLAY_NAME, PROTECTED_NAME, ITEM_NAME, LINK]);
});

test('15. getSelfProtectionSiteReminderEmail renderiza nombre, sitio y link', () => {
  const tpl = getSelfProtectionSiteReminderEmail({ displayName: DISPLAY_NAME, siteName: SITE_NAME, link: LINK });
  checkTemplate(tpl, 'Recordá que bloqueaste este sitio para tu bienestar', [DISPLAY_NAME, SITE_NAME, LINK]);
});

test('16. getSelfProtectionAppReminderEmail renderiza nombre, app y link', () => {
  const tpl = getSelfProtectionAppReminderEmail({ displayName: DISPLAY_NAME, appName: APP_NAME, link: LINK });
  checkTemplate(tpl, `Recordá que bloqueaste ${APP_NAME} para tu bienestar`, [DISPLAY_NAME, APP_NAME, LINK]);
});

test('17. getSelfProtectionAppLimitEmail usa LIMITED_APP_NAME y no deja placeholders', () => {
  const tpl = getSelfProtectionAppLimitEmail({ displayName: DISPLAY_NAME, appName: APP_NAME, link: LINK });
  checkTemplate(tpl, `Estás por superar el tiempo límite en ${APP_NAME}`, [DISPLAY_NAME, APP_NAME, LINK]);
});
