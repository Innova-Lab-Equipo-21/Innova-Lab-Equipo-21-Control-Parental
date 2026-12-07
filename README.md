# BA Protege+ (Innova Lab Equipo 21 — Control Parental)

<!--
==============================================================================
Proyecto: BA Protege+
Descripción: Documentación general del ecosistema de control parental y
             protección digital frente a plataformas de apuestas ilegales.
==============================================================================
-->

Sistema integral de control parental y acompañamiento digital desarrollado para proteger a niños, niñas, adolescentes y adultos frente a plataformas de apuestas online no autorizadas, integrando la lista oficial de **LOTBA (Lotería de la Ciudad de Buenos Aires)**, filtrado nativo en Android (`VpnService`), protección antidesinstalación con **OTP por correo**, **Autoprotección de 24 horas**, **Panel Ejecutivo de Actividad** y **landing institucional** con distribución de APK.

### 🌐 Enlaces en Producción
- **Landing Web Oficial (Vercel):** https://baprotegemas.vercel.app/
- **Descarga Directa APK Android (GitHub Releases):** https://github.com/Innova-Lab-Equipo-21/Innova-Lab-Equipo-21-Control-Parental/releases/latest/download/ba-protege-release.apk
- **Backend API (Railway):** `https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api` *(Health check: `/health`)*

---

## 📌 Tabla de Contenidos

