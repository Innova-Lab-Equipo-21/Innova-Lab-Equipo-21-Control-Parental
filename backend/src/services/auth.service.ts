// ==============================================================================
// Proyecto: BA Protege+
// Componente: Backend API — Fachada del Servicio de Autenticación
// Archivo: src/services/auth.service.ts
// Descripción: Fachada modular que delega credenciales, Google Sign-In, tokens Firebase
//              y gestión de perfil/cuenta a los submódulos en src/services/auth/.
// ==============================================================================

import { loginUser, registerUser } from './auth/credentialsAuth.service.js';
import {
  refreshFirebaseToken,
  signInWithFirebasePassword,
} from './auth/firebaseToken.client.js';
import { linkGoogleAccount, loginWithGoogle } from './auth/googleAuth.service.js';
import {
  deleteUserAccount,
  recoverUserPassword,
  updateUserProfile,
} from './auth/profileAccount.service.js';
import type {
  GoogleAuthInput,
  LoginUserInput,
  RegisterUserInput,
  UpdateProfileInput,
} from './auth/types.js';

export type {
  GoogleAuthInput,
  LoginUserInput,
  RegisterUserInput,
  UpdateProfileInput,
};

export class AuthService {
  private getAuthToken(email: string, password: string) {
    return signInWithFirebasePassword(email, password);
  }

  public register(input: RegisterUserInput) {
    return registerUser(input, (email, password) => this.getAuthToken(email, password));
  }

  public login(input: LoginUserInput) {
    return loginUser(input, (email, password) => this.getAuthToken(email, password));
  }

  public refreshToken(refreshToken: string) {
    return refreshFirebaseToken(refreshToken);
  }

  public recoverPassword(email: string) {
    return recoverUserPassword(email);
  }

  public googleLogin(input: GoogleAuthInput) {
    return loginWithGoogle(input);
  }

  public googleLink(userId: string, input: GoogleAuthInput, currentFirebaseToken?: string) {
    return linkGoogleAccount(userId, input, currentFirebaseToken);
  }

  public updateProfile(userId: string, input: UpdateProfileInput) {
    return updateUserProfile(userId, input, (email, password) =>
      this.getAuthToken(email, password),
    );
  }

  public deleteAccount(userId: string) {
    return deleteUserAccount(userId);
  }
}

export const authService = new AuthService();
