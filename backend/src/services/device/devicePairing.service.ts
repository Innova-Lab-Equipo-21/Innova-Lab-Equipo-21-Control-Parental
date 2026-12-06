// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Servicio de Pareamiento de Dispositivos
// Archivo: src/services/device/devicePairing.service.ts
// Descripción: Generación y confirmación transaccional de códigos de vinculación de 6 dígitos.
// ==============================================================================

import { Gender, PersonType } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb, MockDevice } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getDeviceLinkedEmail } from '../../templates/emails/index.js';
import { emailService } from '../email.service.js';
import { notificationService } from '../notification.service.js';
import {
  generateRandomPairingCode,
  mapGender,
  MAX_DEVICES_PER_USER,
  parseBirthDate,
} from './device.helpers.js';
import { ConfirmPairingInput, GeneratePairingCodeInput } from './types.js';

/**
 * Genera un código de pareamiento temporal de 6 dígitos para que el responsable vincule un dispositivo,
 * con los datos del protegido. Cada tutor tiene como máximo un código pendiente: generar uno nuevo lo reemplaza.
 */
export async function generatePairingCode(input: GeneratePairingCodeInput) {
  const expiresAt = new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000);
  const normalizedGender = mapGender(input.gender as string | undefined) || undefined;
  const normalizedPersonType =
    input.personType && String(input.personType).toUpperCase() === 'ADULTO'
      ? PersonType.ADULTO
      : input.personType && String(input.personType).toUpperCase() === 'MENOR'
        ? PersonType.MENOR
        : undefined;
  const minor = {
    childName: input.childName,
    gender: normalizedGender,
    personType: normalizedPersonType,
    birthDate: input.birthDate,
    phone: input.phone,
  };

  if (env.USE_MOCK_DATA) {
    const linked = mockDb.devices.filter((d) => d.userId === input.userId && d.isActive).length;
    if (!input.deviceId && linked >= MAX_DEVICES_PER_USER) {
      throw new AppError(
        `Alcanzaste el máximo de ${MAX_DEVICES_PER_USER} dispositivos vinculados`,
        409,
      );
    }
    let code = generateRandomPairingCode();
    while (mockDb.pairings.some((p) => p.pairingCode === code)) {
      code = generateRandomPairingCode();
    }
    const existingPending = mockDb.pairings.find(
      (p) =>
        p.userId === input.userId &&
        (input.deviceId ? p.deviceId === input.deviceId : true) &&
        !p.isUsed,
    );

    if (existingPending) {
      existingPending.pairingCode = code;
      existingPending.minor = {
        childName: minor.childName ?? existingPending.minor?.childName ?? '',
        gender: String(minor.gender ?? existingPending.minor?.gender ?? 'NO_INFORMADO'),
        personType: String(minor.personType ?? existingPending.minor?.personType ?? 'MENOR'),
        birthDate: minor.birthDate ?? existingPending.minor?.birthDate ?? '',
        phone: minor.phone ?? existingPending.minor?.phone ?? '',
      };
      existingPending.expiresAt = expiresAt;
      return { pairingCode: code, expiresAt };
    }

    mockDb.pairings.push({
      id: `pair-mock-${Date.now()}`,
      userId: input.userId,
      deviceId: input.deviceId || null,
      pairingCode: code,
      isUsed: false,
      minor: {
        childName: minor.childName ?? '',
        gender: String(minor.gender ?? 'NO_INFORMADO'),
        personType: String(minor.personType ?? 'MENOR'),
        birthDate: minor.birthDate ?? '',
        phone: minor.phone ?? '',
      },
      expiresAt,
      createdAt: new Date(),
    });

    return { pairingCode: code, expiresAt };
  }

  let targetDevice: {
    id: string;
    childName: string | null;
    gender: Gender | null;
    personType: PersonType | null;
    birthDate: Date | null;
    phone: string | null;
  } | null = null;

  if (input.deviceId) {
    targetDevice = await prisma.device.findFirst({
      where: {
        userId: input.userId,
        isActive: true,
        OR: [{ id: input.deviceId }, { deviceUuid: input.deviceId }],
      },
      select: {
        id: true,
        childName: true,
        gender: true,
        personType: true,
        birthDate: true,
        phone: true,
      },
    });
    if (!targetDevice) {
      throw new AppError('Dispositivo no encontrado para regenerar código', 404);
    }
  } else {
    const linked = await prisma.device.count({
      where: { userId: input.userId, isActive: true },
    });
    if (linked >= MAX_DEVICES_PER_USER) {
      throw new AppError(
        `Alcanzaste el máximo de ${MAX_DEVICES_PER_USER} dispositivos vinculados`,
        409,
      );
    }
  }

  let code = generateRandomPairingCode();
  while (await prisma.devicePairing.findUnique({ where: { pairingCode: code } })) {
    code = generateRandomPairingCode();
  }

  const parsedBirthDate = input.birthDate
    ? parseBirthDate(input.birthDate)
    : targetDevice?.birthDate ?? null;

  const minorData = {
    childName: input.childName ?? targetDevice?.childName ?? null,
    gender: normalizedGender ?? targetDevice?.gender ?? null,
    personType: normalizedPersonType ?? targetDevice?.personType ?? null,
    birthDate: parsedBirthDate,
    phone: input.phone ?? targetDevice?.phone ?? null,
  };

  const existingPending = await prisma.devicePairing.findFirst({
    where: {
      userId: input.userId,
      isUsed: false,
      ...(targetDevice ? { deviceId: targetDevice.id } : { deviceId: null }),
    },
    orderBy: { createdAt: 'desc' },
  });

  if (existingPending) {
    const updated = await prisma.devicePairing.update({
      where: { id: existingPending.id },
      data: {
        pairingCode: code,
        expiresAt,
        ...(targetDevice && { deviceId: targetDevice.id }),
        ...minorData,
      },
    });
    return { pairingCode: updated.pairingCode, expiresAt: updated.expiresAt };
  }

  const pairing = await prisma.devicePairing.create({
    data: {
      userId: input.userId,
      deviceId: targetDevice?.id || null,
      pairingCode: code,
      expiresAt,
      ...minorData,
    },
  });

  return { pairingCode: pairing.pairingCode, expiresAt: pairing.expiresAt };
}

