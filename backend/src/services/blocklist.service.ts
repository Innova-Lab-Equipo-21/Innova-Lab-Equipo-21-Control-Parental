// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Fachada del Servicio de Listas de Bloqueo
// Archivo: src/services/blocklist.service.ts
// Descripción: Fachada modular que delega lista LOTBA, consolidación por dispositivo,
//              CRUD de dominios/apps y altas de Adulto Protegido a src/services/blocklist/.
// ==============================================================================

import {
  addDeviceCustomApp,
  addDeviceCustomDomain,
} from './blocklist/adultDeviceBlocklist.service.js';
import {
  addCustomApp,
  removeCustomApp,
  updateCustomApp,
} from './blocklist/customApps.service.js';
import {
  addCustomDomain,
  removeCustomDomain,
  updateCustomDomain,
} from './blocklist/customDomains.service.js';
import {
  getEffectiveBlocklistForDevice,
  getOfficialLotbaList,
  getUserCustomList,
} from './blocklist/lotbaAndEffective.service.js';
import type {
  AddCustomAppInput,
  AddCustomDomainInput,
  BlockOrigin,
  RemoveCustomAppInput,
  RemoveCustomDomainInput,
  UpdateCustomAppInput,
  UpdateCustomDomainInput,
} from './blocklist/types.js';

export type {
  AddCustomAppInput,
  AddCustomDomainInput,
  BlockOrigin,
  RemoveCustomAppInput,
  RemoveCustomDomainInput,
  UpdateCustomAppInput,
  UpdateCustomDomainInput,
};

export class BlocklistService {
  public getOfficialLotbaList() {
    return getOfficialLotbaList();
  }

  public getEffectiveBlocklistForDevice(deviceUuid: string) {
    return getEffectiveBlocklistForDevice(deviceUuid);
  }

  public getUserCustomList(userId: string) {
    return getUserCustomList(userId);
  }

  public addCustomDomain(input: AddCustomDomainInput) {
    return addCustomDomain(input);
  }

  public updateCustomDomain(input: UpdateCustomDomainInput) {
    return updateCustomDomain(input);
  }

  public removeCustomDomain(input: RemoveCustomDomainInput) {
    return removeCustomDomain(input);
  }

  public addCustomApp(input: AddCustomAppInput) {
    return addCustomApp(input);
  }

  public updateCustomApp(input: UpdateCustomAppInput) {
    return updateCustomApp(input);
  }

  public removeCustomApp(input: RemoveCustomAppInput) {
    return removeCustomApp(input);
  }

  public addDeviceCustomDomain(
    deviceUuid: string,
    input: { domain: string; category?: string },
  ) {
    return addDeviceCustomDomain(deviceUuid, input);
  }

  public addDeviceCustomApp(
    deviceUuid: string,
    input: { appName: string; packageName?: string; category?: string },
  ) {
    return addDeviceCustomApp(deviceUuid, input);
  }
}

export const blocklistService = new BlocklistService();
