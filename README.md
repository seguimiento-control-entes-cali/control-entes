# Control de Entes · Alcaldía Distrital de Santiago de Cali

Aplicación web instalable (PWA) para el seguimiento de los requerimientos que los entes de control
(Contraloría, Procuraduría, Personería, Defensoría y otros) dirigen a las dependencias de la Alcaldía.
Despacho del Alcalde · Oficina de la Secretaría Privada.

- **Centro de mando** para el Alcalde: incumplimiento global, semáforo por dependencia, máquina del tiempo, cola de acción.
- **Expediente por dependencia**: cada secretario o director ve solo la suya (garantizado en la base de datos con RLS).
- **Notificaciones** por WhatsApp y correo institucional a secretarios y directores, con bitácora.
- **Cruces y temas**: clasificación por tema y alertas cuando varios entes piden sobre el mismo contrato, expediente o radicado.
- **Carga del Excel de control** desde la app, con vista previa de cambios y filas para revisar.
- **Planes de mejoramiento** de la Contraloría General de Santiago de Cali (formato PM_01) y de la Contraloría General de la República (Formularios 14 y 14.1): importación y exportación de Excel, reporte de avances con soporte, validación por Control Interno e indicadores de cumplimiento y avance.
- **Informe ejecutivo** en PDF con huella SHA-256, **auditoría inmutable** y registro de actividad.
- Funciona en computador y celular; se instala como app y abre sin conexión.

---

## Inicio rápido (5 minutos)

