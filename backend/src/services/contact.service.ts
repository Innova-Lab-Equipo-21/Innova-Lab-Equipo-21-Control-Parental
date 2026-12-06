// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Servicio de Contacto (Landing Web)
// Archivo: src/services/contact.service.ts
// Descripción: Formatea y envía por correo los mensajes del formulario público
//              de contacto de la landing hacia la casilla oficial de BA Protege+.
// ==============================================================================

import { env } from '../config/environment.js';
import { AppError } from '../middlewares/error.middleware.js';
import { ARGENTINA_TIMEZONE } from '../utils/timezone.js';
import { EmailService, emailService } from './email.service.js';

export interface ContactMessageInput {
  name: string;
  email: string;
  subject?: string;
  message: string;
}

export interface ContactSendOutput {
  sent: boolean;
  recipient: string;
}

const DEFAULT_RECIPIENT = 'baprotegemas@gmail.com';
const LANDING_URL = 'https://baprotegemas.vercel.app/';
const LOGO_URL = 'https://baprotegemas.vercel.app/assets/img/logo_baprotege.png';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBuenosAiresTimestamp(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: ARGENTINA_TIMEZONE,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

export class ContactService {
  private readonly mailer: EmailService;
  private readonly recipientEmail: string;

  constructor(mailer: EmailService = emailService, recipientEmail?: string) {
    this.mailer = mailer;
    this.recipientEmail = (
      recipientEmail ||
      env.CONTACT_RECIPIENT_EMAIL ||
      env.BREVO_SENDER_EMAIL ||
      env.SMTP_USER ||
      DEFAULT_RECIPIENT
    ).trim();
  }

  public buildEmailContent(input: ContactMessageInput): {
    subject: string;
    text: string;
    html: string;
  } {
    const cleanName = input.name.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanSubject = input.subject?.trim() || 'Consulta desde la landing web';
    const cleanMessage = input.message.trim();
    const sentAt = formatBuenosAiresTimestamp();

    const emailSubject = `[BA Protege+ Web] ${cleanSubject}`;

    const text = [
      'Nuevo mensaje desde el formulario de contacto de BA Protege+',
      '============================================================',
      `Fecha (AR): ${sentAt}`,
      `Nombre:     ${cleanName}`,
      `Correo:     ${cleanEmail}`,
      `Asunto:     ${cleanSubject}`,
      '',
      'Mensaje:',
      cleanMessage,
      '',
      `Respondé directamente a este correo para contestar a ${cleanName} (${cleanEmail}).`,
    ].join('\n');

    const safeName = escapeHtml(cleanName);
    const safeEmail = escapeHtml(cleanEmail);
    const safeSubject = escapeHtml(cleanSubject);
    const safeMessageHtml = escapeHtml(cleanMessage).replace(/\r?\n/g, '<br />');
    const safeSentAt = escapeHtml(sentAt);

    const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F6F9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C1E21;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F6F9;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#FFFFFF;border-radius:14px;overflow:hidden;box-shadow:0 4px 18px rgba(0,0,0,0.06);">
            <tr>
              <td style="background:#007AFF;padding:24px 28px;text-align:center;">
                <a href="${LANDING_URL}" target="_blank" style="text-decoration:none;">
                  <img src="${LOGO_URL}" alt="BA Protege+" width="52" style="display:block;margin:0 auto 10px auto;border:0;" />
                </a>
                <h1 style="margin:0;color:#FFFFFF;font-size:20px;font-weight:700;">Nuevo mensaje de contacto</h1>
                <p style="margin:6px 0 0 0;color:#E5F1FF;font-size:13px;">Recibido desde el sitio web oficial de BA Protege+</p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:20px;">
                  <tr>
                    <td style="padding:16px 18px;font-size:14px;line-height:1.6;">
                      <div><strong>Nombre:</strong> ${safeName}</div>
                      <div><strong>Correo:</strong> <a href="mailto:${safeEmail}" style="color:#007AFF;text-decoration:none;">${safeEmail}</a></div>
                      <div><strong>Asunto:</strong> ${safeSubject}</div>
                      <div><strong>Fecha (AR):</strong> ${safeSentAt}</div>
                    </td>
                  </tr>
                </table>

                <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;color:#6B7280;margin-bottom:8px;">
                  Mensaje
                </div>
                <div style="background:#FFFFFF;border:1px solid #E5E7EB;border-radius:10px;padding:18px;font-size:15px;line-height:1.65;color:#1F2937;">
                  ${safeMessageHtml}
                </div>

                <p style="margin:20px 0 0 0;font-size:13px;color:#6B7280;">
                  Podés hacer clic en <strong>Responder</strong> directamente en tu cliente de correo para contestarle a ${safeName}.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#111827;padding:16px 24px;text-align:center;font-size:12px;color:#D1D5DB;">
                BA Protege+ · <a href="${LANDING_URL}" target="_blank" style="color:#FFFFFF;text-decoration:underline;">baprotegemas.vercel.app</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

    return { subject: emailSubject, text, html };
  }

  public async sendContactMessage(input: ContactMessageInput): Promise<ContactSendOutput> {
    const { subject, text, html } = this.buildEmailContent(input);
    const cleanName = input.name.trim();
    const cleanEmail = input.email.trim().toLowerCase();

    const result = await this.mailer.sendEmail(this.recipientEmail, subject, text, html, {
      replyTo: { email: cleanEmail, name: cleanName },
    });

    if (!result.success) {
      throw new AppError(
        'No pudimos enviar tu mensaje en este momento. Por favor, intentá nuevamente o escribinos a baprotegemas@gmail.com.',
        502,
      );
    }

    return {
      sent: true,
      recipient: this.recipientEmail,
    };
  }
}

export const contactService = new ContactService();
