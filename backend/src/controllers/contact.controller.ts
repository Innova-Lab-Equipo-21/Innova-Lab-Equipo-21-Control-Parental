// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Controlador de Contacto Público (Landing Web)
// Archivo: src/controllers/contact.controller.ts
// Descripción: Recibe envíos del formulario de contacto de la landing, aplica
//              protección anti-spam (honeypot + rate limiting por IP) y delega
//              el envío de correo al servicio de contacto.
// ==============================================================================

import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middlewares/error.middleware.js';
import { contactService } from '../services/contact.service.js';
import { ApiResponse } from '../types/index.js';

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const RATE_LIMIT_MAX_REQUESTS = 5;

const ipRequestLog = new Map<string, number[]>();

function resolveClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0 && forwarded[0].trim()) {
    return forwarded[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function enforceRateLimit(ip: string, now: number = Date.now()): void {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipRequestLog.get(ip) || []).filter((ts) => ts > cutoff);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestLog.set(ip, recent);
    throw new AppError(
      'Enviaste demasiados mensajes en poco tiempo. Esperá unos minutos antes de volver a intentarlo.',
      429,
    );
  }

  recent.push(now);
  ipRequestLog.set(ip, recent);

  // Limpieza oportunista para evitar crecimiento indefinido de memoria
  if (ipRequestLog.size > 500) {
    for (const [key, timestamps] of ipRequestLog.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        ipRequestLog.delete(key);
      } else {
        ipRequestLog.set(key, active);
      }
    }
  }
}

export class ContactController {
  public async submit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, email, subject, message, website } = req.body as {
        name: string;
        email: string;
        subject?: string;
        message: string;
        website?: string;
      };

      // Honeypot anti-bot: si viene completo, responder 200 sin enviar correo
      if (typeof website === 'string' && website.trim().length > 0) {
        const silentResponse: ApiResponse = {
          success: true,
          message:
            '¡Gracias por escribirnos! Tu mensaje fue enviado exitosamente a baprotegemas@gmail.com. Te responderemos a la brevedad.',
        };
        res.status(200).json(silentResponse);
        return;
      }

      enforceRateLimit(resolveClientIp(req));

      await contactService.sendContactMessage({
        name,
        email,
        subject,
        message,
      });

      const response: ApiResponse = {
        success: true,
        message:
          '¡Gracias por escribirnos! Tu mensaje fue enviado exitosamente a baprotegemas@gmail.com. Te responderemos a la brevedad.',
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const contactController = new ContactController();
