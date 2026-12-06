// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Actividad Consolidada y Alertas Leídas
// Archivo: src/services/metrics/activityOverview.service.ts
// Descripción: Consolidado de actividad para Responsable y por dispositivo protegido.
// ==============================================================================

import { prisma } from '../../config/database.js';
import { env } from '../../config/environment.js';
import { mockDb } from '../../config/mock-database.js';
import { AppError } from '../../middlewares/error.middleware.js';
import {
  activityStorageService,
  formatDateKey,
} from '../activity-storage.service.js';
import { classifyBlockedEvent } from './metrics.helpers.js';

/**
 * Devuelve el consolidado de Actividad para el Responsable:
 * - Pasatiempos de dispositivos protegidos (Menores y Adultos, con Racha y promedios)
 * - Uso diario de apps bloqueadas por dispositivo
 * - Últimos eventos bloqueados y alertas de seguridad
 */
export async function getActivityOverview(userId: string, dateKey: string = formatDateKey()) {
  let devices: Array<{
    id: string;
    deviceUuid: string;
    deviceName: string;
    childName: string | null;
    personType: 'MENOR' | 'ADULTO';
  }> = [];
  let rawBlockedEvents: Array<{
    id: string;
    deviceId: string;
    attemptedDomain: string;
    sourceListType: string;
    itemType?: string | null;
    blockedAt: Date;
  }> = [];
  let rawSecurityEvents: Array<{
    id: string;
    deviceId: string;
    eventType: string;
    description: string | null;
    occurredAt: Date;
    readAt: Date | null;
  }> = [];

  if (env.USE_MOCK_DATA) {
    const mockDevices = mockDb.devices.filter((d) => d.userId === userId);
    devices = mockDevices.map((d) => ({
      id: d.id,
      deviceUuid: d.deviceUuid,
      deviceName: d.deviceName,
      childName: d.childName || null,
      personType: d.personType?.toUpperCase() === 'ADULTO' ? 'ADULTO' : 'MENOR',
    }));
    const idSet = new Set(devices.map((d) => d.id));
    rawBlockedEvents = mockDb.blockedEvents
      .filter((e) => idSet.has(e.deviceId))
      .sort((a, b) => b.blockedAt.getTime() - a.blockedAt.getTime())
      .slice(0, 100);
    rawSecurityEvents = mockDb.securityEvents
      .filter((e) => idSet.has(e.deviceId))
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, 50)
      .map((e) => ({
        id: e.id,
        deviceId: e.deviceId,
        eventType: e.eventType,
        description: e.description || null,
        occurredAt: e.occurredAt,
        readAt: e.readAt ?? null,
      }));
  } else {
    const dbDevices = await prisma.device.findMany({
      where: { userId },
      select: {
        id: true,
        deviceUuid: true,
        deviceName: true,
        childName: true,
        personType: true,
      },
    });
    devices = dbDevices.map((d) => ({
      id: d.id,
      deviceUuid: d.deviceUuid,
      deviceName: d.deviceName,
      childName: d.childName,
      personType: d.personType === 'ADULTO' ? 'ADULTO' : 'MENOR',
    }));
    const deviceIds = devices.map((d) => d.id);
    if (deviceIds.length > 0) {
      const [dbBlocked, dbSecurity] = await Promise.all([
        prisma.blockedEvent.findMany({
          where: { deviceId: { in: deviceIds } },
          orderBy: { blockedAt: 'desc' },
          take: 100,
          select: {
            id: true,
            deviceId: true,
            attemptedDomain: true,
            sourceListType: true,
            itemType: true,
            blockedAt: true,
          },
        }),
        prisma.securityEvent.findMany({
          where: { deviceId: { in: deviceIds } },
          orderBy: { occurredAt: 'desc' },
          take: 50,
          select: {
            id: true,
            deviceId: true,
            eventType: true,
            description: true,
            occurredAt: true,
            readAt: true,
          },
        }),
      ]);
      rawBlockedEvents = dbBlocked;
      rawSecurityEvents = dbSecurity.map((ev) => ({
        id: ev.id,
        deviceId: ev.deviceId,
        eventType: String(ev.eventType),
        description: ev.description,
        occurredAt: ev.occurredAt,
        readAt: ev.readAt ?? null,
      }));
    }
  }

  const deviceIds = devices.map((d) => d.id);
  const deviceMap = new Map(devices.map((d) => [d.id, d]));

  const [sessions, appUsage] = await Promise.all([
    activityStorageService.listPasatiempoSessions(deviceIds, 30),
    activityStorageService.listAppUsageSnapshots(deviceIds, dateKey),
  ]);

  const pasatiemposByDevice = devices.map((dev) => {
    const devSessions = sessions.filter((s) => s.deviceId === dev.id);
    const todaySessions = devSessions.filter((s) => s.dateKey === dateKey);
    const streakDays = activityStorageService.computeStreakDays(
      devSessions,
      dev.personType,
      dateKey,
    );
    const weeklyQuizAccuracyPct = activityStorageService.computeWeeklyQuizAccuracyPct(
      devSessions,
      dateKey,
    );

    return {
      deviceId: dev.id,
      deviceUuid: dev.deviceUuid,
      deviceName: dev.childName || dev.deviceName,
      profileType: dev.personType,
      streakDays,
      weeklyQuizAccuracyPct,
      today: todaySessions,
    };
  });

  const blockedEvents = rawBlockedEvents.map((ev) => {
    const dev = deviceMap.get(ev.deviceId);
    return classifyBlockedEvent({
      ...ev,
      deviceName: dev?.childName || dev?.deviceName || 'Dispositivo',
    });
  });

  const securityEvents = rawSecurityEvents.map((ev) => {
    const dev = deviceMap.get(ev.deviceId);
    return {
      id: ev.id,
      deviceId: ev.deviceId,
      deviceName: dev?.childName || dev?.deviceName || 'Dispositivo',
      eventType: ev.eventType,
      description: ev.description || '',
      occurredAt: ev.occurredAt.toISOString(),
      readAt: ev.readAt ? ev.readAt.toISOString() : null,
    };
  });

  return {
    dateKey,
    pasatiemposByDevice,
    appUsage,
    blockedEvents,
    securityEvents,
  };
}

