// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — CRUD de Aplicaciones Personalizadas
// Archivo: src/services/blocklist/customApps.service.ts
// Descripción: Alta, actualización y eliminación de aplicaciones bloqueadas y sus límites diarios.
// ==============================================================================

import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { AppError } from '../../middlewares/error.middleware.js';
import {
  normalizeDailyLimit,
  normalizeDeviceIds,
  normalizeDeviceLimits,
  normalizePackageName,
} from './blocklist.helpers.js';
import { getUserCustomList } from './lotbaAndEffective.service.js';
import {
  AddCustomAppInput,
  BlockOrigin,
  RemoveCustomAppInput,
  UpdateCustomAppInput,
} from './types.js';

/**
 * Agrega una aplicación bloqueada / con límite diario a la lista personalizada del responsable.
 */
export async function addCustomApp(input: AddCustomAppInput) {
  const list = await getUserCustomList(input.userId);
  const cleanName = input.appName.trim();
  if (!cleanName) {
    throw new AppError('El nombre de la aplicación es requerido', 400);
  }

  const cleanPkg = normalizePackageName(cleanName, input.packageName);
  const applyToAll = input.applyToAll !== undefined ? Boolean(input.applyToAll) : true;
  const deviceIds = normalizeDeviceIds(input.deviceIds);
  const dailyLimitMinutes = normalizeDailyLimit(input.dailyLimitMinutes);
  const deviceLimits = normalizeDeviceLimits(input.deviceLimits);
  const createdBy: BlockOrigin =
    input.createdBy === 'ADULTO_PROTEGIDO' ? 'ADULTO_PROTEGIDO' : 'RESPONSABLE';

  if (env.USE_MOCK_DATA) {
    const apps = (list as any).apps || ((list as any).apps = []);
    const exists = apps.some(
      (a: any) =>
        a.packageName.toLowerCase() === cleanPkg ||
        a.appName.trim().toLowerCase() === cleanName.toLowerCase(),
    );
    if (exists) {
      throw new AppError('La aplicación ya se encuentra en tu lista de restricción', 409);
    }

    const newApp = {
      id: `app-${crypto.randomUUID()}`,
      blocklistId: list.id,
      appName: cleanName,
      packageName: cleanPkg,
      category: input.category || 'Personalizado',
      isActive: true,
      applyToAll,
      deviceIds,
      dailyLimitMinutes,
      deviceLimits,
      createdBy,
      createdByName: input.createdByName || null,
      sourceDeviceId: input.sourceDeviceId || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    apps.unshift(newApp);
    list.version += 1;
    return newApp;
  }

  const existingApps = await prisma.blocklistApp.findMany({
    where: { blocklistId: list.id },
    select: { id: true, appName: true, packageName: true },
  });

  const isDuplicate = existingApps.some(
    (a) =>
      a.packageName.toLowerCase() === cleanPkg ||
      a.appName.trim().toLowerCase() === cleanName.toLowerCase(),
  );
  if (isDuplicate) {
    throw new AppError('La aplicación ya se encuentra en tu lista de restricción', 409);
  }

  const newApp = await prisma.blocklistApp.create({
    data: {
      blocklistId: list.id,
      appName: cleanName,
      packageName: cleanPkg,
      category: input.category || 'Personalizado',
      applyToAll,
      deviceIds,
      dailyLimitMinutes,
      deviceLimits: deviceLimits ?? Prisma.DbNull,
      createdBy,
      createdByName: input.createdByName || null,
      sourceDeviceId: input.sourceDeviceId || null,
    },
  });

  await prisma.blocklist.update({
    where: { id: list.id },
    data: { version: { increment: 1 } },
  });

  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: 'ADD_CUSTOM_APP',
      details: {
        appName: cleanName,
        packageName: cleanPkg,
        applyToAll,
        deviceIds,
        dailyLimitMinutes,
        createdBy,
        sourceDeviceId: input.sourceDeviceId || null,
      },
    },
  });

  return newApp;
}

/**
 * Actualiza una aplicación bloqueada en la lista personalizada del responsable.
 */
