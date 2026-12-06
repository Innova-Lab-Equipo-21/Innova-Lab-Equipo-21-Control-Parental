// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Rutas de Contacto (Landing Web)
// Archivo: src/routes/contact.routes.ts
// Descripción: Endpoint público POST /api/contact con validación Zod.
// ==============================================================================

import { Router } from 'express';
import { z } from 'zod';
import { contactController } from '../controllers/contact.controller.js';
import { validateRequest } from '../middlewares/validation.middleware.js';

const router = Router();

const contactBodySchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'El nombre y apellido son obligatorios' })
      .trim()
      .min(2, 'Ingresá al menos 2 caracteres en el nombre')
      .max(120, 'El nombre no puede superar los 120 caracteres'),
    email: z
      .string({ required_error: 'El correo electrónico es obligatorio' })
      .trim()
      .email('Ingresá un correo electrónico válido')
      .max(160, 'El correo no puede superar los 160 caracteres'),
    subject: z
      .string()
      .trim()
      .max(160, 'El asunto no puede superar los 160 caracteres')
      .optional()
      .default(''),
    message: z
      .string({ required_error: 'El mensaje es obligatorio' })
      .trim()
      .min(5, 'El mensaje debe tener al menos 5 caracteres')
      .max(3000, 'El mensaje no puede superar los 3000 caracteres'),
    website: z.string().max(200).optional(),
  }),
});

router.post('/', validateRequest(contactBodySchema), (req, res, next) =>
  contactController.submit(req, res, next),
);

export const contactRoutes = router;
