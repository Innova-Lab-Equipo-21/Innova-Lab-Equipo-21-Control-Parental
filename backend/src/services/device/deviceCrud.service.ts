// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — CRUD y Consultas de Dispositivos
// Archivo: src/services/device/deviceCrud.service.ts
// Descripción: Creación, edición, listado, detalle, permisos, configuración y desvinculación de dispositivos.
// ==============================================================================

import { PersonType } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb, MockDevice } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getDeviceUnlinkedEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import {
  generateRandomPairingCode,
  mapGender,
  MAX_DEVICES_PER_USER,
  parseBirthDate,
  resolveDevicePermissions,
} from './device.helpers.js';
import {
  CreateDeviceInput,
  UpdateDeviceInput,
  UpdateProtectionConfigInput,
} from './types.js';

/**
 * Crea un nuevo dispositivo protegido para el responsable y genera automáticamente
 * su código de vinculación de 6 dígitos almacenado en la base de datos.
 */
export async function createDevice(userId: string, input: CreateDeviceInput) {
  const existingCount = env.USE_MOCK_DATA
    ? mockDb.devices.filter((d) => d.userId === userId && d.isActive).length
    : await prisma.device.count({ where: { userId, isActive: true } });

  if (existingCount >= MAX_DEVICES_PER_USER) {
    throw new AppError(
      'Límite alcanzado: Un responsable solo puede vincular un máximo de 5 dispositivos.',
      400,
    );
  }

  const deviceUuid = `uuid-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let pairingCode = generateRandomPairingCode();
  if (!env.USE_MOCK_DATA) {
    while (await prisma.devicePairing.findUnique({ where: { pairingCode } })) {
      pairingCode = generateRandomPairingCode();
    }
  }
  const expiresAt = new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000);
  const birthDateObj = parseBirthDate(input.birthDate);
  const genderEnum = mapGender(input.gender);
  const personTypeEnum = input.profileType === 'Adulto' ? PersonType.ADULTO : PersonType.MENOR;

  if (env.USE_MOCK_DATA) {
    const newMockDevice: MockDevice = {
      id: `dev-mock-${Date.now()}`,
      userId,
      deviceUuid,
      deviceName: input.childName,
      childName: input.childName,
      model: input.deviceModel || 'Android',
      osVersion: 'Android 14',
      appVersion: '1.0.0',
      isActive: true,
      lastSeenAt: new Date(),
      createdAt: new Date(),
      status: {
        effectiveStatus: 'INACTIVE',
        vpnActive: false,
        permissionsOk: false,
        batteryLevel: 100,
        isCharging: false,
        appVersion: '1.0.0',
        blocklistVersion: 4,
        lastHeartbeatAt: new Date(),
      },
      config: {
        protectionEnabled: true,
        blockGambling: true,
        blockCustomList: true,
        notifyOnBlock: true,
        notifyOnSecurity: true,
        heartbeatIntervalSec: 60,
      },
    };
    mockDb.devices.push(newMockDevice);
    mockDb.pairings.push({
      id: `pair-mock-${Date.now()}`,
      userId,
      deviceId: newMockDevice.id,
      pairingCode,
      isUsed: false,
      expiresAt,
      createdAt: new Date(),
    });

    return {
      device: {
        ...newMockDevice,
        birthDate: input.birthDate,
        gender: input.gender,
        profileType: input.profileType || 'Menor',
        phone: input.phone,
        deviceModel: input.deviceModel || 'Android',
        pairingCode,
      },
      pairingCode,
      expiresAt,
    };
  }

  const device = await prisma.device.create({
    data: {
      userId,
      deviceUuid,
      deviceName: input.childName,
      childName: input.childName,
      model: input.deviceModel || 'Android',
      birthDate: birthDateObj,
      gender: genderEnum,
      personType: personTypeEnum,
      phone: input.phone || null,
      isActive: true,
      status: {
        create: {
          effectiveStatus: 'INACTIVE',
          vpnActive: false,
          permissionsOk: false,
        },
      },
      config: {
        create: {
          protectionEnabled: true,
          blockGambling: true,
          blockCustomList: true,
        },
      },
      pairings: {
        create: {
          userId,
          pairingCode,
          childName: input.childName,
          birthDate: birthDateObj,
          gender: genderEnum,
          personType: personTypeEnum,
          phone: input.phone || null,
          isUsed: false,
          expiresAt,
        },
      },
    },
    include: {
      status: true,
      config: true,
      pairings: {
        where: { isUsed: false },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  return {
    device: {
      ...device,
      pairingCode,
    },
    pairingCode,
    expiresAt,
  };
}

/**
 * Actualiza los datos de un dispositivo protegido ya registrado.
 */
export async function updateDevice(userId: string, deviceId: string, input: UpdateDeviceInput) {
  const birthDateObj =
    input.birthDate !== undefined ? parseBirthDate(input.birthDate) : undefined;
  const genderEnum = input.gender !== undefined ? mapGender(input.gender) : undefined;
  const personTypeEnum =
    input.profileType !== undefined
      ? input.profileType === 'Adulto'
        ? PersonType.ADULTO
        : PersonType.MENOR
      : undefined;

  if (env.USE_MOCK_DATA) {
    const dev = mockDb.devices.find((d) => d.id === deviceId && d.userId === userId);
    if (!dev) throw new AppError('Dispositivo no encontrado', 404);
    if (input.childName) {
      dev.childName = input.childName;
      dev.deviceName = input.childName;
    }
    if (input.deviceModel) dev.model = input.deviceModel;
    const pairing = mockDb.pairings.find((p) => p.deviceId === deviceId && !p.isUsed);
    return {
      ...dev,
      pairingCode: pairing?.pairingCode || null,
    };
  }

  const device = await prisma.device.findFirst({
    where: { id: deviceId, userId },
    include: {
      pairings: {
        where: { isUsed: false },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  if (!device) throw new AppError('Dispositivo no encontrado', 404);

  const dataToUpdate: any = {};
  if (input.childName !== undefined) {
    dataToUpdate.childName = input.childName;
    dataToUpdate.deviceName = input.childName;
  }
  if (birthDateObj !== undefined) dataToUpdate.birthDate = birthDateObj;
  if (genderEnum !== undefined) dataToUpdate.gender = genderEnum;
  if (personTypeEnum !== undefined) dataToUpdate.personType = personTypeEnum;
  if (input.phone !== undefined) dataToUpdate.phone = input.phone || null;
  if (input.deviceModel !== undefined) dataToUpdate.model = input.deviceModel || null;

  const updated = await prisma.device.update({
    where: { id: deviceId },
    data: dataToUpdate,
    include: {
      status: true,
      config: true,
      pairings: {
        where: { isUsed: false },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  return {
    ...updated,
    pairingCode: updated.pairings[0]?.pairingCode || null,
  };
}

/**
 * Obtiene la lista de dispositivos vinculados a un responsable con su estado efectivo actual
 * e incluye el código de vinculación activo recuperado de la base de datos.
 */
export async function getDevicesByUser(userId: string) {
  if (env.USE_MOCK_DATA) {
    return mockDb.devices
      .filter((d) => d.userId === userId && d.isActive)
      .map((d) => {
        const p = mockDb.pairings.find((pair) => pair.deviceId === d.id && !pair.isUsed);
        return {
          ...d,
          pairingCode: p?.pairingCode || null,
          permissions: resolveDevicePermissions(d.status),
        };
      });
  }

  const devices = await prisma.device.findMany({
    where: { userId, isActive: true },
    include: {
      status: true,
      config: true,
      pairings: {
        where: { isUsed: false },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: {
          blockedEvents: true,
          securityEvents: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return devices.map((d) => ({
    ...d,
    pairingCode: d.pairings[0]?.pairingCode || null,
    permissions: resolveDevicePermissions(d.status),
  }));
}

/**
 * Obtiene el detalle de un dispositivo perteneciente al responsable autenticado
 * con su código de vinculación activo recuperado de la base de datos.
 */
export async function getDeviceDetail(userId: string, deviceId: string) {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find((d) => d.id === deviceId && d.userId === userId);
    if (!device) {
      throw new AppError('Dispositivo no encontrado o no pertenece a este usuario', 404);
    }
    const p = mockDb.pairings.find((pair) => pair.deviceId === device.id && !pair.isUsed);
    return {
      ...device,
      pairingCode: p?.pairingCode || null,
      permissions: resolveDevicePermissions(device.status),
      blockedEvents: mockDb.blockedEvents.filter((e) => e.deviceId === device.id),
      securityEvents: mockDb.securityEvents.filter((e) => e.deviceId === device.id),
    };
  }

  const device = await prisma.device.findFirst({
    where: { id: deviceId, userId },
    include: {
      status: true,
      config: true,
      pairings: {
        where: { isUsed: false },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      blockedEvents: {
        take: 20,
        orderBy: { blockedAt: 'desc' },
      },
      securityEvents: {
        take: 20,
        orderBy: { occurredAt: 'desc' },
      },
    },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado o no pertenece a este usuario', 404);
  }

  return {
    ...device,
    pairingCode: device.pairings[0]?.pairingCode || null,
    permissions: resolveDevicePermissions(device.status),
  };
}

/**
 * Actualiza la configuración de protección de un dispositivo por parte del responsable.
 */
export async function updateProtectionConfig(input: UpdateProtectionConfigInput) {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.id === input.deviceId && d.userId === input.userId,
    );
    if (!device) {
      throw new AppError('Dispositivo no encontrado o no pertenece a este usuario', 404);
    }

    device.config = {
      ...device.config,
      ...(input.protectionEnabled !== undefined && {
        protectionEnabled: input.protectionEnabled,
      }),
      ...(input.blockGambling !== undefined && { blockGambling: input.blockGambling }),
      ...(input.blockCustomList !== undefined && { blockCustomList: input.blockCustomList }),
      ...(input.notifyOnBlock !== undefined && { notifyOnBlock: input.notifyOnBlock }),
      ...(input.notifyOnSecurity !== undefined && { notifyOnSecurity: input.notifyOnSecurity }),
      ...(input.heartbeatIntervalSec !== undefined && {
        heartbeatIntervalSec: input.heartbeatIntervalSec,
      }),
    };

    return device.config;
  }

  const device = await prisma.device.findFirst({
    where: { id: input.deviceId, userId: input.userId },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado o no pertenece a este usuario', 404);
  }

  const updatedConfig = await prisma.protectionConfig.upsert({
    where: { deviceId: input.deviceId },
    update: {
      ...(input.protectionEnabled !== undefined && {
        protectionEnabled: input.protectionEnabled,
      }),
      ...(input.blockGambling !== undefined && { blockGambling: input.blockGambling }),
      ...(input.blockCustomList !== undefined && { blockCustomList: input.blockCustomList }),
      ...(input.notifyOnBlock !== undefined && { notifyOnBlock: input.notifyOnBlock }),
      ...(input.notifyOnSecurity !== undefined && { notifyOnSecurity: input.notifyOnSecurity }),
      ...(input.heartbeatIntervalSec !== undefined && {
        heartbeatIntervalSec: input.heartbeatIntervalSec,
      }),
    },
    create: {
      deviceId: input.deviceId,
      protectionEnabled: input.protectionEnabled ?? true,
      blockGambling: input.blockGambling ?? true,
      blockCustomList: input.blockCustomList ?? true,
      notifyOnBlock: input.notifyOnBlock ?? true,
      notifyOnSecurity: input.notifyOnSecurity ?? true,
      heartbeatIntervalSec: input.heartbeatIntervalSec ?? 60,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: 'UPDATE_PROTECTION_CONFIG',
      details: { deviceId: input.deviceId, config: updatedConfig },
    },
  });

  return updatedConfig;
}

/**
 * Desvincula (desactiva) un dispositivo protegido de la cuenta del responsable.
 * DELETE /api/devices/:id
 */
export async function deleteDevice(userId: string, deviceId: string) {
  if (env.USE_MOCK_DATA) {
    const idx = mockDb.devices.findIndex(
      (d) => d.userId === userId && (d.id === deviceId || d.deviceUuid === deviceId),
    );
    if (idx === -1) {
      throw new AppError('Dispositivo no encontrado', 404);
    }
    const target = mockDb.devices[idx];
    target.isActive = false;

    const responsable = mockDb.users.find((u) => u.id === userId);
    if (responsable?.email) {
      const tpl = getDeviceUnlinkedEmail({
        displayName: responsable.fullName || 'Responsable',
        protectedName: target.childName || target.deviceName,
        link: 'baprotege://dispositivos',
      });
      emailService.sendEmail(responsable.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
    }

    return { success: true, message: 'El dispositivo fue desvinculado exitosamente.' };
  }

  const existing = await prisma.device.findFirst({
    where: {
      userId,
      isActive: true,
      OR: [{ id: deviceId }, { deviceUuid: deviceId }],
    },
    include: {
      user: {
        select: {
          email: true,
          fullName: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError('Dispositivo no encontrado o ya fue desvinculado', 404);
  }

  await prisma.$transaction(async (tx) => {
    await tx.device.update({
      where: { id: existing.id },
      data: { isActive: false },
    });

    await tx.devicePairing.updateMany({
      where: { deviceId: existing.id, isUsed: false },
      data: { isUsed: true },
    });

    await tx.auditLog.create({
      data: {
        userId,
        action: 'UNBIND_DEVICE',
        details: {
          deviceId: existing.id,
          deviceUuid: existing.deviceUuid,
          childName: existing.childName,
        },
      },
    });
  });

  if (existing.user?.email) {
    const tpl = getDeviceUnlinkedEmail({
      displayName: existing.user.fullName || 'Responsable',
      protectedName: existing.childName || existing.deviceName,
      link: 'baprotege://dispositivos',
    });
    emailService.sendEmail(existing.user.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
  }

  return {
    success: true,
    message: 'El dispositivo fue desvinculado exitosamente.',
  };
}

/**
 * Obtiene el estado real de permisos y último heartbeat de un dispositivo protegido.
 * GET /api/devices/:id/permissions
 */
export async function getDevicePermissions(userId: string, deviceId: string) {
  if (env.USE_MOCK_DATA) {
    const dev = mockDb.devices.find(
      (d) => d.userId === userId && (d.id === deviceId || d.deviceUuid === deviceId),
    );
    if (!dev) throw new AppError('Dispositivo no encontrado', 404);
    return {
      deviceId: dev.id,
      deviceUuid: dev.deviceUuid,
      status: dev.status?.effectiveStatus || 'UNKNOWN',
      lastHeartbeatAt: dev.status?.lastHeartbeatAt || dev.lastSeenAt,
      permissions: resolveDevicePermissions(dev.status),
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      userId,
      isActive: true,
      OR: [{ id: deviceId }, { deviceUuid: deviceId }],
    },
    include: { status: true },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  return {
    deviceId: device.id,
    deviceUuid: device.deviceUuid,
    status: device.status?.effectiveStatus || 'INACTIVE',
    lastHeartbeatAt: device.status?.lastHeartbeatAt || device.lastSeenAt,
    batteryLevel: device.status?.batteryLevel ?? null,
    isCharging: device.status?.isCharging ?? null,
    permissions: resolveDevicePermissions(device.status),
  };
}

/**
 * Obtiene información pública de perfil para que un dispositivo protegido refresque
 * el nombre real de su responsable y tipo de perfil desde la base de datos.
 * GET /api/devices/by-uuid/:deviceUuid/profile
 */
export async function getDevicePublicProfileByUuid(deviceUuid: string) {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.deviceUuid === deviceUuid || d.id === deviceUuid,
    );
    if (!device) throw new AppError('Dispositivo no encontrado', 404);
    const user = mockDb.users.find((u) => u.id === device.userId);
    return {
      deviceId: device.id,
      deviceUuid: device.deviceUuid,
      deviceName: device.deviceName,
      childName: device.childName || device.deviceName,
      phone: device.phone || null,
      personType: device.personType || 'MENOR',
      tutorName: user?.fullName || null,
      isActive: device.isActive,
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid }, { id: deviceUuid }],
    },
    include: {
      user: {
        select: {
          fullName: true,
        },
      },
    },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  return {
    deviceId: device.id,
    deviceUuid: device.deviceUuid,
    deviceName: device.deviceName,
    childName: device.childName || device.deviceName,
    phone: device.phone || null,
    personType: device.personType || 'MENOR',
    tutorName: device.user?.fullName || null,
    isActive: device.isActive,
  };
}
