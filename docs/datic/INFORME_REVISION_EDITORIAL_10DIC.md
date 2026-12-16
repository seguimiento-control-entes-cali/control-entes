# Informe de la revisión editorial del expediente ejecutivo para DATIC

> **Alcance:** este documento describe la rama `docs/expediente-editorial-10dic` (PR #179), cuyos cambios en
> `docs/datic/pdf/` y en el PDF **no** están en el expediente vigente. Sus páginas, huellas y citas (por ejemplo,
> `pdf/LIMITACIONES_Y_PENDIENTES.md`) corresponden a esa rama; se conserva como registro del trabajo.

Documento de trabajo (no forma parte del PDF). Rama `docs/expediente-editorial-10dic` (desde
`origin/docs/expediente-al-dia-9dic` 34c3c01), PR #179 hacia esa misma rama. Plan: `PLAN_REVISION_EDITORIAL_10DIC.md`.
**Sin validar:** lo debe revisar otro agente.

## 1. PDF antes y después

| Dato         | Antes (34c3c01)                                                    | Después                                                            |
| ------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Páginas      | 55                                                                 | 52                                                                 |
| SHA-256      | 5667f104b83e2500f8476f3aeeea53baee5649bef6e30c33335219f1521629cd   | 9b0e2c3cd57bfbab6f6ca39e91b2ef8b6773dacdab82af1959edfd42da410fe1   |
| Tamaño       | 1.346.439 bytes                                                    | 1.155.875 bytes                                                    |

Regenerar sin cambios en la rama dio 55 páginas y el mismo texto extraído (`pdftotext -layout`, `diff` sin
diferencias); la huella binaria cambia en cada generación por los metadatos de fecha, así que la huella de arriba
identifica este PDF concreto, no el contenido. Comando: `node scripts/expediente-pdf.mjs docs/datic/pdf "<pdf>"
<mermaid.min.js>` con el mermaid de la carpeta temporal indicada en el encargo.

## 2. Hallazgos y estado

| Hallazgo | Estado | Dónde (después) |
| --- | --- | --- |
| F1.1 Enlace privado a claude.ai | Hecho: quitado | `pdf/MODELO_DE_DATOS.md` §4 (antes :68) |
| F1.2 «4 Edge Functions» como producción | Hecho: 4 en el repositorio, 3 desplegadas, `avisos-planes` sin desplegar | `pdf/RESUMEN_EJECUTIVO.md:28`, `pdf/INSTALACION_Y_MIGRACION.md:16`, `pdf/FUNCIONALIDADES.md:213-219`; diagrama de `pdf/ARQUITECTURA.md` §1 ya no las cuenta |
| F1.2 (detallada) | Hecho, alineado | `RESUMEN_EJECUTIVO.md:24`, `PREGUNTAS_FRECUENTES_TI.md:29`, `INSTALACION_Y_MIGRACION.md:29`, `DOCUMENTO_DATIC.md:502` |
| F1.3 JWT de `gestion-cuentas` | Hecho: «Apagada (valida la sesión por su cuenta)» | `pdf/INSTALACION_Y_MIGRACION.md:89`; detallada `INSTALACION_Y_MIGRACION.md:195`, `LIMITACIONES_Y_PENDIENTES.md:107` (L-55) |
| F1.3 Versión desplegada «por verificar» | Hecho: quitado de §7; versiones 7, 8 y 6 en §6.1 | `pdf/FUNCIONALIDADES.md:213-215` |
| §1 Vista general | Hecho: párrafo propuesto + `/prueba/` (demo sin Supabase, verificado en `frontend/src/datos/index.ts:16` y `.github/workflows/publicar.yml:91-103`); sin Vercel ni JSON de salud; capacidades del backend pasan aquí | `pdf/ARQUITECTURA.md:6-20` |
| Diagrama general | Hecho: cajas y verbos sencillos, sin versiones ni detalles internos | `pdf/ARQUITECTURA.md` §1 |
| §2 Tecnologías | Hecho: una tabla + frase de versiones fijadas; sin linters ni herramientas de desarrollo | `pdf/ARQUITECTURA.md:64-77` |
| §2.5 Integración continua | Hecho: una línea que remite al cap. 7 (queda como §2.1) | `pdf/ARQUITECTURA.md:79-81` |
| §4 Flujo de una petición | Hecho: diagrama de negocio y resumen en 3-4 frases; el cierre remite a Funcionalidades §5.1 | `pdf/ARQUITECTURA.md:118-141` |
| §5 Flujo con backend | Hecho: un párrafo, sin diagrama; conserva 8 días hábiles, interruptor y vuelta atrás | `pdf/ARQUITECTURA.md:143-149` |
| §6 Brechas | Hecho: lista corta que remite al cap. 8 | `pdf/ARQUITECTURA.md:151-158` |
| §7 Mermaid 11.17.2 | Hecho: quitado | `pdf/ARQUITECTURA.md:160` |
| Términos RLS, TOTP, p95 | Hecho (primera aparición, en el Resumen) | `pdf/RESUMEN_EJECUTIVO.md:28` y `:57` |
| Términos MFA, aal2 | Hecho | `pdf/SEGURIDAD.md:55-56` |
| Término JWKS | Hecho | `pdf/ARQUITECTURA.md:146` |
| Fase 3 · Pendientes en un solo lugar | Hecho: cap. 8 §3, 8 temas | `pdf/LIMITACIONES_Y_PENDIENTES.md:26-90` |
| Poda: registro cerrado | Hecho: queda en Seguridad §1.6 | `pdf/GOBIERNO_Y_OPERACION.md:71`, `pdf/INSTALACION_Y_MIGRACION.md:80` |
| Poda: copias | Hecho: queda en Instalación §6 (con el RPO de ~7 días) | `pdf/GOBIERNO_Y_OPERACION.md:27`, `pdf/INSTALACION_Y_MIGRACION.md:189` |
| Poda: celular | Hecho: queda en Seguridad §10.2 | `pdf/SEGURIDAD.md:170`, `:264`; `pdf/FUNCIONALIDADES.md:77`; `pdf/MODELO_DE_DATOS.md` §10 |
| Poda: dos firmas | Hecho: flujo completo en Funcionalidades §5.2 | `pdf/SEGURIDAD.md:97`, `pdf/MODELO_DE_DATOS.md` §2.1 |
| Poda: plan gratuito, SMTP, pg_net, Render | Hecho donde eran largas (diagrama y §6 de Arquitectura); las menciones restantes son de una línea o forman parte de tablas de decisión o instalación | — |
| Fase 4 · Roles | Hecho: matriz en Funcionalidades §4; Seguridad §2.2 remite. Comparadas celda por celda: se agregaron a Funcionalidades «corrige» requerimientos, «edita el directorio y notifica» y «eventos del sistema» (admin) y «en Actividad, solo la suya» (secretario y, por remisión, enlace) | `pdf/FUNCIONALIDADES.md:127`, `:130`; `pdf/SEGURIDAD.md:90-91` |
| Depósitos | Hecho: tabla en Modelo §9 | `pdf/SEGURIDAD.md:128`; `pdf/INSTALACION_Y_MIGRACION.md` §3.3 |
| Secretos | Hecho: tabla en Instalación §4; Seguridad §5 dice qué es secreto, dónde vive y la regla de la clave publicable | `pdf/SEGURIDAD.md:143-148` |
| Modelo §2.1 historial por script | Hecho: «Reglas de cuentas, archivos y planes en la base», sin números | `pdf/MODELO_DE_DATOS.md:31` |
| Resumen «(scripts 43 y 51)» | Hecho: quitado | `pdf/RESUMEN_EJECUTIVO.md:19` |
| Modelo §6 fila «Scripts 43, 48 y 51» | Hecho: sumada a «Guardas de reglas por rol» (9 → 12; total sigue 47). Son disparadores BEFORE: `supabase/43_registrar_suscripcion.sql:201-202`, `48_activar_solo_por_funcion.sql:119`, `51_suscripcion_dos_firmas.sql:222-223` | `pdf/MODELO_DE_DATOS.md:286` |
| Modelo §1 huella | Hecho: una frase que remite al cap. 7 | `pdf/MODELO_DE_DATOS.md:14-15` |

Corrección adicional encontrada: Seguridad §0 (S-2) decía que la cuenta nueva nace «sin rol», pero nace con rol `enlace`
e inactiva (`supabase/45_*.sql:112`, `:118-123`); ahora dice «nace inactiva, sin permisos hasta que un administrador la
active» (`pdf/SEGURIDAD.md:34`). El Gobierno §5.1 decía lo mismo y ya no lo dice.

## 3. Qué salió del ejecutivo y dónde sigue

Comprobado con `grep` en la versión detallada antes de quitar:

| Quitado del ejecutivo | Sigue en |
| --- | --- |
| Versiones de librerías (TanStack, vite-plugin-pwa, Vitest, PGlite, Starlette, uv…), ruff, mypy, import-linter, eslint-plugin-boundaries | `docs/datic/ARQUITECTURA.md` §2 |
| Diagrama general detallado (set local role, BYPASSRLS, net.http_post, 27/57/47) y mención de Vercel | `docs/datic/ARQUITECTURA.md` §1 |
| JSON de `/salud/lista` | `docs/datic/ARQUITECTURA.md` |
| Diagrama del flujo con nombres internos (validarNuevo, errorRequerimiento, trg_req_cierre_guard, páginas de 1000) y párrafo de `cerrar_requerimiento` | `docs/datic/ARQUITECTURA.md` §4 (diagrama y tabla paso a paso; `cerrar_requerimiento` en :338) |
| Diagrama del flujo con backend | `docs/datic/ARQUITECTURA.md` §5 |
| Tabla de flujos de GitHub Actions | `docs/datic/ARQUITECTURA.md` §2.5 y capítulo 7 del ejecutivo |
| Mermaid 11.17.2 | `docs/datic/ARQUITECTURA.md` y `docs/datic/MODELO_DE_DATOS.md` |
| Tabla de los scripts 43 y 45 a 51 | `docs/datic/MODELO_DE_DATOS.md` y `docs/datic/SEGURIDAD.md` (tabla por script) |
| Detalle de la huella (`npm run bd:huella`, PGlite) | `docs/datic/MODELO_DE_DATOS.md` §1 |
| Matriz por módulo de Seguridad §2.2 | Contenido incorporado a `pdf/FUNCIONALIDADES.md` §4; matriz completa en `docs/datic/SEGURIDAD.md` y `MATRIZ_PERMISOS_ROLES.md` |

## 4. Comprobaciones (salida real)

`grep` sobre el texto extraído del PDF nuevo | sobre `docs/datic/pdf/*.md`:

```
claude.ai: 0 | 0
CLAUDE.md: 0 | 0
PR #: 0 | 0
Vercel: 0 | 0
Mermaid 11: 0 | 0
4 Edge Functions: 0 | 0
```

Cifras presentes en el texto del PDF (número de líneas que las contienen): 47 scripts 3; 27 tablas 3; 26 tablas 3;
73 políticas 1; 60 de tablas 1; 47 disparadores 2; 72 rutas 1; 88 operaciones 1; 3.851 2; 485 pruebas 1; 204 agentes 2;
«4 en el repositorio» 2; «3 desplegadas» 2. Disparadores por tipo: 21 + 2 + 12 + 3 + 9 = 47.

Formato: `prettier --check "src/**/*.{js,css}"` (lo que revisa `npm run formato:revisar`) → «All matched files use
Prettier code style!». Los `.md` de `docs/datic/pdf/` no están en el alcance del formato del proyecto; `prettier --check`
sobre ellos avisa en los 9 archivos, igual que en la rama base sin cambios (no se reformatearon para no mezclar cambios).
No se tocó ningún `.mjs`, por eso no se corrió `npm test`.

Revisión visual (pdftoppm a 60 ppp y lectura de la imagen): índice (pág. 2), Resumen (4), Arquitectura (6-11), Modelo
(12-13 y 16), Seguridad (20 y 22), Funcionalidades (29 y 34), capítulo 8 (45-46): diagramas legibles e índice correcto.

## 5. Para el validador y pendientes

- Celdas que se parten, ya presentes antes: encabezado «Cantidad» en Modelo §2 y §6 («Cantida d») y nombres de rol en
  Funcionalidades §4 («Super admini strador»). Se probó «Total» y «N.º» y también se partían; se dejó «Cantidad».
- Las versiones 7, 8 y 6 de las funciones y la verificación JWT apagada vienen de la lectura del conector de Supabase hecha
  por el coordinador el 10-dic-2026; este agente no consultó Supabase.
- `docs/datic/LIMITACIONES_Y_PENDIENTES.md` (detallada) L-55 se ajustó solo en lo de «Verify JWT»; su estado sigue «Por
  verificar» por los demás valores de Auth.
- Revisar que el capítulo 8 §3 no omita ningún «por verificar» de los capítulos (se conservaron las secciones «Por
  verificar» de cada capítulo, como pide el encargo).
- El HTML intermedio que genera el script queda sin seguimiento en la carpeta; no se subió.