Requisitos: [Node.js 18 o superior](https://nodejs.org) y un editor (se recomienda Visual Studio Code).

```bash
npm install          # solo instala las herramientas de formato y revisión (la app no tiene dependencias)
npm run dev          # abre http://localhost:5173 con datos de ejemplo; se recarga al guardar
```

En Visual Studio Code, al abrir la carpeta aparecerán las extensiones recomendadas (Prettier, ESLint, EditorConfig).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor local con datos de ejemplo y recarga automática |
| `npm run build` | Construye la versión institucional (Supabase) en `dist/institucional/` |
| `npm run build:demo` | Construye la demostración en `dist/demo/` y el archivo único `dist/Control_de_Entes_DEMO.html` |
| `npm run build:privada` | Construye el archivo con datos reales a partir de `datos_privados/` (no se publica) |
| `npm test` | Construye y ejecuta las pruebas de `tests/` en UTC y America/Bogota (ver `tests/README.md`) |
| `npm run lint` | Revisión estática con ESLint de toda la aplicación |
| `npm run formato` | Formatea el código con Prettier |

Pruebas de extremo a extremo (recorren cada pantalla y botón con cada rol): ver `tests/e2e/recorrido.py`.

## Estructura

```
control-entes/
├── README.md, CHANGELOG.md, LICENCIAS-TERCEROS.md
├── configuracion.json        ← URL y clave pública de Supabase, remitente de correos (lo único que se configura)
├── package.json              ← herramientas de la 2.6.2 (Prettier, ESLint, SheetJS para pruebas)
├── src/                      ← versión 2.6.2: index.html, css/01…14, js/01…21, assets/escudo.png
├── public/                   ← service worker, manifiesto e íconos de la 2.6.2 (se copian a la publicación)
├── vendor/                   ← librerías, íconos y fuentes para funcionar sin internet
├── datos/demo/               ← datos ficticios para la demostración
├── datos_privados/           ← datos reales (EXCLUIDOS de git)
├── frontend/                 ← versión 3.0 (React + TypeScript), publicada en /v3/
├── backend/                  ← backend FastAPI (construido, sin conectar a la 3.0; ver docs/backend/)
├── supabase/                 ← base de datos: scripts 01…54, 00 = instalador generado, consultas, funciones
├── etl/                      ← convierte los Excel de control en CSV (Python, 2.x)
├── scripts/                  ← construcción, servidor local, publicación, instalador, respaldos
├── tests/                    ← pruebas de la 2.6.2 y de la base (PGlite); herramientas manuales; e2e
├── docs/                     ← documentación (índice en docs/README.md), manuales, backend, migración, DATIC
├── .vscode/                  ← extensiones recomendadas y formato al guardar
└── .github/workflows/        ← pruebas automáticas, publicación y tareas programadas
```

Cada carpeta principal de código, base de datos, pruebas, scripts, datos y documentos tiene su propio `README.md` con el
detalle (`public/` y `.vscode/` solo guardan archivos de instalación y del editor, y no lo necesitan).

**Cómo funciona la construcción:** `scripts/build.mjs` une la plantilla, los estilos y los 22 archivos de
lógica (dos llevan el número 19) en un único `index.html` autosuficiente (así funciona sin servidor, como app instalable y sin conexión).
Nunca se edita el archivo publicado: se edita `src/` y se reconstruye. Detalle en `docs/ARQUITECTURA.md`.

## Variantes

| Variante | Datos | Conexión | Para qué |
|---|---|---|---|
| `institucional` | Supabase (reales, protegidos por RLS) | Requiere `configuracion.json` | Uso diario de la Alcaldía |
| `demo` | Ficticios (`datos/demo/`) | No | Presentaciones públicas y pruebas |
| `privada` | Reales locales (`datos_privados/`) | No | Presentaciones internas sin conexión. **No publicar** |

## Documentación

| Documento | Contenido |
|---|---|
| [docs/README.md](docs/README.md) | Índice de toda la documentación (incluye la de DATIC, el backend y la 3.0) |
| `control-entes-documentos` (repositorio PRIVADO) | Documentos internos: auditorías, validaciones, ejecuciones en Supabase, expediente y PDF para DATIC, presentación, demo y el registro de agentes (`docs/datic/REGISTRO_AGENTES.md`), con la misma ruta que tenían aquí (desde el 2-ene-2027) |
| [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) | Capas, flujo de datos, mapa de archivos y pantallas |
| [docs/GUIA_DESARROLLO.md](docs/GUIA_DESARROLLO.md) | Cómo hacer cambios: agregar una pantalla, un botón, un rol, un tema; convenciones |
| [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) | Supabase, GitHub Pages, actualizaciones e instalación en el celular |
| [docs/SEGURIDAD.md](docs/SEGURIDAD.md) | RLS, claves, datos personales, auditoría |
| `docs/HOJA_DE_RUTA_README.md` (repositorio privado control-entes-documentos) | Orden de trabajo: Fase 1 (cifrado y modelo relacional) y Fase 2 (backend con permisos por rol y concurrencia) |
| `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos) | Plan de ejecución por pasos de la hoja de ruta, con el estado de cada tarea |
| `docs/LEY_1581_README.md` (repositorio privado control-entes-documentos) | Protección de datos personales (Ley 1581): inventario, medidas y agenda de ajustes |
| [docs/MODELO_DE_DATOS.md](docs/MODELO_DE_DATOS.md) | Tablas, vistas y funciones de la base de datos |
| [docs/REGLAS_DE_NEGOCIO.md](docs/REGLAS_DE_NEGOCIO.md) | Oportunidad, semáforo, directorio, cruces y temas, permisos |
| [docs/PLANES_DE_MEJORAMIENTO.md](docs/PLANES_DE_MEJORAMIENTO.md) | Formatos PM_01 y F14/F14.1, indicadores, flujo de avances, importación y exportación |
| [CHANGELOG.md](CHANGELOG.md) | Historial de versiones |

## Derechos

Todos los derechos reservados. El código se publica solo para consulta y transparencia; no se puede copiar,
modificar, distribuir ni usar sin autorización previa y escrita. Autoría, derechos morales y patrimoniales y
condiciones en [LICENSE.md](LICENSE.md).

## Licencia y terceros

Software de uso institucional de la Alcaldía Distrital de Santiago de Cali. Componentes de terceros en
[LICENCIAS-TERCEROS.md](LICENCIAS-TERCEROS.md).

---

<sub>Creada por Erika Yovanna Torres Valencia · Oficina Secretaría Privada.</sub>
