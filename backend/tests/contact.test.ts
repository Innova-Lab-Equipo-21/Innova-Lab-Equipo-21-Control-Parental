// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Pruebas del Formulario de Contacto (Landing Web)
// Archivo: tests/contact.test.ts
// Descripción: Valida sanitización HTML, envío vía Brevo con replyTo y manejo de errores.
// ==============================================================================

import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ContactService, escapeHtml } from '../src/services/contact.service.js';
import { EmailService } from '../src/services/email.service.js';

describe('ContactService & EmailService replyTo', () => {
  test('escapa caracteres HTML peligrosos en nombre, asunto y mensaje', () => {
    const svc = new ContactService(new EmailService({ brevoApiKey: 'test-key' }));
    const { subject, text, html } = svc.buildEmailContent({
      name: 'Ana <script>alert(1)</script>',
      email: 'ANA@EXAMPLE.COM',
      subject: '<b>Consulta</b>',
      message: 'Hola\n<img src=x onerror=alert(1)>',
    });

    assert.equal(subject, '[BA Protege+ Web] <b>Consulta</b>');
    assert.match(text, /ana@example\.com/);
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(html.includes('Hola<br />&lt;img src=x onerror=alert(1)&gt;'));
    assert.equal(escapeHtml(`"a'&<>`), '&quot;a&#39;&amp;&lt;&gt;');
  });

  test('envía correo vía Brevo con replyTo apuntando al remitente del formulario', async () => {
    let capturedBody: any = null;
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (_input: any, init?: any) => {
      capturedBody = JSON.parse(String(init?.body || '{}'));
      return new Response(JSON.stringify({ messageId: '<contact-ok@brevo>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const mailer = new EmailService({
        brevoApiKey: 'test-brevo-key',
        brevoSenderEmail: 'baprotegemas@gmail.com',
        brevoSenderName: 'BA Protege+',
      });
      const svc = new ContactService(mailer, 'baprotegemas@gmail.com');

      const result = await svc.sendContactMessage({
        name: 'Carlos Gómez',
        email: 'Carlos.Gomez@example.com',
        subject: 'Consulta sobre instalación',
        message: 'Hola, necesito ayuda para instalar el APK.',
      });

      assert.deepEqual(result, { sent: true, recipient: 'baprotegemas@gmail.com' });
      assert.equal(capturedBody.to[0].email, 'baprotegemas@gmail.com');
      assert.deepEqual(capturedBody.replyTo, {
        email: 'carlos.gomez@example.com',
        name: 'Carlos Gómez',
      });
      assert.equal(capturedBody.subject, '[BA Protege+ Web] Consulta sobre instalación');
      assert.ok(capturedBody.htmlContent.includes('baprotegemas.vercel.app'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('lanza AppError 502 si el proveedor de correo falla', async () => {
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
      })) as typeof fetch;

    try {
      const mailer = new EmailService({
        brevoApiKey: 'bad-key',
        brevoSenderEmail: 'baprotegemas@gmail.com',
      });
      const svc = new ContactService(mailer, 'baprotegemas@gmail.com');

      await assert.rejects(
        async () => {
          await svc.sendContactMessage({
            name: 'María',
            email: 'maria@example.com',
            message: 'Mensaje de prueba',
          });
        },
        (err: any) => err?.statusCode === 502,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
