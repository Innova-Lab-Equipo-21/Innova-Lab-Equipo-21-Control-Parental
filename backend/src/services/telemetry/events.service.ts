// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Registro de Eventos de Bloqueo y Seguridad
// Archivo: src/services/telemetry/events.service.ts
// Descripción: Persistencia y notificación de intentos bloqueados y eventos anti-bypass.
// ==============================================================================

import { ProtectionStatus } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import {
  mockDb,
  MockBlockedEvent,
  MockSecurityEvent,
} from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import {
  sendBlockedEventNotifications,
  sendSecurityEventNotifications,
} from './telemetryNotifications.service.js';
import { RecordBlockedEventInput, RecordSecurityEventInput } from './types.js';

/**
 * Registra un evento de intento de acceso a un dominio o aplicación bloqueada.
 */
export async function recordBlockedEvent(input: RecordBlockedEventInput) {
  const rawSource = (input.sourceListType || 'LOTBA').toUpperCase();
  const resolvedItemType =
    input.itemType?.toUpperCase() === 'APP' || rawSource.endsWith('_APP') ? 'APP' : 'SITE';

  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find((d) => d.deviceUuid === input.deviceUuid);
    const newEvent: MockBlockedEvent = {
      id: `evt-block-${Date.now()}`,
      deviceId: device ? device.id : input.deviceUuid,
      attemptedDomain: input.attemptedDomain,
      sourceListType: input.sourceListType || 'LOTBA',
      itemType: resolvedItemType,
      blockedAt: new Date(),
    };
    mockDb.blockedEvents.push(newEvent);

    if (device?.config?.notifyOnBlock && device.userId) {
      (device as any).user = mockDb.users.find((u) => u.id === device.userId);
      sendBlockedEventNotifications(
        device,
        input.attemptedDomain,
        rawSource,
        resolvedItemType,
      ).catch(() => {});
    }
    return newEvent;
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid: input.deviceUuid }, { id: input.deviceUuid }],
    },
    include: { user: true, config: true },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  const event = await prisma.blockedEvent.create({
    data: {
      deviceId: device.id,
      attemptedDomain: input.attemptedDomain,
      sourceListType: input.sourceListType || 'LOTBA',
      itemType: resolvedItemType,
    },
  });

  if (device.config?.notifyOnBlock && device.userId) {
    sendBlockedEventNotifications(
      device,
      input.attemptedDomain,
      rawSource,
      resolvedItemType,
    ).catch(() => {});
  }

  return event;
}

/**
 * Registra un evento de seguridad o intento de evasión (Anti-bypass).
 */
export async function recordSecurityEvent(input: RecordSecurityEventInput) {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.deviceUuid === input.deviceUuid || d.id === input.deviceUuid,
    );
    const newEvent: MockSecurityEvent = {
      id: `sec-${Date.now()}`,
      deviceId: device ? device.id : input.deviceUuid,
      eventType: input.eventType,
      description: input.description || 'Alerta de seguridad',
      metadata: input.metadata,
      occurredAt: new Date(),
    };
    mockDb.securityEvents.push(newEvent);

    const wasVpnActiveMock = Boolean(device?.status?.vpnActive);
    if (device?.status) {
      if (input.eventType === 'VPN_DISABLED') {
        device.status.effectiveStatus = 'INACTIVE';
        device.status.vpnActive = false;
        if (device.status.permissionsDetail) {
          device.status.permissionsDetail = { ...device.status.permissionsDetail, vpn: false };
        }
      } else if (input.eventType === 'PERMISSION_REVOKED') {
        device.status.effectiveStatus = 'PERMISSION_REQUIRED';
        device.status.permissionsOk = false;
      }
    }

    if (device?.config?.notifyOnSecurity) {
      const responsable = mockDb.users.find((u) => u.id === device.userId);
      await sendSecurityEventNotifications({
        userId: device.userId,
        protectedName: device.childName || device.deviceName,
        responsableName: responsable?.fullName || 'Responsable',
        responsableEmail: responsable?.email,
        eventType: input.eventType,
        wasVpnActive: wasVpnActiveMock,
      });
    }

    return newEvent;
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid: input.deviceUuid }, { id: input.deviceUuid }],
    },
    include: { status: true },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  const wasVpnActive = Boolean(device.status?.vpnActive);

  const event = await prisma.securityEvent.create({
    data: {
      deviceId: device.id,
      eventType: input.eventType,
      description: input.description,
      metadata: input.metadata ? JSON.parse(JSON.stringify(input.metadata)) : undefined,
    },
  });

  if (input.eventType === 'VPN_DISABLED') {
    const prevDetail =
      device.status?.permissionsDetail && typeof device.status.permissionsDetail === 'object'
        ? (device.status.permissionsDetail as Record<string, unknown>)
        : null;
    await prisma.deviceStatus.updateMany({
      where: { deviceId: device.id },
      data: {
        effectiveStatus: ProtectionStatus.INACTIVE,
        vpnActive: false,
        ...(prevDetail ? { permissionsDetail: { ...prevDetail, vpn: false } } : {}),
      },
    });
  } else if (input.eventType === 'PERMISSION_REVOKED') {
    await prisma.deviceStatus.updateMany({
      where: { deviceId: device.id },
      data: {
        effectiveStatus: ProtectionStatus.PERMISSION_REQUIRED,
        permissionsOk: false,
      },
    });
  }

  const deviceWithConfig = await prisma.device.findUnique({
    where: { id: device.id },
    include: { config: true, user: true },
  });

  if (deviceWithConfig?.config?.notifyOnSecurity) {
    await sendSecurityEventNotifications({
      userId: device.userId,
      protectedName: deviceWithConfig.childName || deviceWithConfig.deviceName,
      responsableName: deviceWithConfig.user?.fullName || 'Responsable',
      responsableEmail: deviceWithConfig.user?.email,
      eventType: input.eventType,
      wasVpnActive,
    });
  }

  return event;
}
