// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Bloqueos Iniciados por Adulto Protegido
// Archivo: src/services/blocklist/adultDeviceBlocklist.service.ts
// Descripción: Validación de perfil Adulto Protegido y alta unidireccional de dominios/apps.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getAdultAddedBlockEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import { notificationService } from '../notification.service.js';
import { addCustomApp } from './customApps.service.js';
import { addCustomDomain } from './customDomains.service.js';

interface AuthorizedAdultDevice {
  id: string;
  userId: string;
  deviceName: string;
  childName: string | null;
  personType: string | null;
  responsableName: string;
  responsableEmail: string | null;
}

async function resolveAuthorizedAdultDevice(deviceUuid: string): Promise<AuthorizedAdultDevice> {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.isActive && (d.deviceUuid === deviceUuid || d.id === deviceUuid),
    );
    if (!device) {
      throw new AppError('Dispositivo no encontrado o inactivo', 404);
    }
    if (String(device.personType || '').toUpperCase() !== 'ADULTO') {
      throw new AppError(
        'Solo los perfiles de Adulto Protegido pueden agregar bloqueos desde su dispositivo',
        403,
      );
    }
    const responsable = mockDb.users.find((u) => u.id === device.userId);
    return {
      id: device.id,
      userId: device.userId,
      deviceName: device.deviceName,
      childName: device.childName || null,
      personType: device.personType || null,
      responsableName: responsable?.fullName || 'Responsable',
      responsableEmail: responsable?.email || null,
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      isActive: true,
      OR: [{ deviceUuid }, { id: deviceUuid }],
    },
    select: {
      id: true,
      userId: true,
      deviceName: true,
      childName: true,
      personType: true,
      user: {
        select: {
          fullName: true,
          email: true,
        },
      },
    },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado o inactivo', 404);
  }

  if (device.personType !== 'ADULTO') {
    throw new AppError(
      'Solo los perfiles de Adulto Protegido pueden agregar bloqueos desde su dispositivo',
      403,
    );
  }

  return {
    id: device.id,
    userId: device.userId,
    deviceName: device.deviceName,
    childName: device.childName,
    personType: device.personType,
    responsableName: device.user?.fullName || 'Responsable',
    responsableEmail: device.user?.email || null,
  };
}

function notifyResponsableAdultAddedBlock(
  device: AuthorizedAdultDevice,
  protectedName: string,
  itemName: string,
) {
  notificationService
    .sendAdultAddedBlockAlert(device.userId, protectedName, itemName)
    .catch(() => {});

  if (device.responsableEmail) {
    const tpl = getAdultAddedBlockEmail({
      displayName: device.responsableName,
      protectedName,
      itemName,
      link: 'baprotege://sites-and-apps',
    });
    emailService
      .sendEmail(device.responsableEmail, tpl.subject, tpl.text, tpl.html)
      .catch(() => {});
  }
}

/**
 * Permite a un dispositivo en perfil Adulto Protegido agregar un dominio bloqueado
 * directamente a la lista personalizada de su responsable (solo inserción; no puede desbloquear).
 */
export async function addDeviceCustomDomain(
  deviceUuid: string,
  input: { domain: string; category?: string },
) {
  const device = await resolveAuthorizedAdultDevice(deviceUuid);
  const protectedName = device.childName || device.deviceName;

  const created = await addCustomDomain({
    userId: device.userId,
    domain: input.domain,
    category: input.category || 'Personalizado',
    applyToAll: false,
    deviceIds: [device.id],
    createdBy: 'ADULTO_PROTEGIDO',
    createdByName: protectedName,
    sourceDeviceId: device.id,
  });

  const itemName = (created as any)?.domain || input.domain;
  notifyResponsableAdultAddedBlock(device, protectedName, itemName);

  return created;
}

/**
 * Permite a un dispositivo en perfil Adulto Protegido agregar una aplicación bloqueada
 * directamente a la lista personalizada de su responsable (solo inserción; no puede desbloquear).
 */
export async function addDeviceCustomApp(
  deviceUuid: string,
  input: { appName: string; packageName?: string; category?: string },
) {
  const device = await resolveAuthorizedAdultDevice(deviceUuid);
  const protectedName = device.childName || device.deviceName;

  const created = await addCustomApp({
    userId: device.userId,
    appName: input.appName,
    packageName: input.packageName,
    category: input.category || 'Personalizado',
    applyToAll: false,
    deviceIds: [device.id],
    dailyLimitMinutes: null,
    createdBy: 'ADULTO_PROTEGIDO',
    createdByName: protectedName,
    sourceDeviceId: device.id,
  });

  const itemName = (created as any)?.appName || input.appName;
  notifyResponsableAdultAddedBlock(device, protectedName, itemName);

  return created;
}
