// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Tipos de Dispositivos y Vinculación
// Archivo: src/services/device/types.ts
// Descripción: Interfaces de entrada para creación, pareamiento, configuración y OTP.
// ==============================================================================

import { Gender, PersonType } from '@prisma/client';

export interface GeneratePairingCodeInput {
  userId: string;
  childName?: string;
  gender?: Gender | string;
  personType?: PersonType | string;
  birthDate?: string;
  phone?: string;
  deviceId?: string;
}

export interface CreateDeviceInput {
  childName: string;
  birthDate?: string;
  gender?: 'Masculino' | 'Femenino' | 'Otro' | 'No informado';
  profileType?: 'Menor' | 'Adulto';
  phone?: string;
  deviceModel?: string;
}

export interface UpdateDeviceInput {
  childName?: string;
  birthDate?: string;
  gender?: 'Masculino' | 'Femenino' | 'Otro' | 'No informado';
  profileType?: 'Menor' | 'Adulto';
  phone?: string;
  deviceModel?: string;
}

export interface ConfirmPairingInput {
  pairingCode: string;
  deviceUuid: string;
  deviceName: string;
  childName?: string;
  model?: string;
  osVersion?: string;
  appVersion?: string;
}

export interface UpdateProtectionConfigInput {
  userId: string;
  deviceId: string;
  protectionEnabled?: boolean;
  blockGambling?: boolean;
  blockCustomList?: boolean;
  notifyOnBlock?: boolean;
  notifyOnSecurity?: boolean;
  heartbeatIntervalSec?: number;
}