/**
 * Marca una alerta de seguridad como leída por el Responsable.
 * Valida propiedad del dispositivo y es idempotente si ya tenía read_at.
 */
export async function markSecurityEventAsRead(userId: string, eventId: string) {
  const now = new Date();

  if (env.USE_MOCK_DATA) {
    const event = mockDb.securityEvents.find((e) => e.id === eventId);
    if (!event) {
      return { id: eventId, readAt: now.toISOString(), persisted: false };
    }
    const ownerDevice = mockDb.devices.find(
      (d) => d.id === event.deviceId && d.userId === userId,
    );
    if (!ownerDevice) {
      throw new AppError('No tenés permisos para modificar esta alerta', 403);
    }
    if (!event.readAt) {
      event.readAt = now;
    }
    return {
      id: event.id,
      readAt: event.readAt.toISOString(),
      persisted: true,
    };
  }

  const existing = await prisma.securityEvent.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      readAt: true,
      device: { select: { userId: true } },
    },
  });

  if (!existing) {
    return { id: eventId, readAt: now.toISOString(), persisted: false };
  }

  if (existing.device.userId !== userId) {
    throw new AppError('No tenés permisos para modificar esta alerta', 403);
  }

  if (existing.readAt) {
    return {
      id: existing.id,
      readAt: existing.readAt.toISOString(),
      persisted: true,
    };
  }

  const updated = await prisma.securityEvent.update({
    where: { id: existing.id },
    data: { readAt: now },
    select: { id: true, readAt: true },
  });

  return {
    id: updated.id,
    readAt: (updated.readAt ?? now).toISOString(),
    persisted: true,
  };
}

/**
 * Devuelve métricas de Actividad específicas de un dispositivo protegido (Adulto o Menor),
 * incluyendo pasatiempos, uso diario de apps, eventos bloqueados y alertas de seguridad reales.
 */