1. [Visión General y Arquitectura](#-visión-general-y-arquitectura)
2. [Sistema de Diseño y UX Writing](#-sistema-de-diseño-y-ux-writing)
3. [Funcionalidades del Sistema](#-funcionalidades-del-sistema)
4. [Stack Tecnológico Oficial](#-stack-tecnológico-oficial)
5. [Estructura del Repositorio (Monorepo)](#-estructura-del-repositorio-monorepo)
6. [Requisitos Previos e Instalación](#-requisitos-previos-e-instalación)
7. [Pruebas Rápidas (Modo Simulado) y Suites Automatizadas](#-pruebas-rápidas-modo-simulado-y-suites-automatizadas)
8. [Base de Datos Real (Supabase PostgreSQL) y Producción (Railway / Vercel)](#-base-de-datos-real-supabase-postgresql-y-producción-railway--vercel)
9. [Compilación de APK de Release y Distribución (GitHub Releases)](#-compilación-de-apk-de-release-y-distribución-github-releases)
10. [Ejecución en Emulador / Dispositivo Android](#-ejecución-en-emulador--dispositivo-android)

---

## 🎯 Visión General y Arquitectura

**BA Protege+** ofrece experiencias diferenciadas para tres perfiles operativos:

1. **Modo Responsable (Padre / Madre / Tutor):**
   - Supervisión en tiempo real de hasta **5 dispositivos protegidos** por cuenta.
   - **Auditoría en Tiempo Real de los 6 Permisos Android** (`Servicio VPN`, `Accesibilidad Antidesinstalación`, `Notificaciones`, `Exención de Batería`, `Ubicación` y `Acceso al Uso`).
   - **Autoprotección del Responsable:** protección personal activable con doble confirmación y **bloqueo estricto de desactivación durante 24 horas**, con validación de tiempo confiable (`getReliableTimestamp()`) anti-manipulación de hora.
   - Vinculación segura mediante **código numérico de 6 dígitos** o **escaneo de Código QR nativo (CameraX + ML Kit)**.
   - **Panel Ejecutivo de Actividad** con alto contraste cognitivo (LOTBA vs. Personalizada), persistencia de período y anonimización de dominios LOTBA.
   - Alertas críticas en tiempo real por **Push (FCM)** y **17 plantillas de correo electrónico (Brevo HTTPS / SMTP)**.

2. **Modo Dispositivo Protegido (Adulto Protegido y Menor Protegido):**
   - Motor nativo en segundo plano basado en `VpnService` local de Android con caché offline de la lista oficial LOTBA y reglas personalizadas.
   - **Protección Antidesinstalación (`ProtectionAccessibilityService`):** requiere un **código OTP de 6 dígitos** enviado al correo del responsable para desactivar la protección.
   - Resiliencia tras reinicios del dispositivo (`BootReceiver`) y pantalla empática de bloqueo (`BlockedScreenActivity`) con la mascota oficial **Botito**.
   - Dashboards dedicados: el **Adulto Protegido** puede añadir bloqueos voluntarios irreversibles por su cuenta y realizar el *Cuestionario* diario; el **Menor Protegido** cuenta con la pestaña educativa **Pasatiempos** (*Cuestionario*, *Sopa de letras* y *Juego de la memoria*).

### Diferencial de Confiabilidad
**BA Protege+** distingue entre la configuración deseada y el **estado efectivo real** reportado por telemetría (*heartbeat*): `ACTIVE`, `INACTIVE`, `PERMISSION_REQUIRED`, `BYPASS_DETECTED`, `UNKNOWN`.

```text
┌─────────────────────────┐     ┌─────────────────────────┐     ┌─────────────────────────┐
│    MODO RESPONSABLE     │     │  DISPOSITIVO PROTEGIDO  │     │  LANDING WEB (VERCEL)   │
│  - Dashboard (Hasta 5)  │     │  - Motor Local VPN      │     │  - Descarga APK (GH)    │
│  - Auditoría 6 Permisos │     │  - Accesibilidad + OTP  │     │  - Reset Password Auth  │
│  - Autoprotección 24hs  │     │  - Caché Offline LOTBA  │     │  - Formulario Contacto  │
└────────────┬────────────┘     └────────────┬────────────┘     └────────────┬────────────┘
             │                               │                               │
             └─────────────────────────┐     │     ┌─────────────────────────┘
                                       ▼     ▼     ▼
                              ┌───────────────────────────┐
                              │  BACKEND API (RAILWAY)    │
                              │  - Firebase Auth / Google │
                              │  - Brevo Email & FCM Push │
                              │  - Métricas & Telemetría  │
                              └─────────────┬─────────────┘
                                            │
                                            ▼
                              ┌───────────────────────────┐
                              │ POSTGRESQL 18 (SUPABASE)  │
                              │  - Prisma ORM + PgBouncer │
                              └───────────────────────────┘
```

---

## 🎨 Sistema de Diseño y UX Writing

### 1. Tokens de Color Oficiales
- **Primary (`#007AFF`):** Botones principales, encabezados institucionales y elementos activos.
- **Secondary / Success (`#28A745`):** Protección activa, permisos concedidos y confirmaciones.
- **Text Primary (`#1C1C1E`):** Títulos, encabezados y texto principal.
- **Text Secondary (`#8E8E93`):** Subtítulos, textos secundarios y estados deshabilitados.
- **Background (`#F8F9FA`):** Fondo general de pantallas y contenedores.
- **Feedback / Error (`#DC3545`):** Sitios bloqueados, alertas críticas y acciones destructivas.
- **Feedback / Warning (`#FFC107` / `#D97706`):** Permisos pendientes y advertencias preventivas.

### 2. Jerarquía Tipográfica (Roboto) y Mascota Oficial
- **Header / Título:** Roboto Bold `24px` (`32px`) · **Subtítulo:** Medium `18px` (`24px`) · **Cuerpo:** Regular `14px` (`20px`) · **Caption:** Regular `12px` (`16px`).
- **Capitalización:** Estándar **Sentence case** en toda la interfaz.
- **Mascota Oficial:** **Botito**, con 4 expresiones emocionales (`feliz`, `pensando`, `nervioso`, `triste`) adaptadas al contexto.

### 3. UX Writing
- **[Brandbook - BA Protege+ (Guía de voz y tonos)](https://drive.google.com/file/d/18inWXJ7TpJ5TQAubSFvHRwZSo8CLxpG5/view?usp=sharing)**

---

## 🛠️ Funcionalidades del Sistema

1. **Onboarding Guiado y Selección de Perfil:**
   - Wizard inicial de 3 pantallas con compromiso explícito de privacidad (*la app nunca lee mensajes privados, fotos, llamadas ni contraseñas*) y selección de modo (*Responsable* vs. *Protegido*).
2. **Autenticación (+18) y Google Sign-In:**
   - Registro exclusivo para mayores de 18 años con validación estricta de fecha de nacimiento (`DD/MM/AAAA`), modales legales Bottom Sheet (Términos y Privacidad), recuperación de contraseña personalizada en `https://baprotegemas.vercel.app/reset-password` y soporte nativo para **Google Sign-In**.
3. **Vinculación Dual y Límite de 5 Dispositivos (`MAX_PROTECTED_DEVICES = 5`):**
   - Pareamiento mediante código numérico de 6 dígitos o escaneo de **Código QR nativo (CameraX + ML Kit)**.
4. **Auditoría en Tiempo Real de los 6 Permisos Android:**
   - `Servicio VPN Local`, `Servicio de Accesibilidad`, `Notificaciones`, `Exención de Optimización de Batería`, `Ubicación (GPS/IP)` y `Acceso al Uso (PACKAGE_USAGE_STATS)`. En modos protegidos los permisos son unidireccionales (pueden activarse, nunca revocarse desde la app).
5. **Panel del Responsable (5 Pestañas):**
   - **Inicio:** resumen compacto de estado, permisos y dispositivos.
   - **Dispositivos:** estado de vinculación, batería, configuración y desvinculación segura.
   - **Sitios y apps:** lista oficial LOTBA inmutable + CRUD personalizado de sitios/apps, límites de tiempo diario y trazabilidad de bloqueos añadidos por un Adulto Protegido.
   - **Actividad:** gráficos apilados (LOTBA Azul vs. Personalizada Ámbar), filtro de período persistente (*Hoy*, *Esta semana*, *Este mes*), destaque del día actual y auditoría de seguridad con dominios LOTBA anonimizados.
   - **Cuenta:** perfil, vinculación Google, reglas globales, antidesinstalación, soporte, legal y baja de cuenta.
6. **Autoprotección del Responsable (Ciclo de 24 Horas):**
   - Exige al menos una regla configurada, bloquea la desactivación durante 24 horas tras activarse y resiste cambios manuales de fecha/hora en el teléfono.
7. **Dashboards Diferenciados para Protegidos:**
   - **Adulto Protegido:** *Inicio* (con *Cuestionario* diario), *Sitios y apps* (añadir bloqueos voluntarios permanentes), *Actividad* (tiempo de uso) y *Cuenta*.
   - **Menor Protegido:** *Inicio*, *Pasatiempos* (*Cuestionario*, *Sopa de letras* y *Juego de la memoria de 12 piezas* de uso único diario), *Actividad* y *Cuenta*.
8. **Landing Institucional y Contacto Web:**
   - Sitio responsivo en **Vercel** (`https://baprotegemas.vercel.app/`), guía de instalación (HTML + PDF), páginas legales, handler de reset de contraseña y formulario de contacto conectado a `POST /api/contact` en **Railway** con envío a `baprotegemas@gmail.com`.

---

## 💻 Stack Tecnológico Oficial

| Capa | Tecnología | Detalle / Producción |
| :--- | :--- | :--- |
| **Mobile (Frontend)** | React Native + TypeScript | React Native 0.76.6 / React 18.3 / TypeScript 5.7 |
| **Nativo Android** | Kotlin + Android SDK | Kotlin 2.x / SDK 35-37 / Java 17 (`VpnService`, `AccessibilityService`, CameraX + ML Kit) |
| **Landing Web** | HTML5 + CSS3 + JavaScript | Desplegada en **Vercel** (`https://baprotegemas.vercel.app/`) |
| **Distribución APK** | GitHub Releases | `releases/latest/download/ba-protege-release.apk` (~57 MB) |
| **Backend (API REST)** | Node.js LTS + Express + TypeScript | Node 24 LTS / Express 4.x — desplegado en **Railway** |
| **Base de Datos & ORM** | PostgreSQL + Prisma ORM | PostgreSQL 18.6 (**Supabase** + PgBouncer) / Prisma 5.22 |
| **Auth, Push & Correos** | Firebase + Google Sign-In + Brevo | Firebase Auth, FCM Push, Brevo HTTPS API (fallback SMTP) |
| **Control de Versiones** | Git + GitHub | Monorepo en `main` |

---

## 📂 Estructura del Repositorio (Monorepo)

```text
baprotege+/
├── backend/                      # API REST (Node.js 24 + Express + Prisma + Firebase + Brevo) -> backend/README.md
│   ├── prisma/                   # Esquema relacional PostgreSQL y migraciones
│   ├── src/
│   │   ├── config/               # Entorno (Zod), Prisma, Firebase Admin y repositorio mock
│   │   ├── controllers/          # Auth, Dispositivos, Blocklist, Telemetría, Métricas, Autocontrol, Contacto
│   │   ├── middlewares/          # Autenticación Firebase Bearer, validación Zod y manejo de errores
│   │   ├── routes/               # Enrutamiento modular (/api)
│   │   ├── services/             # Lógica de negocio, Email (Brevo/SMTP), Push (FCM) y Contacto
│   │   ├── templates/            # 17 plantillas HTML de correo (emails/) y plantillas Push (push/)
│   │   └── utils/                # Normalización de dominios y zona horaria Argentina (UTC-3)
│   └── tests/                    # 18 archivos de prueba automatizada
├── frontend/                     # App Android (React Native + Kotlin) + Landing Web -> frontend/README.md
│   ├── android/                  # Módulos nativos Kotlin (VpnService, Accessibility, CameraX QR, BootReceiver)
│   ├── landing/                  # Landing en Vercel, guía de instalación y reset-password -> frontend/landing/README.md
│   ├── scripts/                  # Automatización local de copia de APK (copy-apk.js)
│   ├── src/                      # Pantallas, componentes UI, dashboards, servicios API y tema
│   └── tests/                    # 232 tests automatizados (51 suites en 30 archivos)
├── qa-control-center/            # Panel estático de QA desplegable en Vercel -> qa-control-center/README.md
└── README.md                     # Documentación principal del proyecto
```

---

## ⚙️ Requisitos Previos e Instalación

### Requisitos
1. **Node.js:** Versión 24 LTS (`node -v`) y **npm** 11+ (`npm -v`).
2. **JDK:** OpenJDK **17** (obligatorio para Gradle / Android).
3. **Android Studio:** Con Android SDK Platform 35/37 (para compilación y emulador/dispositivo físico).

### Instalación
```bash
git clone https://github.com/Innova-Lab-Equipo-21/Innova-Lab-Equipo-21-Control-Parental.git
cd Innova-Lab-Equipo-21-Control-Parental

# Backend
cd backend && npm install

# Frontend
cd ../frontend && npm install
```

---

## 🧪 Pruebas Rápidas (Modo Simulado) y Suites Automatizadas

### 1. Ejecutar Backend en Modo Mock (sin base de datos externa)
Configurar `USE_MOCK_DATA=true` en `backend/.env` y ejecutar:
```bash
cd backend
npm run dev
```
Endpoint local disponible en `http://localhost:3000/api/health`. Usuario demo en modo mock: `tutor@baprotege.gob.ar` / `password123`.

### 2. Ejecutar las Suites de Pruebas Automatizadas

**Backend (18 archivos de prueba — API, Auth, Blocklist, Telemetría, Métricas, Seguridad, Emails y Contacto):**
```bash
cd backend
npm run lint
npm test
```

**Frontend (232 tests en 51 suites / 30 archivos — Onboarding, Permisos, Autoprotección, Analítica, Pasatiempos y Persistencia):**
```bash
cd frontend
npm run lint
npm test
```

---

## 🗄️ Base de Datos Real (Supabase PostgreSQL) y Producción (Railway / Vercel)

### Base de Datos (Supabase / PostgreSQL 18)
1. Copiar `backend/.env.example` a `backend/.env` y completar `DATABASE_URL` (PgBouncer), `DIRECT_URL`, credenciales de **Firebase** y **Brevo** (`USE_MOCK_DATA=false`).
2. Aplicar migraciones y levantar el servidor:
   ```bash
   cd backend
   npx prisma migrate dev
   npm run dev
   ```

### Despliegue en Producción
- **Backend (Railway):** desplegado automáticamente desde `main` con Root Directory `/backend` en `https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api`. El cliente móvil (`frontend/src/services/api/client.ts`) y el formulario de contacto de la landing apuntan a esta URL por defecto.
- **Landing Web (Vercel):** desplegada automáticamente desde `main` con Root Directory `frontend/landing` en https://baprotegemas.vercel.app/ (rewrites en `frontend/landing/vercel.json`).

---

## 📦 Compilación de APK de Release y Distribución (GitHub Releases)

Para generar una **APK de Release firmada** (~57 MB, compatible con `arm64-v8a`, `armeabi-v7a` y `x86_64`, con bundle Hermes embebido y `debuggable = false`):

1. **Firma local (no versionada en Git):**
   - Copiar `frontend/android/keystore.properties.example` a `frontend/android/keystore.properties` y completar los datos de la keystore local (`baprotege-release.keystore`).
   - Verificar que las huellas **SHA-1** y **SHA-256** estén registradas en Firebase Console con `frontend/android/app/google-services.json` actualizado (necesario para **Google Sign-In**).
2. **Compilar la APK de Release:**
   - *(Para una nueva versión)* Incrementar `versionCode` y `versionName` en `frontend/android/app/build.gradle`.
   - Ejecutar desde `frontend/`:
     ```bash
     npm run build:apk:release
     ```
   - Genera `frontend/android/app/build/outputs/apk/release/app-release.apk` y una copia local en `frontend/landing/assets/apk/ba-protege-release.apk` *(ignorada por Git y `.vercelignore` para no consumir banda en Vercel)*.
3. **Publicar en GitHub Releases:**
   - Crear una nueva release en GitHub marcada como **Latest release** y adjuntar el archivo con el nombre exacto **`ba-protege-release.apk`**.
   - El botón **"Descargar BA Protege +"** en https://baprotegemas.vercel.app/ descarga automáticamente siempre la última release desde `.../releases/latest/download/ba-protege-release.apk`.
4. **Instalación en celular físico:** si el teléfono tenía instalada una versión `debug`, desinstalarla una única vez antes de instalar la APK `release`.

---

## 📱 Ejecución en Emulador / Dispositivo Android

### 1. Variables de Entorno (JDK 17 + Android SDK)

#### En Linux / macOS (`~/.bashrc` o `~/.zshrc`):
```bash
export ANDROID_HOME=$HOME/Android/Sdk
export PATH=$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export PATH=$JAVA_HOME/bin:$PATH
```

#### En Windows:
1. Configurar la variable de sistema `JAVA_HOME` apuntando a **JDK 17** (ej.: `C:\Program Files\Java\jdk-17`).
2. Configurar `ANDROID_HOME` apuntando al SDK de Android (ej.: `C:\Users\TU_USUARIO\AppData\Local\Android\Sdk`).
3. Añadir `%ANDROID_HOME%\platform-tools` y `%JAVA_HOME%\bin` a `PATH` (o declarar `sdk.dir` en `frontend/android/local.properties`).

### 2. Compilar y Ejecutar en Desarrollo
```bash
# 1. Enlazar puertos con el emulador o celular vía USB
adb reverse tcp:8081 tcp:8081
adb reverse tcp:3000 tcp:3000

# 2. (Opcional para pruebas sin Metro) Empaquetar el bundle JS
cd frontend
npm run build:bundle

# 3. Iniciar Metro (terminal 1) y ejecutar en Android (terminal 2)
npm start
npm run android
```
*(Para compilar solo la APK debug: `npm run build:apk` e instalarla con `npm run install:device`).*

### 3. Solución de Problemas Frecuentes
- **`Unsupported class file major version 69`:** el sistema está usando Java 25; cambie `JAVA_HOME` a **JDK 17**.
- **`SDK location not found`:** verifique `ANDROID_HOME` o cree `frontend/android/local.properties` con `sdk.dir=...`.
- **`Unable to load script`:** ejecute `npm run build:bundle` y verifique `adb reverse tcp:8081 tcp:8081` con `npm start` activo.
- **Conexión local al backend:** en emuladores Android, `10.0.2.2:3000` apunta al host; con `adb reverse tcp:3000 tcp:3000`, `localhost:3000` también funciona.
