// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Resumen y Línea de Tiempo de Métricas
// Archivo: src/services/metrics/summaryAndTimeline.service.ts
// Descripción: Agregaciones de resumen semanal y distribución horaria de bloqueos.
// ==============================================================================

import { ProtectionStatus } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import {
  buildGroupName,
  buildSummaryResponse,
  buildTimelineResponse,
  getDayRange,
  matchesSource,
  roundTo,
} from './metrics.helpers.js';
import { TimelineInput } from './types.js';

export async function getSummary(userId: string) {
  const periodMs = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  if (env.USE_MOCK_DATA) {
    const user = mockDb.users.find((u) => u.id === userId);
    const devices = mockDb.devices.filter((d) => d.userId === userId);
    const activeDevices = devices.filter((d) => d.isActive);
    const activeDeviceIds = new Set(activeDevices.map((d) => d.id));
    const events = mockDb.blockedEvents.filter((e) => activeDeviceIds.has(e.deviceId));

    const bySource: Record<string, number> = {};
    for (const event of events) {
      bySource[event.sourceListType] = (bySource[event.sourceListType] ?? 0) + 1;
    }

    const vpnActiveDevices = activeDevices.filter((d) => d.status.vpnActive);
    const officialList = mockDb.blocklists.find((b) => b.type === 'OFFICIAL_LOTBA');

    return buildSummaryResponse({
      groupName: buildGroupName(user?.fullName),
      activeDevices: activeDevices.filter((d) => d.status.effectiveStatus === 'ACTIVE').length,
      vpnUptime:
        activeDevices.length > 0
          ? roundTo((vpnActiveDevices.length / activeDevices.length) * 100)
          : 0,
      listVersion: `v${officialList?.version ?? 1}`,
      bySource,
      totalBlocks: events.length,
      currentBlocks: events.filter((e) => e.blockedAt.getTime() >= now - periodMs).length,
      previousBlocks: events.filter(
        (e) =>
          e.blockedAt.getTime() >= now - periodMs * 2 && e.blockedAt.getTime() < now - periodMs,
      ).length,
    });
  }

  const [user, devices, officialList] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }),
    prisma.device.findMany({
      where: { userId },
      select: {
        id: true,
        isActive: true,
        status: { select: { effectiveStatus: true, vpnActive: true } },
      },
    }),
    prisma.blocklist.findFirst({
      where: { type: 'OFFICIAL_LOTBA', isActive: true },
      orderBy: { version: 'desc' },
      select: { version: true },
    }),
  ]);

  const deviceIds = devices.map((d) => d.id);
  const activeDevices = devices.filter((d) => d.isActive);
  const activeDeviceCount = activeDevices.length;
  const vpnActiveDevices = activeDevices.filter((d) => d.status?.vpnActive);
  const periodStart = new Date(now - periodMs);
  const previousStart = new Date(now - periodMs * 2);

  const [grouped, currentBlocks, previousBlocks] = await Promise.all([
    prisma.blockedEvent.groupBy({
      by: ['sourceListType'],
      where: { deviceId: { in: deviceIds } },
      _count: { _all: true },
    }),
    prisma.blockedEvent.count({
      where: { deviceId: { in: deviceIds }, blockedAt: { gte: periodStart } },
    }),
    prisma.blockedEvent.count({
      where: {
        deviceId: { in: deviceIds },
        blockedAt: { gte: previousStart, lt: periodStart },
      },
    }),
  ]);

  const bySource: Record<string, number> = {};
  let totalBlocks = 0;
  for (const row of grouped) {
    bySource[row.sourceListType] = row._count._all;
    totalBlocks += row._count._all;
  }

  return buildSummaryResponse({
    groupName: buildGroupName(user?.fullName),
    activeDevices: activeDevices.filter(
      (d) => d.status?.effectiveStatus === ProtectionStatus.ACTIVE,
    ).length,
    vpnUptime:
      activeDeviceCount > 0 ? roundTo((vpnActiveDevices.length / activeDeviceCount) * 100) : 0,
    listVersion: `v${officialList?.version ?? 1}`,
    bySource,
    totalBlocks,
    currentBlocks,
    previousBlocks,
  });
}

export async function getTimeline(input: TimelineInput) {
  const source = input.source ?? 'all';
  const { start, end } = getDayRange(input.day);

  if (env.USE_MOCK_DATA) {
    const deviceIds = new Set(
      mockDb.devices.filter((device) => device.userId === input.userId).map((device) => device.id),
    );

    const events = mockDb.blockedEvents.filter(
      (event) =>
        deviceIds.has(event.deviceId) &&
        event.blockedAt >= start &&
        event.blockedAt < end &&
        matchesSource(event.sourceListType, source),
    );

    return buildTimelineResponse(events);
  }

  const devices = await prisma.device.findMany({
    where: { userId: input.userId },
    select: { id: true },
  });
  const deviceIds = devices.map((device) => device.id);

  const events = await prisma.blockedEvent.findMany({
    where: {
      deviceId: { in: deviceIds },
      blockedAt: { gte: start, lt: end },
      ...(source !== 'all' && { sourceListType: source.toUpperCase() }),
    },
    select: { sourceListType: true, blockedAt: true },
    orderBy: { blockedAt: 'asc' },
  });

  return buildTimelineResponse(events);
}