/**
 * Confirma el pareamiento desde el dispositivo protegido utilizando el código ingresado.
 */
export async function confirmPairing(input: ConfirmPairingInput) {
  if (env.USE_MOCK_DATA) {
    const pairing = mockDb.pairings.find((p) => p.pairingCode === input.pairingCode);

    if (!pairing || pairing.isUsed) {
      if (pairing && pairing.isUsed && pairing.deviceId) {
        const linkedDev = mockDb.devices.find((d) => d.id === pairing.deviceId);
        if (linkedDev && linkedDev.deviceUuid === input.deviceUuid) {
          const mockUser = mockDb.users.find((u) => u.id === pairing.userId);
          return {
            message: 'Dispositivo vinculado con éxito',
            deviceId: linkedDev.id,
            deviceUuid: linkedDev.deviceUuid,
            deviceName: linkedDev.deviceName,
            childName: linkedDev.childName || linkedDev.deviceName,
            phone: linkedDev.phone || null,
            personType: linkedDev.personType || 'MENOR',
            tutorName: mockUser?.fullName || null,
          };
        }
      }
      throw new AppError('Código de pareamiento inválido o ya utilizado', 400);
    }

    let device =
      (pairing.deviceId
        ? mockDb.devices.find((d) => d.id === pairing.deviceId)
        : undefined) ||
      mockDb.devices.find((d) => d.deviceUuid === input.deviceUuid);

    if (device) {
      device.userId = pairing.userId;
      device.deviceUuid = input.deviceUuid;
      device.deviceName = input.deviceName;
      device.childName = pairing.minor?.childName || input.childName || device.childName;
      device.gender = pairing.minor?.gender ?? device.gender;
      device.personType = pairing.minor?.personType ?? device.personType;
      device.birthDate = pairing.minor?.birthDate ?? device.birthDate;
      device.phone = pairing.minor?.phone ?? device.phone;
      device.model = input.model || device.model;
      device.osVersion = input.osVersion || device.osVersion;
      device.appVersion = input.appVersion || device.appVersion;
      device.isActive = true;
      device.lastSeenAt = new Date();
    } else {
      const newDevice: MockDevice = {
        id: `dev-mock-${Date.now()}`,
        userId: pairing.userId,
        deviceUuid: input.deviceUuid,
        deviceName: input.deviceName,
        childName: pairing.minor?.childName || input.childName || 'Menor Protegido',
        gender: pairing.minor?.gender,
        personType: pairing.minor?.personType,
        birthDate: pairing.minor?.birthDate,
        phone: pairing.minor?.phone,
        model: input.model || 'Android Device',
        osVersion: input.osVersion || 'Android 14',
        appVersion: input.appVersion || '1.0.0',
        isActive: true,
        lastSeenAt: new Date(),
        createdAt: new Date(),
        status: {
          effectiveStatus: 'ACTIVE',
          vpnActive: true,
          permissionsOk: true,
          batteryLevel: 90,
          isCharging: false,
          blocklistVersion: 4,
          appVersion: input.appVersion || '1.0.0',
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
      mockDb.devices.push(newDevice);
      device = newDevice;
    }

    pairing.isUsed = true;
    pairing.deviceId = device.id;

    const mockUser = mockDb.users.find((u) => u.id === pairing.userId);
    const linkedName = device.childName || device.deviceName;

    notificationService.sendDeviceLinkedAlert(pairing.userId, linkedName).catch(() => {});

    if (mockUser?.email) {
      const tpl = getDeviceLinkedEmail({
        displayName: mockUser.fullName,
        protectedName: linkedName,
        link: 'baprotege://activity',
      });
      await emailService
        .sendEmail(mockUser.email, tpl.subject, tpl.text, tpl.html)
        .catch(() => {});
    }

    return {
      message: 'Dispositivo vinculado con éxito',
      deviceId: device.id,
      deviceUuid: device.deviceUuid,
      deviceName: device.deviceName,
      childName: device.childName || device.deviceName,
      phone: device.phone || null,
      personType: device.personType || 'MENOR',
      tutorName: mockUser?.fullName || null,
    };
  }

  const { pairing, device, alreadyPaired } = await prisma.$transaction(async (tx) => {
    const claimed = await tx.devicePairing.updateMany({
      where: { pairingCode: input.pairingCode, isUsed: false },
      data: { isUsed: true },
    });
    if (claimed.count === 0) {
      const existingPairing = await tx.devicePairing.findUnique({
        where: { pairingCode: input.pairingCode },
      });

      if (existingPairing && existingPairing.isUsed && existingPairing.deviceId) {
        const linkedDevice = await tx.device.findUnique({
          where: { id: existingPairing.deviceId },
        });

        if (linkedDevice && linkedDevice.deviceUuid === input.deviceUuid) {
          return {
            pairing: existingPairing,
            device: linkedDevice,
            alreadyPaired: true,
          };
        }
      }

      throw new AppError('Código de pareamiento inválido o ya utilizado', 400);
    }

    const pairing = await tx.devicePairing.findUniqueOrThrow({
      where: { pairingCode: input.pairingCode },
    });

    const precreatedDevice = pairing.deviceId
      ? await tx.device.findUnique({ where: { id: pairing.deviceId } })
      : null;

    const existingByUuid = await tx.device.findUnique({
      where: { deviceUuid: input.deviceUuid },
    });

    if (precreatedDevice && existingByUuid && existingByUuid.id !== precreatedDevice.id) {
      await tx.device.update({
        where: { id: existingByUuid.id },
        data: {
          isActive: false,
          deviceUuid: `retired-${existingByUuid.id}-${Date.now()}`,
        },
      });
    }

    let device = precreatedDevice || existingByUuid;

    if (device) {
      device = await tx.device.update({
        where: { id: device.id },
        data: {
          userId: pairing.userId,
          deviceUuid: input.deviceUuid,
          deviceName: input.deviceName,
          childName: pairing.childName || input.childName || device.childName,
          gender: pairing.gender ?? device.gender,
          personType: pairing.personType ?? device.personType,
          birthDate: pairing.birthDate ?? device.birthDate,
          phone: pairing.phone ?? device.phone,
          model: input.model || device.model,
          osVersion: input.osVersion || device.osVersion,
          appVersion: input.appVersion || device.appVersion,
          isActive: true,
          lastSeenAt: new Date(),
        },
      });

      await tx.deviceStatus.upsert({
        where: { deviceId: device.id },
        update: {
          effectiveStatus: 'ACTIVE',
          lastHeartbeatAt: new Date(),
        },
        create: {
          deviceId: device.id,
          effectiveStatus: 'ACTIVE',
          vpnActive: false,
          permissionsOk: false,
        },
      });
    } else {
      device = await tx.device.create({
        data: {
          userId: pairing.userId,
          deviceUuid: input.deviceUuid,
          deviceName: input.deviceName,
          childName: pairing.childName || input.childName,
          gender: pairing.gender,
          personType: pairing.personType,
          birthDate: pairing.birthDate,
          phone: pairing.phone,
          model: input.model,
          osVersion: input.osVersion,
          appVersion: input.appVersion,
          config: {
            create: {
              protectionEnabled: true,
              blockGambling: true,
              blockCustomList: true,
            },
          },
          status: {
            create: {
              effectiveStatus: 'ACTIVE',
              vpnActive: false,
              permissionsOk: false,
            },
          },
        },
      });
    }

    await tx.devicePairing.update({
      where: { id: pairing.id },
      data: { deviceId: device.id },
    });

    return { pairing, device, alreadyPaired: false };
  });

  if (!alreadyPaired) {
    const linkedName = device.childName || device.deviceName;
    notificationService.sendDeviceLinkedAlert(pairing.userId, linkedName).catch(() => {});

    prisma.user
      .findUnique({ where: { id: pairing.userId } })
      .then((user) => {
        if (user?.email) {
          const tpl = getDeviceLinkedEmail({
            displayName: user.fullName,
            protectedName: linkedName,
            link: 'baprotege://activity',
          });
          emailService.sendEmail(user.email, tpl.subject, tpl.text, tpl.html).catch(() => {});
        }
      })
      .catch(() => {});
  }

  const tutor = await prisma.user.findUnique({
    where: { id: pairing.userId },
    select: { fullName: true },
  });

  return {
    message: 'Dispositivo vinculado con éxito',
    deviceId: device.id,
    deviceUuid: device.deviceUuid,
    deviceName: device.deviceName,
    childName: device.childName || device.deviceName,
    phone: device.phone || null,
    personType: device.personType || pairing.personType || 'MENOR',
    tutorName: tutor?.fullName || null,
  };
}
