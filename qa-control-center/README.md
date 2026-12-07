# BA Protege+ — QA Control Center

Panel web estático de gestión de calidad (QA) del proyecto **BA Protege+**, preparado para desplegarse en **Vercel** y conectado directamente a **Supabase** (Auth + PostgreSQL) para trabajo colaborativo en equipo.

## Publicar en Vercel (desde el Monorepo)
1. En Vercel, selecciona **Add New → Project** e importa el repositorio `Innova-Lab-Equipo-21/Innova-Lab-Equipo-21-Control-Parental`.
2. Configura **Root Directory** como `qa-control-center`.
3. **Framework Preset:** `Other` (dejar *Build Command* y *Output Directory* vacíos; las rutas ya están definidas en `vercel.json`).
4. Pulsa **Deploy**.

También puedes desplegar desde esta carpeta con Vercel CLI (`npx vercel`) o previsualizar localmente con `npx serve .`.

## Acceso y Uso
- **Inicio de sesión:** Requiere una cuenta autorizada en **Supabase Auth** para acceder al espacio compartido del equipo QA.
- **Dashboard:** Muestra métricas compartidas (*Pass rate*, ejecuciones recientes, bugs abiertos/críticos) y permite cargar el catálogo base desde `cases.json` mediante **Cargar casos iniciales** (usa `upsert` sin duplicar casos existentes).
- **Casos de prueba y Ejecuciones:** Permite filtrar casos por módulo/ID, crear sesiones de ejecución por build (guardando *snapshot* de los casos) y registrar resultados (`PASS`, `FAIL`, `BLOCKED`, `SKIPPED`, `NOT_RUN`) con trazabilidad del usuario ejecutor.
- **Bugs (Defect Management):** Registra defectos con *Title, Description, Level - Area, Severity, Steps to reproduce, Current Behavior, Expected Behavior, Additional Notes, Attachments, Component, Affects Version, Fix Version, Platform* y *Reproduction Rate*.
- **Importar / Exportar:** En **Bugs** puedes exportar o importar listados en JSON (combina registros, omite duplicados y renumera claves `BUG-XXXX` automáticamente). En **Reportes** puedes descargar el estado completo en JSON o el catálogo de casos en CSV.

## Persistencia y Limitaciones Actuales
- **Datos compartidos en Supabase:** Todos los registros se almacenan y sincronizan en tiempo real entre miembros del equipo QA en las tablas `qa_test_cases`, `qa_test_runs`, `qa_test_results` y `qa_defects` (no depende de `localStorage`).
- **Archivos adjuntos (`Attachments`):** En el formulario de bugs solo se guardan los **nombres de los archivos seleccionados**; la subida de archivos binarios (capturas/videos a Supabase Storage) aún no está habilitada en esta versión.
