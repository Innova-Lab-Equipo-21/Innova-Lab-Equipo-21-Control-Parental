// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Fachada del Servicio de Dispositivos y Vinculación
// Archivo: src/services/device.service.ts
// Descripción: Fachada modular que delega CRUD, pareamiento y códigos OTP antidesinstalación
//              a los submódulos en src/services/device/.
// ==============================================================================

import {
  invalidateAntiUninstallCode,
  requestAntiUninstallCode,
  verifyAntiUninstallCode,
} from './device/antiUninstall.service.js';
import {
  createDevice,
  deleteDevice,
  getDeviceDetail,
  getDevicePermissions,
  getDevicePublicProfileByUuid,
  getDevicesByUser,
  updateDevice,
  updateProtectionConfig,
} from './device/deviceCrud.service.js';
import { confirmPairing, generatePairingCode } from './device/devicePairing.service.js';
import type {
  ConfirmPairingInput,
  CreateDeviceInput,
  GeneratePairingCodeInput,
  UpdateDeviceInput,
  UpdateProtectionConfigInput,
} from './device/types.js';

export type {
  ConfirmPairingInput,
  CreateDeviceInput,
  GeneratePairingCodeInput,
  UpdateDeviceInput,
  UpdateProtectionConfigInput,
};

export class DeviceService {
  public createDevice(userId: string, input: CreateDeviceInput) {
    return createDevice(userId, input);
  }

  public updateDevice(userId: string, deviceId: string, input: UpdateDeviceInput) {
    return updateDevice(userId, deviceId, input);
  }

  public generatePairingCode(input: GeneratePairingCodeInput) {
    return generatePairingCode(input);
  }

  public confirmPairing(input: ConfirmPairingInput) {
    return confirmPairing(input);
  }

  public getDevicesByUser(userId: string) {
    return getDevicesByUser(userId);
  }

  public getDeviceDetail(userId: string, deviceId: string) {
    return getDeviceDetail(userId, deviceId);
  }

  public updateProtectionConfig(input: UpdateProtectionConfigInput) {
    return updateProtectionConfig(input);
  }

  public deleteDevice(userId: string, deviceId: string) {
    return deleteDevice(userId, deviceId);
  }

  public getDevicePermissions(userId: string, deviceId: string) {
    return getDevicePermissions(userId, deviceId);
  }

  public getDevicePublicProfileByUuid(deviceUuid: string) {
    return getDevicePublicProfileByUuid(deviceUuid);
  }

  public requestAntiUninstallCode(input: { deviceUuid: string }) {
    return requestAntiUninstallCode(input);
  }

  public invalidateAntiUninstallCode(input: { deviceUuid: string }) {
    return invalidateAntiUninstallCode(input);
  }

  public verifyAntiUninstallCode(input: { deviceUuid: string; code: string }) {
    return verifyAntiUninstallCode(input);
  }
}

export const deviceService = new DeviceService();
