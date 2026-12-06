import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';

const EMAIL_TEMPLATES_DIR = path.dirname(fileURLToPath(import.meta.url));

export interface EmailTemplateData {
  subject: string;
  html: string;
  text: string;
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<p[^>]*>/gi, '\n\n')
    .replace(/<\/p>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&zwnj;/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&middot;/gi, '·')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadEmailTemplate(
  templateName: string,
  variables: Record<string, string> = {},
): EmailTemplateData {
  const candidatePaths = [
    path.join(EMAIL_TEMPLATES_DIR, `${templateName}.html`),
    path.resolve(EMAIL_TEMPLATES_DIR, '../../src/templates/emails', `${templateName}.html`),
    path.resolve(process.cwd(), 'src/templates/emails', `${templateName}.html`),
    path.resolve(process.cwd(), 'backend/src/templates/emails', `${templateName}.html`),
  ];

  const templatePath = candidatePaths.find((p) => fs.existsSync(p));

  if (!templatePath) {
    throw new Error(`Email template not found: ${templateName}`);
  }

  let html = fs.readFileSync(templatePath, 'utf-8');

  // Replace %VARIABLE% syntax
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`%${key.toUpperCase()}%`, 'g');
    html = html.replace(regex, value);
  }

  // Extract subject from title tag or use default
  const subjectMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const subject = subjectMatch ? subjectMatch[1] : 'BA Protege+';

  // Also replace in subject
  let finalSubject = subject;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`%${key.toUpperCase()}%`, 'g');
    finalSubject = finalSubject.replace(regex, value);
  }

  const text = htmlToText(html);

  return {
    subject: finalSubject,
    html,
    text,
  };
}

export function getWelcomeEmail(variables: { displayName: string; link: string }) {
  return loadEmailTemplate('email-welcome', {
    DISPLAY_NAME: variables.displayName,
    LINK: variables.link,
  });
}

export function getPasswordResetEmail(variables: { displayName: string; link: string }) {
  return loadEmailTemplate('email-password-reset', {
    DISPLAY_NAME: variables.displayName,
    LINK: variables.link,
  });
}

export function getAccountDeletedEmail(variables: { displayName: string; link?: string }) {
  return loadEmailTemplate('email-account-deleted', {
    DISPLAY_NAME: variables.displayName,
    LINK: variables.link || 'https://baprotegemas.netlify.app/',
  });
}

export function getDeviceLinkedEmail(variables: {
  displayName: string;
  protectedName: string;
  link: string;
}) {
  return loadEmailTemplate('email-device-linked', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LINK: variables.link,
  });
}

export function getDeviceUnlinkedEmail(variables: {
  displayName: string;
  protectedName: string;
  link?: string;
}) {
  return loadEmailTemplate('email-device-unlinked', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LINK: variables.link || 'baprotege://dispositivos',
  });
}

export function getBlockedSiteAlertEmail(variables: {
  displayName: string;
  protectedName: string;
  link: string;
}) {
  return loadEmailTemplate('email-blocked-site-alert', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LINK: variables.link,
  });
}

export function getCustomBlockedSiteAlertEmail(variables: {
  displayName: string;
  protectedName: string;
  link: string;
}) {
  return loadEmailTemplate('email-custom-blocked-site-alert', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LINK: variables.link,
  });
}

export function getBlockedAppAlertEmail(variables: {
  displayName: string;
  protectedName: string;
  appName: string;
  link: string;
}) {
  return loadEmailTemplate('email-blocked-app-alert', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    BLOCKED_APP_NAME: variables.appName,
    LINK: variables.link,
  });
}

export function getProtectedTimeLimitReachedEmail(variables: {
  displayName: string;
  protectedName: string;
  appName: string;
  link: string;
}) {
  return loadEmailTemplate('email-protected-time-limit-reached', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LIMITED_APP_NAME: variables.appName,
    LINK: variables.link,
  });
}

export function getPermissionDisabledAlertEmail(variables: {
  displayName: string;
  protectedName: string;
  permissionName: string;
  link: string;
}) {
  return loadEmailTemplate('email-permission-disabled-alert', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    PERMISSION_NAME: variables.permissionName,
    LINK: variables.link,
  });
}

export function getUninstallAttemptAlertEmail(variables: {
  displayName: string;
  protectedName: string;
  link: string;
}) {
  return loadEmailTemplate('email-uninstall-attempt-alert', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LINK: variables.link,
  });
}

export function getAntiUninstallOtpEmail(variables: {
  displayName: string;
  protectedName: string;
  code: string;
  link?: string;
}) {
  return loadEmailTemplate('email-anti-uninstall-otp', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    CODE: variables.code,
    LINK: variables.link || 'baprotege://actividad',
  });
}

export function getSecurityBypassAlertEmail(variables: {
  displayName: string;
  protectedName: string;
  link: string;
}) {
  return loadEmailTemplate('email-security-bypass-alert', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    LINK: variables.link,
  });
}

export function getAdultAddedBlockEmail(variables: {
  displayName: string;
  protectedName: string;
  itemName: string;
  link: string;
}) {
  return loadEmailTemplate('email-adult-added-block', {
    DISPLAY_NAME: variables.displayName,
    PROTECTED_NAME: variables.protectedName,
    ITEM_NAME: variables.itemName,
    LINK: variables.link,
  });
}

export function getSelfProtectionSiteReminderEmail(variables: {
  displayName: string;
  siteName: string;
  link: string;
}) {
  return loadEmailTemplate('email-self-protection-site-reminder', {
    DISPLAY_NAME: variables.displayName,
    SITE_NAME: variables.siteName,
    LINK: variables.link,
  });
}

export function getSelfProtectionAppReminderEmail(variables: {
  displayName: string;
  appName: string;
  link: string;
}) {
  return loadEmailTemplate('email-self-protection-app-reminder', {
    DISPLAY_NAME: variables.displayName,
    BLOCKED_APP_NAME: variables.appName,
    LINK: variables.link,
  });
}

export function getSelfProtectionAppLimitEmail(variables: {
  displayName: string;
  appName: string;
  link: string;
}) {
  return loadEmailTemplate('email-self-protection-app-limit', {
    DISPLAY_NAME: variables.displayName,
    LIMITED_APP_NAME: variables.appName,
    LINK: variables.link,
  });
}
