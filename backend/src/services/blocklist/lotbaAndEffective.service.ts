// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Lista Oficial LOTBA y Consolidación por Dispositivo
// Archivo: src/services/blocklist/lotbaAndEffective.service.ts
// Descripción: Gestión de la lista oficial LOTBA, lista personalizada canónica y reglas efectivas.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import {
  resolveLimitForDevice,
  ruleAppliesToDevice,
  SAFE_PLATFORM_DOMAINS,
} from './blocklist.helpers.js';

/**
 * Obtiene o inicializa la lista oficial de LOTBA (Lotería de la Ciudad de Buenos Aires).
 */
export async function getOfficialLotbaList() {
  if (env.USE_MOCK_DATA) {
    const official = mockDb.blocklists.find((b) => b.type === 'OFFICIAL_LOTBA');
    return official || mockDb.blocklists[0];
  }

  let officialList = await prisma.blocklist.findFirst({
    where: { type: 'OFFICIAL_LOTBA' },
    include: {
      domains: {
        where: { isActive: true },
        select: { id: true, domain: true, category: true },
      },
    },
  });

  if (!officialList) {
    officialList = await prisma.blocklist.create({
      data: {
        name: 'Lista Oficial LOTBA - Sitios No Autorizados',
        description:
          'Dominios de apuestas y juegos de azar no autorizados por la Ciudad de Buenos Aires',
        type: 'OFFICIAL_LOTBA',
        version: 1,
        domains: {
          create: [
            { domain: 'apuestas-online-ilegal.bet', category: 'GAMBLING' },
            { domain: 'casino-sin-licencia.com', category: 'GAMBLING' },
            { domain: 'juegos-azar-clandestino.net', category: 'GAMBLING' },
            { domain: 'slot-virtual-no-autorizado.xyz', category: 'GAMBLING' },
          ],
        },
      },
      include: {
        domains: {
          where: { isActive: true },
          select: { id: true, domain: true, category: true },
        },
      },
    });
  }

  return {
    ...officialList,
    domains: officialList.domains.filter(
      (d) => !SAFE_PLATFORM_DOMAINS.has(d.domain.toLowerCase().trim()),
    ),
  };
}

/**
 * Obtiene todas las reglas de bloqueo consolidadas aplicables a un dispositivo
 * (LOTBA + Dominios Personalizados + Aplicaciones Personalizadas con límites diarios).
 */