export async function getDeviceActivity(deviceUuid: string, dateKey: string = formatDateKey()) {
  let device: {
    id: string;
    deviceUuid: string;
    deviceName: string;
    childName: string | null;
    phone: string | null;
    personType: 'MENOR' | 'ADULTO';
    tutorName: string | null;
  } | null = null;
  let rawBlockedEvents: Array<{
    id: string;
    deviceId: string;
    attemptedDomain: string;
    sourceListType: string;
    itemType?: string | null;
    blockedAt: Date;
  }> = [];
  let rawSecurityEvents: Array<{
    id: string;
    deviceId: string;
    eventType: string;
    description: string | null;
    occurredAt: Date;
    readAt: Date | null;
  }> = [];

  if (env.USE_MOCK_DATA) {
    const found = mockDb.devices.find(
      (d) => d.deviceUuid === deviceUuid || d.id === deviceUuid,
    );
    if (found) {
      const owner = mockDb.users.find((u) => u.id === found.userId);
      device = {
        id: found.id,
        deviceUuid: found.deviceUuid,
        deviceName: found.deviceName,
        childName: found.childName || null,
        phone: found.phone || null,
        personType: found.personType?.toUpperCase() === 'ADULTO' ? 'ADULTO' : 'MENOR',
        tutorName: owner?.fullName || null,
      };
      rawBlockedEvents = mockDb.blockedEvents
        .filter((e) => e.deviceId === found.id)
        .sort((a, b) => b.blockedAt.getTime() - a.blockedAt.getTime())
        .slice(0, 50);
      rawSecurityEvents = mockDb.securityEvents
        .filter((e) => e.deviceId === found.id)
        .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
        .slice(0, 50)
        .map((e) => ({
          id: e.id,
          deviceId: e.deviceId,
          eventType: e.eventType,
          description: e.description || null,
          occurredAt: e.occurredAt,
          readAt: e.readAt ?? null,
        }));
    }
  } else {
    const found = await prisma.device.findFirst({
      where: { OR: [{ deviceUuid }, { id: deviceUuid }] },
      select: {
        id: true,
        deviceUuid: true,
        deviceName: true,
        childName: true,
        phone: true,
        personType: true,
        user: {
          select: {
            fullName: true,
          },
        },
      },
    });
    if (!found) {
      throw new AppError('Dispositivo no encontrado', 404);
    }
    device = {
      id: found.id,
      deviceUuid: found.deviceUuid,
      deviceName: found.deviceName,
      childName: found.childName,
      phone: found.phone || null,
      personType: found.personType === 'ADULTO' ? 'ADULTO' : 'MENOR',
      tutorName: found.user?.fullName || null,
    };
    const [dbBlocked, dbSecurity] = await Promise.all([
      prisma.blockedEvent.findMany({
        where: { deviceId: found.id },
        orderBy: { blockedAt: 'desc' },
        take: 50,
        select: {
          id: true,
          deviceId: true,
          attemptedDomain: true,
          sourceListType: true,
          itemType: true,
          blockedAt: true,
        },
      }),
      prisma.securityEvent.findMany({
        where: { deviceId: found.id },
        orderBy: { occurredAt: 'desc' },
        take: 50,
        select: {
          id: true,
          deviceId: true,
          eventType: true,
          description: true,
          occurredAt: true,
          readAt: true,
        },
      }),
    ]);
    rawBlockedEvents = dbBlocked;
    rawSecurityEvents = dbSecurity.map((ev) => ({
      id: ev.id,
      deviceId: ev.deviceId,
      eventType: String(ev.eventType),
      description: ev.description,
      occurredAt: ev.occurredAt,
      readAt: ev.readAt ?? null,
    }));
  }

  const resolvedId = device?.id || deviceUuid;
  const profileType: 'MENOR' | 'ADULTO' = device?.personType || 'MENOR';
  const resolvedName = device?.childName || device?.deviceName || 'Mi dispositivo';

  const [sessions, appUsage] = await Promise.all([
    activityStorageService.listPasatiempoSessions([resolvedId], 30),
    activityStorageService.listAppUsageSnapshots([resolvedId], dateKey),
  ]);

  const todaySessions = sessions.filter((s) => s.dateKey === dateKey);
  const streakDays = activityStorageService.computeStreakDays(sessions, profileType, dateKey);
  const weeklyQuizAccuracyPct = activityStorageService.computeWeeklyQuizAccuracyPct(
    sessions,
    dateKey,
  );

  const blockedEvents = rawBlockedEvents.map((ev) =>
    classifyBlockedEvent({
      ...ev,
      deviceName: resolvedName,
    }),
  );

  const securityEvents = rawSecurityEvents.map((ev) => ({
    id: ev.id,
    deviceId: ev.deviceId,
    deviceName: resolvedName,
    eventType: ev.eventType,
    description: ev.description || '',
    occurredAt: ev.occurredAt.toISOString(),
    readAt: ev.readAt ? ev.readAt.toISOString() : null,
  }));

  return {
    dateKey,
    deviceId: resolvedId,
    profileType,
    childName: device?.childName || device?.deviceName || null,
    phone: device?.phone || null,
    tutorName: device?.tutorName || null,
    pasatiempos: {
      today: todaySessions,
      streakDays,
      weeklyQuizAccuracyPct,
    },
    appUsage,
    blockedEvents,
    securityEvents,
  };
}
