import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';

const PUSH_TEMPLATES_DIR = path.dirname(fileURLToPath(import.meta.url));

let cachedTemplates: PushTemplates | null = null;

export interface PushTemplate {
  title: string;
  body: string;
  cta: string;
  data: Record<string, string>;
}

export type ResponsablePushTemplateKey =
  | 'lotba_blocked_site'
  | 'custom_blocked_site'
  | 'blocked_app_attempt'
  | 'protected_time_limit_reached'
  | 'permission_disabled'
  | 'uninstall_attempt'
  | 'anti_uninstall_otp_requested'
  | 'security_bypass_attempt'
  | 'device_linked'
  | 'adult_added_block'
  | 'self_protection_blocked_site'
  | 'self_protection_blocked_app'
  | 'self_protection_time_limit';

export interface PushTemplates {
  responsable: Record<ResponsablePushTemplateKey, PushTemplate>;
}

export function loadPushTemplates(): PushTemplates {
  if (cachedTemplates) {
    return cachedTemplates;
  }

  const candidatePaths = [
    path.join(PUSH_TEMPLATES_DIR, 'templates.json'),
    path.resolve(PUSH_TEMPLATES_DIR, '../../src/templates/push/templates.json'),
    path.resolve(process.cwd(), 'src/templates/push/templates.json'),
    path.resolve(process.cwd(), 'backend/src/templates/push/templates.json'),
  ];

  const templatePath = candidatePaths.find((p) => fs.existsSync(p));
  if (!templatePath) {
    throw new Error(`Push templates file not found. Searched: ${candidatePaths.join(', ')}`);
  }

  const fileContent = fs.readFileSync(templatePath, 'utf-8');
  cachedTemplates = JSON.parse(fileContent);
  return cachedTemplates!;
}

export function getPushTemplate(
  audience: 'responsable',
  templateKey: ResponsablePushTemplateKey,
  variables: Record<string, string> = {},
): PushTemplate {
  const templates = loadPushTemplates();
  const template = templates[audience]?.[templateKey];

  if (!template) {
    throw new Error(`Push template not found: ${audience}.${templateKey}`);
  }

  return {
    ...template,
    title: replaceVariables(template.title, variables),
    body: replaceVariables(template.body, variables),
  };
}

function replaceVariables(text: string, variables: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (match, key) => variables[key] || match);
}

export function getResponsableTemplate(
  templateKey: ResponsablePushTemplateKey,
  variables: Record<string, string> = {},
): PushTemplate {
  return getPushTemplate('responsable', templateKey, variables);
}
