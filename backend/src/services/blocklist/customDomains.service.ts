// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — CRUD de Dominios Personalizados
// Archivo: src/services/blocklist/customDomains.service.ts
// Descripción: Alta, actualización y eliminación de dominios personalizados en listas de bloqueo.
// ==============================================================================

import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { normalizeDomain } from '../../utils/domain.js';
import { normalizeDeviceIds } from './blocklist.helpers.js';
import { getUserCustomList } from './lotbaAndEffective.service.js';
import {
  AddCustomDomainInput,
  BlockOrigin,
  RemoveCustomDomainInput,
  UpdateCustomDomainInput,
} from './types.js';

/**
 * Agrega un nuevo dominio a la lista personalizada del responsable e incrementa la versión.
 */
export async function addCustomDomain(input: AddCustomDomainInput) {
  const list = await getUserCustomList(input.userId);
  const cleanDomain = normalizeDomain(input.domain);

  if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanDomain)) {
    throw new AppError('Formato de dominio no válido (ejemplo: sitio.com)', 400);
  }

  const applyToAll = input.applyToAll !== undefined ? Boolean(input.applyToAll) : true;
  const deviceIds = normalizeDeviceIds(input.deviceIds);
  const createdBy: BlockOrigin =
    input.createdBy === 'ADULTO_PROTEGIDO' ? 'ADULTO_PROTEGIDO' : 'RESPONSABLE';

  if (env.USE_MOCK_DATA) {
    const exists = (list.domains as any[]).some((d) => d.domain === cleanDomain);
    if (exists) {
      throw new AppError('El dominio ya se encuentra en la lista personalizada', 409);
    }
    const newDom = {
      id: `dom-${crypto.randomUUID()}`,
      blocklistId: list.id,
      domain: cleanDomain,
      category: input.category || 'CUSTOM',
      isActive: true,
      applyToAll,
      deviceIds,
      createdBy,
      createdByName: input.createdByName || null,
      sourceDeviceId: input.sourceDeviceId || null,
      createdAt: new Date(),
    };
    (list.domains as any[]).unshift(newDom);
    list.version += 1;
    return newDom;
  }

  const existingDomain = await prisma.blocklistDomain.findUnique({
    where: {
      blocklistId_domain: {
        blocklistId: list.id,
        domain: cleanDomain,
      },
    },
  });

  if (existingDomain) {
    throw new AppError('El dominio ya se encuentra en la lista personalizada', 409);
  }

  const newDomain = await prisma.blocklistDomain.create({
    data: {
      blocklistId: list.id,
      domain: cleanDomain,
      category: input.category || 'CUSTOM',
      applyToAll,
      deviceIds,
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
      action: 'ADD_CUSTOM_DOMAIN',
      details: {
        domain: cleanDomain,
        applyToAll,
        deviceIds,
        createdBy,
        sourceDeviceId: input.sourceDeviceId || null,
      },
    },
  });

  return newDomain;
}

/**
 * Actualiza un dominio de la lista personalizada del responsable.
 */
export async function updateCustomDomain(input: UpdateCustomDomainInput) {
  const list = await getUserCustomList(input.userId);

  let cleanDomain: string | undefined;
  if (input.domain !== undefined) {
    cleanDomain = normalizeDomain(input.domain);
    if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanDomain)) {
      throw new AppError('Formato de dominio no válido (ejemplo: sitio.com)', 400);
    }
  }

  const normalizedDeviceIds =
    input.deviceIds !== undefined ? normalizeDeviceIds(input.deviceIds) : undefined;

  if (env.USE_MOCK_DATA) {
    const dom = (list.domains as any[]).find((d) => d.id === input.domainId);
    if (!dom) {
      throw new AppError('Dominio no encontrado en su lista', 404);
    }

    if (cleanDomain && cleanDomain !== dom.domain) {
      const exists = (list.domains as any[]).some(
        (d) => d.id !== input.domainId && d.domain === cleanDomain,
      );
      if (exists) {
        throw new AppError('El dominio ya se encuentra en la lista personalizada', 409);
      }
      dom.domain = cleanDomain;
    }
    if (input.category !== undefined) dom.category = input.category;
    if (input.isActive !== undefined) dom.isActive = input.isActive;
    if (input.applyToAll !== undefined) dom.applyToAll = input.applyToAll;
    if (normalizedDeviceIds !== undefined) dom.deviceIds = normalizedDeviceIds;
    list.version += 1;
    return dom;
  }

  const domainRecord = await prisma.blocklistDomain.findFirst({
    where: { id: input.domainId, blocklistId: list.id },
  });

  if (!domainRecord) {
    throw new AppError('Dominio no encontrado en su lista', 404);
  }

  if (cleanDomain && cleanDomain !== domainRecord.domain) {
    const duplicate = await prisma.blocklistDomain.findUnique({
      where: {
        blocklistId_domain: {
          blocklistId: list.id,
          domain: cleanDomain,
        },
      },
    });
    if (duplicate && duplicate.id !== domainRecord.id) {
      throw new AppError('El dominio ya se encuentra en la lista personalizada', 409);
    }
  }

  const updated = await prisma.blocklistDomain.update({
    where: { id: domainRecord.id },
    data: {
      ...(cleanDomain ? { domain: cleanDomain } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.applyToAll !== undefined ? { applyToAll: input.applyToAll } : {}),
      ...(normalizedDeviceIds !== undefined ? { deviceIds: normalizedDeviceIds } : {}),
    },
  });

  await prisma.blocklist.update({
    where: { id: list.id },
    data: { version: { increment: 1 } },
  });

  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: 'UPDATE_CUSTOM_DOMAIN',
      details: {
        domainId: domainRecord.id,
        changes: {
          domain: cleanDomain,
          category: input.category,
          isActive: input.isActive,
          applyToAll: input.applyToAll,
          deviceIds: normalizedDeviceIds,
        },
      },
    },
  });

  return updated;
}

/**
 * Elimina un dominio de la lista personalizada del responsable.
 */
export async function removeCustomDomain(input: RemoveCustomDomainInput) {
  const list = await getUserCustomList(input.userId);

  if (env.USE_MOCK_DATA) {
    const idx = list.domains.findIndex((d) => d.id === input.domainId);
    if (idx === -1) {
      throw new AppError('Dominio no encontrado en su lista', 404);
    }
    list.domains.splice(idx, 1);
    list.version += 1;
    return { message: 'Dominio eliminado correctamente' };
  }

  const domain = await prisma.blocklistDomain.findFirst({
    where: { id: input.domainId, blocklistId: list.id },
  });

  if (!domain) {
    throw new AppError('Dominio no encontrado en su lista', 404);
  }

  await prisma.blocklistDomain.delete({
    where: { id: domain.id },
  });

  await prisma.blocklist.update({
    where: { id: list.id },
    data: { version: { increment: 1 } },
  });

  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: 'REMOVE_CUSTOM_DOMAIN',
      details: { domain: domain.domain },
    },
  });

  return { message: 'Dominio eliminado correctamente' };
}