export async function updateCustomApp(input: UpdateCustomAppInput) {
  const list = await getUserCustomList(input.userId);
  const cleanName = input.appName !== undefined ? input.appName.trim() : undefined;
  if (cleanName !== undefined && !cleanName) {
    throw new AppError('El nombre de la aplicación no puede estar vacío', 400);
  }

  const normalizedDeviceIds =
    input.deviceIds !== undefined ? normalizeDeviceIds(input.deviceIds) : undefined;
  const hasDailyLimit = Object.prototype.hasOwnProperty.call(input, 'dailyLimitMinutes');
  const normalizedDailyLimit = hasDailyLimit
    ? normalizeDailyLimit(input.dailyLimitMinutes)
    : undefined;
  const hasDeviceLimits = Object.prototype.hasOwnProperty.call(input, 'deviceLimits');
  const normalizedDeviceLimits = hasDeviceLimits
    ? normalizeDeviceLimits(input.deviceLimits)
    : undefined;

  if (env.USE_MOCK_DATA) {
    const apps = (list as any).apps || [];
    const app = apps.find((a: any) => a.id === input.appId);
    if (!app) {
      throw new AppError('Aplicación no encontrada en su lista', 404);
    }

    const nextPkg =
      input.packageName !== undefined
        ? normalizePackageName(cleanName || app.appName, input.packageName)
        : app.packageName;
    const nextName = cleanName ?? app.appName;

    const duplicate = apps.some(
      (a: any) =>
        a.id !== input.appId &&
        (a.packageName.toLowerCase() === nextPkg ||
          a.appName.trim().toLowerCase() === nextName.toLowerCase()),
    );
    if (duplicate) {
      throw new AppError('La aplicación ya se encuentra en tu lista de restricción', 409);
    }

    if (cleanName !== undefined) app.appName = cleanName;
    if (input.packageName !== undefined) app.packageName = nextPkg;
    if (input.category !== undefined) app.category = input.category;
    if (input.isActive !== undefined) app.isActive = input.isActive;
    if (input.applyToAll !== undefined) app.applyToAll = input.applyToAll;
    if (normalizedDeviceIds !== undefined) app.deviceIds = normalizedDeviceIds;
    if (hasDailyLimit) app.dailyLimitMinutes = normalizedDailyLimit;
    if (hasDeviceLimits) app.deviceLimits = normalizedDeviceLimits;
    app.updatedAt = new Date();
    list.version += 1;
    return app;
  }

  const appRecord = await prisma.blocklistApp.findFirst({
    where: { id: input.appId, blocklistId: list.id },
  });

  if (!appRecord) {
    throw new AppError('Aplicación no encontrada en su lista', 404);
  }

  const nextName = cleanName ?? appRecord.appName;
  const nextPkg =
    input.packageName !== undefined
      ? normalizePackageName(nextName, input.packageName)
      : appRecord.packageName;

  if (nextName !== appRecord.appName || nextPkg !== appRecord.packageName) {
    const existingApps = await prisma.blocklistApp.findMany({
      where: { blocklistId: list.id, NOT: { id: appRecord.id } },
      select: { id: true, appName: true, packageName: true },
    });
    const isDuplicate = existingApps.some(
      (a) =>
        a.packageName.toLowerCase() === nextPkg ||
        a.appName.trim().toLowerCase() === nextName.toLowerCase(),
    );
    if (isDuplicate) {
      throw new AppError('La aplicación ya se encuentra en tu lista de restricción', 409);
    }
  }

  const updated = await prisma.blocklistApp.update({
    where: { id: appRecord.id },
    data: {
      ...(cleanName !== undefined ? { appName: cleanName } : {}),
      ...(input.packageName !== undefined ? { packageName: nextPkg } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.applyToAll !== undefined ? { applyToAll: input.applyToAll } : {}),
      ...(normalizedDeviceIds !== undefined ? { deviceIds: normalizedDeviceIds } : {}),
      ...(hasDailyLimit ? { dailyLimitMinutes: normalizedDailyLimit } : {}),
      ...(hasDeviceLimits ? { deviceLimits: normalizedDeviceLimits ?? Prisma.DbNull } : {}),
    },
  });

  await prisma.blocklist.update({
    where: { id: list.id },
    data: { version: { increment: 1 } },
  });

  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: 'UPDATE_CUSTOM_APP',
      details: {
        appId: appRecord.id,
        changes: {
          appName: cleanName,
          category: input.category,
          isActive: input.isActive,
          applyToAll: input.applyToAll,
          deviceIds: normalizedDeviceIds,
          dailyLimitMinutes: hasDailyLimit ? normalizedDailyLimit : undefined,
        },
      },
    },
  });

  return updated;
}

/**
 * Elimina una aplicación de la lista personalizada del responsable.
 */
export async function removeCustomApp(input: RemoveCustomAppInput) {
  const list = await getUserCustomList(input.userId);

  if (env.USE_MOCK_DATA) {
    const apps = (list as any).apps || [];
    const idx = apps.findIndex((a: any) => a.id === input.appId);
    if (idx === -1) {
      throw new AppError('Aplicación no encontrada en su lista', 404);
    }
    apps.splice(idx, 1);
    list.version += 1;
    return { message: 'Aplicación eliminada correctamente' };
  }

  const appRecord = await prisma.blocklistApp.findFirst({
    where: { id: input.appId, blocklistId: list.id },
  });

  if (!appRecord) {
    throw new AppError('Aplicación no encontrada en su lista', 404);
  }

  await prisma.blocklistApp.delete({
    where: { id: appRecord.id },
  });

  await prisma.blocklist.update({
    where: { id: list.id },
    data: { version: { increment: 1 } },
  });

  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: 'REMOVE_CUSTOM_APP',
      details: { appName: appRecord.appName, packageName: appRecord.packageName },
    },
  });

  return { message: 'Aplicación eliminada correctamente' };
}