export async function getEffectiveBlocklistForDevice(deviceUuid: string) {
  if (env.USE_MOCK_DATA) {
    const device = mockDb.devices.find(
      (d) => d.deviceUuid === deviceUuid || d.id === deviceUuid,
    );
    if (!device) {
      throw new AppError('Dispositivo no encontrado', 404);
    }

    const lotbaList = await getOfficialLotbaList();
    const lotbaDomains: string[] =
      device.config?.blockGambling !== false ? lotbaList.domains.map((d) => d.domain) : [];

    let customVersion = 1;
    let applicableDomains: any[] = [];
    let applicableApps: any[] = [];

    if (device.config?.blockCustomList !== false && device.userId) {
      const custom = mockDb.blocklists.find(
        (b) => b.userId === device.userId && b.type === 'CUSTOM',
      );
      if (custom) {
        customVersion = custom.version;
        applicableDomains = (custom.domains || []).filter((d) => ruleAppliesToDevice(d, device));
        applicableApps = (custom.apps || [])
          .filter((a) => ruleAppliesToDevice(a, device))
          .map((a) => ({
            ...a,
            dailyLimitMinutes: resolveLimitForDevice(a, device),
          }));
      }
    }

    const uniqueDomains = Array.from(
      new Set([...lotbaDomains, ...applicableDomains.map((d) => d.domain)]),
    );

    return {
      version: lotbaList.version * 1000 + customVersion,
      lotbaVersion: lotbaList.version,
      customVersion,
      lotbaDomains,
      domains: uniqueDomains,
      customDomains: applicableDomains,
      customApps: applicableApps,
      totalCount: uniqueDomains.length,
    };
  }

  const device = await prisma.device.findFirst({
    where: {
      OR: [{ deviceUuid }, { id: deviceUuid }],
    },
    include: {
      user: true,
      config: true,
    },
  });

  if (!device) {
    throw new AppError('Dispositivo no encontrado', 404);
  }

  const lotbaList = await getOfficialLotbaList();
  const lotbaDomains: string[] =
    device.config?.blockGambling !== false ? lotbaList.domains.map((d) => d.domain) : [];

  let customVersion = 1;
  let applicableDomains: Array<{
    id: string;
    domain: string;
    category: string | null;
    isActive: boolean;
    applyToAll: boolean;
    deviceIds: string[];
    createdBy: string | null;
    createdByName: string | null;
    sourceDeviceId: string | null;
    createdAt: Date;
  }> = [];
  let applicableApps: Array<{
    id: string;
    appName: string;
    packageName: string;
    category: string | null;
    isActive: boolean;
    applyToAll: boolean;
    deviceIds: string[];
    dailyLimitMinutes: number | undefined;
    deviceLimits: Record<string, number> | undefined;
    createdBy: string | null;
    createdByName: string | null;
    sourceDeviceId: string | null;
    createdAt: Date;
  }> = [];

  if (device.config?.blockCustomList !== false && device.userId) {
    const customList = await prisma.blocklist.findFirst({
      where: { userId: device.userId, type: 'CUSTOM' },
      include: {
        domains: {
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
        },
        apps: {
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (customList) {
      customVersion = customList.version;
      applicableDomains = customList.domains.filter((d) => ruleAppliesToDevice(d, device));
      applicableApps = customList.apps
        .filter((a) => ruleAppliesToDevice(a, device))
        .map((a) => ({
          id: a.id,
          appName: a.appName,
          packageName: a.packageName,
          category: a.category,
          isActive: a.isActive,
          applyToAll: a.applyToAll,
          deviceIds: a.deviceIds,
          dailyLimitMinutes: resolveLimitForDevice(a, device),
          deviceLimits:
            a.deviceLimits && typeof a.deviceLimits === 'object'
              ? (a.deviceLimits as Record<string, number>)
              : undefined,
          createdBy: a.createdBy,
          createdByName: a.createdByName,
          sourceDeviceId: a.sourceDeviceId,
          createdAt: a.createdAt,
        }));
    }
  }

  const uniqueDomains = Array.from(
    new Set([...lotbaDomains, ...applicableDomains.map((d) => d.domain)]),
  );
  const combinedVersion = lotbaList.version * 1000 + customVersion;

  return {
    version: combinedVersion,
    lotbaVersion: lotbaList.version,
    customVersion,
    lotbaDomains,
    domains: uniqueDomains,
    customDomains: applicableDomains,
    customApps: applicableApps,
    totalCount: uniqueDomains.length,
  };
}

/**
 * Obtiene la lista personalizada completa (sitios + apps) de un responsable.
 */
export async function getUserCustomList(userId: string) {
  if (env.USE_MOCK_DATA) {
    let custom = mockDb.blocklists.find((b) => b.userId === userId && b.type === 'CUSTOM');
    if (!custom) {
      custom = {
        id: `list-custom-${Date.now()}`,
        userId,
        name: 'Mi Lista Personalizada',
        description: 'Dominios y aplicaciones adicionales definidos por el responsable',
        type: 'CUSTOM',
        version: 1,
        domains: [],
        apps: [],
      };
      mockDb.blocklists.push(custom);
    }
    if (!custom.apps) custom.apps = [];
    return custom;
  }

  const lists = await prisma.blocklist.findMany({
    where: { userId, type: 'CUSTOM' },
    orderBy: { createdAt: 'asc' },
    include: {
      domains: { orderBy: { createdAt: 'desc' } },
      apps: { orderBy: { createdAt: 'desc' } },
    },
  });

  if (lists.length === 0) {
    return prisma.blocklist.create({
      data: {
        userId,
        name: 'Mi Lista Personalizada',
        description: 'Dominios y aplicaciones adicionales definidos por el responsable',
        type: 'CUSTOM',
        version: 1,
      },
      include: {
        domains: true,
        apps: true,
      },
    });
  }

  const canonical = lists[0];
  for (const dup of lists.slice(1)) {
    await prisma.blocklistDomain.updateMany({
      where: { blocklistId: dup.id },
      data: { blocklistId: canonical.id },
    });
    await prisma.blocklistApp.updateMany({
      where: { blocklistId: dup.id },
      data: { blocklistId: canonical.id },
    });
    await prisma.blocklist.delete({ where: { id: dup.id } });
  }

  const customList = await prisma.blocklist.findUnique({
    where: { id: canonical.id },
    include: {
      domains: { orderBy: { createdAt: 'desc' } },
      apps: { orderBy: { createdAt: 'desc' } },
    },
  });

  return customList!;
}
