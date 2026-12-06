// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Tipos de Autenticación
// Archivo: src/services/auth/types.ts
// Descripción: Contratos de entrada para registro, login, Google Sign-In y perfil de usuario.
// ==============================================================================

import { FirebaseAuthLoginResponse } from '../../types/index.js';

export interface RegisterUserInput {
  email: string;
  password: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  gender?: 'MASCULINO' | 'FEMENINO' | 'OTRO' | 'NO_INFORMADO';
  birthDate?: string;
  phone?: string;
}

export interface LoginUserInput {
  email: string;
  password: string;
}

export interface GoogleAuthInput {
  idToken?: string;
  email: string;
  fullName?: string;
  photoUrl?: string;
}

export interface UpdateProfileInput {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  gender?: 'MASCULINO' | 'FEMENINO' | 'OTRO' | 'NO_INFORMADO';
  birthDate?: string;
  phone?: string;
  currentPassword?: string;
  password?: string;
}

export type AuthTokenFetcher = (
  email: string,
  password: string,
) => Promise<FirebaseAuthLoginResponse>;
