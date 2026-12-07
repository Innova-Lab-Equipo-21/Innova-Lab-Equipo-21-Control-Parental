# BA Protege+ — Backend API

<!--
==============================================================================
Proyecto: BA Protege+
Componente: Backend API
Archivo: backend/README.md
Descripción: Documentación técnica, guía de instalación, configuración de base de
             datos (Supabase PostgreSQL), Firebase Admin, correo transaccional
             (Brevo HTTPS / SMTP) y referencia de endpoints API REST.
==============================================================================
-->

Servidor backend desarrollado en **Node.js 24 (LTS) + Express + TypeScript**, con base de datos relacional **PostgreSQL 18 en la nube con Supabase** vía **Prisma ORM**, autenticación con **Firebase Auth & Google Sign-In**, notificaciones push con **Firebase Cloud Messaging (FCM)**, envío de correos transaccionales vía **Brevo HTTPS API** (con fallback **SMTP/Nodemailer**), endpoint público para el formulario de contacto de la landing web y **Modo de Datos Simulados (Mock Data)** en memoria para desarrollo ágil.

---

## 📌 Tabla de Contenidos

1. [Tecnologías y Arquitectura](#-tecnologías-y-arquitectura)
2. [Estructura del Proyecto](#-estructura-del-proyecto)
3. [Instalación y Configuración](#-instalación-y-configuración)
4. [Integración con Supabase, Firebase, Push y Correos (Brevo / SMTP)](#-integración-con-supabase-firebase-push-y-correos-brevo--smtp)
5. [Despliegue en Producción (Railway)](#-despliegue-en-producción-railway)
6. [Modos de Ejecución (Mock vs. Supabase PostgreSQL)](#-modos-de-ejecución-mock-vs-supabase-postgresql)
7. [Pruebas Automatizadas (Test Suite)](#-pruebas-automatizadas-test-suite)
8. [Scripts Disponibles](#-scripts-disponibles)
9. [Referencia de Endpoints y Pruebas con cURL](#-referencia-de-endpoints-y-pruebas-con-curl)
10. [Datos de Prueba Precargados (Modo Mock)](#-datos-de-prueba-precargados-modo-mock)

---

## 🛠️ Tecnologías y Arquitectura

- **Runtime:** Node.js 24.20 LTS
- **Lenguaje:** TypeScript 5.7+
- **Framework Web:** Express 4.x
- **ORM:** Prisma ORM 5.22+
- **Base de Datos Cloud:** PostgreSQL 18.6 alojado en **Supabase** (con Pooler PgBouncer + conexión directa para migraciones)
- **Autenticación & Push:** **Firebase Admin SDK** (`firebase-admin`) + Firebase Identity Toolkit + Google OAuth + `bcryptjs`
- **Correo Transaccional:** **Brevo HTTPS API** (puerto 443, compatible con Railway) con fallback **Nodemailer / SMTP** y soporte `Reply-To`
- **Validación de Esquemas:** Zod (`validateRequest`) + `cors`
- **Zona Horaria:** `America/Argentina/Buenos_Aires` (UTC-3 centralizado en `src/utils/timezone.ts`)

---

## 📁 Estructura del Proyecto

```text
backend/
├── prisma/
│   ├── migrations/              # Historial de migraciones SQL aplicadas en PostgreSQL
│   └── schema.prisma            # Esquema relacional PostgreSQL (users, devices, blocklists, eventos, métricas, OTP, etc.)
├── src/
│   ├── config/
│   │   ├── database.ts          # Singleton del cliente Prisma y verificador de conexión
│   │   ├── environment.ts       # Carga y validación tipada de variables de entorno con Zod
│   │   ├── firebase.ts          # Inicialización del SDK de Firebase Admin
│   │   └── mock-database.ts     # Repositorio en memoria con datos de prueba realistas
│   ├── controllers/             # Auth, Dispositivos, Blocklist, Telemetría, Métricas, Autocontrol y Contacto
│   ├── middlewares/             # requireAuth (Firebase ID Token), validateRequest (Zod) y errorHandler
│   ├── routes/                  # Enrutamiento modular bajo /api (auth, devices, blocklist, telemetry, metrics, self-control, contact)
│   ├── services/                # Lógica de negocio modular (auth/, device/, blocklist/, telemetry/, metrics/, activity/, email, notification, contact, selfControl)
│   ├── templates/
│   │   ├── emails/              # 17 plantillas HTML institucionales de correo (enlazadas a baprotegemas.vercel.app)
│   │   └── push/                # Plantillas JSON de notificaciones Push (FCM)
│   ├── types/                   # Tipos e interfaces compartidas (ApiResponse, etc.)
│   ├── utils/                   # Normalización de dominios (domain.ts) y calendario Argentina UTC-3 (timezone.ts)
│   ├── app.ts                   # Configuración de Express y middlewares globales
│   └── server.ts                # Punto de entrada y arranque del servidor HTTP
├── tests/                       # Suite de pruebas automatizadas (18 archivos con node:test + tsx)
├── .env                         # Variables de entorno activas (ignorado por Git)
├── .env.example                 # Plantilla oficial de variables de entorno
├── package.json                 # Dependencias y scripts npm
└── tsconfig.json                # Configuración del compilador TypeScript
```

---

## ⚙️ Instalación y Configuración

### 1. Instalar dependencias
```bash
cd backend
npm install
```

### 2. Configurar variables de entorno
Copiar el archivo de plantilla `.env.example` a `.env`:
```bash
cp .env.example .env
```

Variables principales en `.env.example`:
```env
PORT=3000
NODE_ENV=development
USE_MOCK_DATA=false

# Conexión a Supabase mediante Transaction Pooler (PgBouncer en puerto 6543)
DATABASE_URL="postgresql://postgres.[REF_PROYECTO]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"

# Conexión directa a Supabase (puerto 5432) usada por Prisma para migraciones DDL
DIRECT_URL="postgresql://postgres.[REF_PROYECTO]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres"

# Clave de API e integración de Firebase (Web API Key + Admin SDK)
FIREBASE_API_KEY="AIzaSy..."
FIREBASE_PROJECT_ID="ba-protege-d304e"
FIREBASE_CLIENT_EMAIL="firebase-adminsdk-fbsvc@ba-protege-d304e.iam.gserviceaccount.com"
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

# Sincronización y telemetría (en minutos)
HEARTBEAT_TIMEOUT_MINUTES=5

# Correo electrónico vía Brevo HTTPS API (recomendado para Railway, puerto 443)
BREVO_API_KEY="xkeysib-..."
BREVO_SENDER_EMAIL="baprotegemas@gmail.com"
BREVO_SENDER_NAME="BA Protege+"
CONTACT_RECIPIENT_EMAIL="baprotegemas@gmail.com"

# Fallback local de correo electrónico (SMTP)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=tu_correo_gmail@gmail.com
SMTP_PASS=abcd efgh ijkl mnop
SMTP_FROM="BA Protege+" <tu_correo_gmail@gmail.com>
```

---

## 🔥 Integración con Supabase, Firebase, Push y Correos (Brevo / SMTP)

### Base de Datos Supabase (PostgreSQL)
- **Pooler PgBouncer:** Configurado en `DATABASE_URL` para gestionar conexiones concurrentes eficientes.
- **Migraciones DDL:** Prisma utiliza `DIRECT_URL` (puerto 5432) para aplicar cambios estructurales.
- **Modelos principales:** `users`, `devices`, `device_pairings`, `protection_configs`, `device_status`, `blocklists`, `allowed_sites`, `blocklist_domains`, `blocklist_apps`, `blocked_events`, `security_events`, `audit_logs`, `pasatiempo_sessions`, `app_usage_snapshots`, `anti_uninstall_codes`.

### Firebase Admin SDK, Google Sign-In y Push (FCM)
- **Módulo de Configuración:** [`src/config/firebase.ts`](src/config/firebase.ts).
- **Autenticación:** Los tokens Bearer se validan con Firebase Auth. Los flujos `POST /api/auth/google` y `POST /api/auth/google/link` intercambian el `idToken` de Google OAuth vía Identity Toolkit (`accounts:signInWithIdp`) con fallback seguro vía Admin SDK, sincronizando el UID y devolviendo `isGoogleLinked`.
- **Push Notifications (`src/services/notification.service.ts`):** Envío de alertas en tiempo real a través de FCM utilizando las plantillas de `src/templates/push/`.

### Correo Transaccional (`src/services/email.service.ts`) y 17 Plantillas HTML
- **Prioridad Brevo HTTPS API:** Cuando `BREVO_API_KEY` está configurada, los correos se envían por HTTPS (puerto 443), evitando bloqueos SMTP en entornos cloud como Railway.
- **Fallback SMTP:** En entornos locales sin `BREVO_API_KEY`, utiliza Nodemailer con timeouts cortos.
- **17 Plantillas Institucionales (`src/templates/emails/`):** Bienvenida, recuperación de contraseña, baja de cuenta, vinculación/desvinculación, OTP antidesinstalación, alertas de sitios/apps bloqueados, límites de tiempo, permisos desactivados, intentos de desinstalación/bypass, bloqueos añadidos por adulto protegido y recordatorios de autoprotección (con enlaces y logotipo servidos desde `https://baprotegemas.vercel.app/`).
- **Formulario de Contacto Web (`POST /api/contact`):** Recibe consultas desde la landing en Vercel, aplica validación Zod, escape HTML, campo *honeypot* anti-bot y *rate limit* de 5 mensajes cada 15 minutos por IP, enviando el correo a `CONTACT_RECIPIENT_EMAIL` con `Reply-To` hacia el remitente.

---

## ☁️ Despliegue en Producción (Railway)

El backend se despliega automáticamente en **Railway** desde la rama `main`:
- **Root Directory:** `/backend`
- **URL Pública:** `https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app`
- **Endpoint API Base:** `https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api`
- **Puerto de escucha:** `process.env.PORT` (por defecto `3000`, enlazado a `0.0.0.0`).
- **Build & Start:** `postinstall` ejecuta `prisma generate`; `npm run build` compila TypeScript en `dist/` y copia las plantillas de `src/templates/emails` y `src/templates/push` hacia `dist/templates/`.
- **Variables requeridas en Railway:** `USE_MOCK_DATA=false`, `DATABASE_URL`, `DIRECT_URL`, `FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` *(opcional: `CONTACT_RECIPIENT_EMAIL`, por defecto `baprotegemas@gmail.com`)*.

---

## 🔄 Modos de Ejecución (Mock vs. Supabase PostgreSQL)

### A. Modo Base de Datos Real en la Nube (`USE_MOCK_DATA=false`) *(Configuración Activa)*
- Conecta directamente a **Supabase** mediante Prisma + PgBouncer.
- Aplicar migraciones: `npx prisma migrate dev`
- Regenerar cliente Prisma: `npx prisma generate`

### B. Modo de Datos Simulados (`USE_MOCK_DATA=true`)
- Opera completamente en memoria sin base de datos externa, ideal para pruebas offline y desarrollo aislado.

---

## 🧪 Pruebas Automatizadas (Test Suite)

El backend cuenta con **18 archivos de prueba** ejecutados con el test runner nativo de Node.js (`node:test` + `node:assert` + `tsx`):

```bash
npm test
```

### Cobertura por Módulo (`tests/`):
- **Infraestructura y utilidades:** `health.test.ts`, `firebase.test.ts`, `timezone.test.ts`, `normalize-domain.test.ts`
- **Autenticación y dispositivos:** `auth.test.ts`, `device.test.ts`, `device-pairing.service.test.ts`
- **Bloqueos y límites:** `blocklist.test.ts`, `app-limits.test.ts`
- **Telemetría, métricas y seguridad:** `telemetry.test.ts`, `metrics.test.ts`, `activity-metrics.test.ts`, `security-module6.test.ts`
- **Correos, notificaciones y contacto web:** `email-templates.test.ts`, `all-email-flows.test.ts`, `notifications-wiring.test.ts`, `contact.test.ts`, `email.test.ts`

---

## 📜 Scripts Disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor con recarga en caliente usando `tsx watch`. |
| `npm test` | Ejecuta la suite completa de pruebas automatizadas (`tsx --test tests/**/*.test.ts`). |
| `npm run build` | Compila TypeScript en `dist/` y copia las plantillas de `emails/` y `push/`. |
| `npm run start` | Inicia el servidor compilado de producción (`node dist/server.js`). |
| `npm run postinstall` | Ejecuta `prisma generate` automáticamente tras `npm install` (utilizado en Railway). |
| `npm run lint` | Valida los tipos de TypeScript con `tsc --noEmit`. |
| `npm run prisma:generate` | Regenera el cliente de Prisma basado en `schema.prisma`. |
| `npm run prisma:migrate` | Aplica migraciones pendientes a PostgreSQL en Supabase. |
| `npm run prisma:studio` | Abre la interfaz visual de Prisma Studio para inspeccionar datos. |

---

## 📡 Referencia de Endpoints y Pruebas con cURL

### Resumen de Módulos (`/api`)
- **`GET /api/health`** — Verificación de estado del servidor.
- **`/api/auth`** — Registro, login, Google Sign-In (`/google`, `/google/link`), refresh token, recuperación de clave, ubicación, token FCM, edición de perfil y eliminación de cuenta.
- **`/api/devices`** — Gestión de dispositivos vinculados, códigos de pareamiento (`/pair/confirm`, `/:id/pair/generate`), permisos, configuración y OTP antidesinstalación.
- **`/api/blocklist`** — Lista oficial LOTBA (`/official`), reglas por dispositivo (`/device/:deviceUuid`) y CRUD de dominios/apps personalizados (`/custom/domains`, `/custom/apps`).
- **`/api/telemetry`** — Heartbeats (`/heartbeat`), eventos de bloqueo (`/events/blocked`), seguridad (`/events/security`), pasatiempos y snapshots de uso de apps (`/app-usage`).
- **`/api/metrics`** — Resumen ejecutivo (`/summary`), línea temporal (`/timeline`), actividad consolidada (`/activity`), actividad por dispositivo y lectura de alertas.
- **`/api/self-control`** — Estado (`/status`), activación (`/enable`) y solicitud de desactivación (`/disable`) de la autoprotección de 24 horas.
- **`POST /api/contact`** — Recepción de mensajes desde el formulario público de la landing web.

### Ejemplos Rápidos con cURL

#### 1. Health Check
```bash
curl https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/health
```

#### 2. Registro y Login de Responsable
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"tutor@baprotege.gob.ar\",\"password\":\"password123\"}"
```

#### 3. Autenticación y Vinculación con Google
```bash
# Login o registro con Google OAuth idToken
curl -X POST https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/auth/google \
  -H "Content-Type: application/json" \
  -d "{\"idToken\":\"GOOGLE_ID_TOKEN\"}"

# Vincular cuenta Google desde la pestaña Cuenta (requiere token Bearer)
curl -X POST https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/auth/google/link \
  -H "Authorization: Bearer TU_TOKEN_AQUI" \
  -H "Content-Type: application/json" \
  -d "{\"idToken\":\"GOOGLE_ID_TOKEN\"}"
```

#### 4. Listado de Dispositivos y Generación de Código de Pareamiento
```bash
curl http://localhost:3000/api/devices \
  -H "Authorization: Bearer TU_TOKEN_AQUI"

curl -X POST http://localhost:3000/api/devices/ID_DISPOSITIVO/pair/generate \
  -H "Authorization: Bearer TU_TOKEN_AQUI"
```

#### 5. Lista Oficial LOTBA y Telemetría
```bash
curl http://localhost:3000/api/blocklist/official

curl -X POST http://localhost:3000/api/telemetry/heartbeat \
  -H "Content-Type: application/json" \
  -d "{\"deviceUuid\":\"uuid-samsung-mateo-a54\",\"vpnActive\":true,\"permissionsOk\":true,\"batteryLevel\":85,\"blocklistVersion\":4}"
```

#### 6. Formulario de Contacto de la Landing (`POST /api/contact`)
```bash
curl -X POST https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/contact \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Ana García\",\"email\":\"ana@ejemplo.com\",\"subject\":\"Consulta\",\"message\":\"Hola, quería consultar sobre la instalación.\"}"
```
*Protecciones:* valida con Zod (422), aplica *rate limit* de 5 envios/15 min por IP (429), ignora silenciosamente bots que llenen `website` y envía el correo a `baprotegemas@gmail.com` con `Reply-To` del remitente.

---

## 👥 Datos de Prueba Precargados (Modo Mock)

- **Usuario Responsable:**
  - Email: `tutor@baprotege.gob.ar`
  - Contraseña: `password123`
  - Nombre: Carlos Gutiérrez (Tutor)
- **Dispositivos Vinculados:**
  1. `Samsung Galaxy A54 (Mateo)` — Estado: **`ACTIVE`** (VPN encendida, 3 bloqueos previos).
  2. `Motorola Moto G84 (Sofía)` — Estado: **`ACTIVE`** (VPN encendida).
  3. `Xiaomi Redmi Note 13 (Lucas)` — Estado: **`PERMISSION_REQUIRED`** (VPN apagada por permiso revocado).
- **Código de Pareamiento Inicial Activo:** `483921`
