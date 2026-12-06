// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Procesamiento de Heartbeat
// Archivo: src/services/telemetry/heartbeat.service.ts
// Descripción: Actualización de estado efectivo, permisos granulares y alertas de revocación.
// ==============================================================================

import { ProtectionStatus } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { HeartbeatPayload } from '../../types/index.js';
import { checkAndNotifyPermissionChanges } from './telemetryNotifications.service.js';

/**
 * Procesa el latido periódico de telemetría (Heartbeat) enviado por el dispositivo protegido.
 * Calcula y actualiza el estado efectivo real de la protección.
 */
export async function processHeartbeat(payload: HeartbeatPayload) {
  const normalizedPermissionsDetail = payload.permissions
    ? {
        vpn: Boolean(payload.permissions.vpn ?? payload.vpnActive),
        accessibility: Boolean(payload.permissions.accessibility),
        notifications: Boolean(payload.permissions.notifications),
        batteryOptimization: Boolean(payload.permissions.batteryOptimization),
        location: Boolean(payload.permissions.location),
        usageStats: Boolean(payload.permissions.usageStats),
      }
    : undefined;

  if (env.USE_MOCK_DATA) {
    let device = mockDb.devices.find((d) => d.deviceUuid === payload.deviceUuid);

    if (!device) {
      device = {
        id: `dev-mock-${Date.now()}`,
        userId: mockDb.users[0].id,
        deviceUuid: payload.deviceUuid,
        deviceName: 'Dispositivo Android Protegido',
        childName: 'Menor',
        model: 'Android',
        osVersion: 'Android 14',
        appVersion: payload.appVersion || '1.0.0',
        isActive: true,
        lastSeenAt: new Date(),
        createdAt: new Date(),
        status: {
          effectiveStatus: payload.vpnActive ? 'ACTIVE' : 'INACTIVE',
          vpnActive: payload.vpnActive,
          permissionsOk: payload.permissionsOk,
          permissionsDetail: normalizedPermissionsDetail ?? null,
          batteryLevel: payload.batteryLevel || 100,
          isCharging: payload.isCharging || false,
          blocklistVersion: payload.blocklistVersion,
          appVersion: payload.appVersion || '1.0.0',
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
      };
      mockDb.devices.push(device);
    }

    let effectiveStatus: 'ACTIVE' | 'INACTIVE' | 'PERMISSION_REQUIRED' = 'ACTIVE';
    if (!payload.permissionsOk) {
      effectiveStatus = 'PERMISSION_REQUIRED';
    } else if (!payload.vpnActive) {
      effectiveStatus = 'INACTIVE';
    }

    const now = new Date();
    const previousDetail = device.status?.permissionsDetail as Record<string, boolean> | null;
    device.status = {
      effectiveStatus,
      vpnActive: payload.vpnActive,
      permissionsOk: payload.permissionsOk,
      permissionsDetail: normalizedPermissionsDetail ?? device.status.permissionsDetail ?? null,
      batteryLevel: payload.batteryLevel ?? device.status.batteryLevel,
      isCharging: payload.isCharging ?? device.status.isCharging,
      blocklistVersion: payload.blocklistVersion,
      appVersion: payload.appVersion || device.appVersion,
      lastHeartbeatAt: now,
    };
    device.lastSeenAt = now;

    if (device.config?.notifyOnSecurity && previousDetail && normalizedPermissionsDetail) {
      (device as any).user = mockDb.users.find((u) => u.id === device.userId);
      checkAndNotifyPermissionChanges(device as any, payload, {
        permissionsDetail: previousDetail,
      }).catch(() => {});
    }

    return {
      status: 'OK',
      effectiveStatus: device.status.effectiveStatus,
      serverTime: now,
      requiresListSync: false,
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid: payload.deviceUuid }, { id: payload.deviceUuid }],
    },
    include: {
      config: true,
      status: true,
      user: true,
    },
  });

  if (!device) {
    throw new AppError('Dispositivo no registrado en el sistema', 404);
  }

  let effectiveStatus: ProtectionStatus = ProtectionStatus.ACTIVE;

  if (!payload.permissionsOk) {
    effectiveStatus = ProtectionStatus.PERMISSION_REQUIRED;
  } else if (!payload.vpnActive) {
    effectiveStatus = ProtectionStatus.INACTIVE;
  } else if (device.config && !device.config.protectionEnabled) {
    effectiveStatus = ProtectionStatus.INACTIVE;
  }

  const now = new Date();

  const previousStatus = await prisma.deviceStatus.findUnique({
    where: { deviceId: device.id },
  });

  const status = await prisma.deviceStatus.upsert({
    where: { deviceId: device.id },
    update: {
      effectiveStatus,
      vpnActive: payload.vpnActive,
      permissionsOk: payload.permissionsOk,
      ...(normalizedPermissionsDetail !== undefined
        ? { permissionsDetail: normalizedPermissionsDetail }
        : {}),
      batteryLevel: payload.batteryLevel,
      isCharging: payload.isCharging,
      blocklistVersion: payload.blocklistVersion,
      appVersion: payload.appVersion || device.appVersion,
      lastHeartbeatAt: now,
    },
    create: {
      deviceId: device.id,
      effectiveStatus,
      vpnActive: payload.vpnActive,
      permissionsOk: payload.permissionsOk,
      ...(normalizedPermissionsDetail !== undefined
        ? { permissionsDetail: normalizedPermissionsDetail }
        : {}),
      batteryLevel: payload.batteryLevel,
      isCharging: payload.isCharging,
      blocklistVersion: payload.blocklistVersion,
      appVersion: payload.appVersion || device.appVersion,
      lastHeartbeatAt: now,
    },
  });

  await prisma.device.update({
    where: { id: device.id },
    data: {
      lastSeenAt: now,
      ...(payload.appVersion ? { appVersion: payload.appVersion } : {}),
    },
  });

  if (device.config?.notifyOnSecurity) {
    checkAndNotifyPermissionChanges(device, payload, previousStatus).catch(() => {});
  }

  return {
    status: 'OK',
    effectiveStatus: status.effectiveStatus,
    serverTime: now,
    requiresListSync: false,
  };
}
