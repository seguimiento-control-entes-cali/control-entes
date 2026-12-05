# Control de Entes 3.0 · frontend

Aplicación web de la versión 3.0 (React 18, TypeScript, Vite, TanStack Query), publicada en `/v3/` del sitio de
GitHub Pages. Plan, decisiones y bitácora: [docs/migracion/README.md](../docs/migracion/README.md).

## Comandos (desde esta carpeta)

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala las dependencias exactas de `package-lock.json` (Node 20 o superior, `package.json:8`) |
| `npm run dev` | Servidor local de Vite |
| `npm run build` | Revisa tipos y construye en `dist/` |
| `npm test` | Pruebas con Vitest |
| `npm run verificar` | Todo lo que exige la CI: tipos de la base, huella del esquema, formato, tipos, ESLint, pruebas y construcción (`package.json:23`) |

Variables: copiar `.env.example` como `.env.local` (no se sube). `VITE_VARIANTE=demo` usa datos ficticios en memoria;
`institucional` usa Supabase y solo admite la clave publicable (`.env.example:1-6`).

## Carpetas

| Carpeta | Contenido |
|---|---|
| `src/features/` | Pantallas por módulo (mando, requerimientos, planes, directorio, cuentas, configuración…) |
| `src/dominio/` | Reglas puras en TypeScript (sin React ni navegador) |
| `src/datos/` | Contratos (`contratos/`) y sus dos implementaciones: `supabase/` y `demo/` |
| `src/app/`, `src/shared/`, `src/config/`, `src/styles/` | Arranque y rutas, componentes genéricos, configuración y estilos |
| `pruebas/` | Pruebas de datos y de paridad con la 2.x (usan `../tests/cargar-app.cjs`) |
| `scripts/` | Tipos generados de la base, huella del esquema, semilla de la demo, preparación de plantillas Excel |
| `plantillas/` | Formatos oficiales (PM_01 CGSC, análisis de causas) y oficio de ejemplo que la app llena |
| `public/icons/` | Íconos de la app instalable |

Las reglas de capas (qué puede importar a qué) están en `docs/migracion/README.md` §7.1 y las comprueba ESLint
(`eslint.config.js`).

## Publicación y pruebas en GitHub

- Cada envío corre el flujo «Frontend 3.0» en UTC y America/Bogota (`.github/workflows/frontend.yml`).
- Se publica solo a mano con el flujo «Publicar en GitHub Pages», que vuelve a correr `npm run verificar` en las dos
  zonas y copia `dist/` a `/v3/` (`.github/workflows/publicar.yml:53-80`). Desde el equipo: `node scripts/publicar-pages.mjs`.
