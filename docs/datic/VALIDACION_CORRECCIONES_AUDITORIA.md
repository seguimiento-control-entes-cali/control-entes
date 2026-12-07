# Validación de las correcciones de la auditoría del expediente DATIC

- **Quién:** agente validador independiente (no escribió nada de lo revisado), 7-dic-2026.
- **Qué se revisó:** `git diff bc2db50..21c1934 -- docs scripts/expediente-pdf.mjs` en la rama `docs/expediente-datic`
  (sin lo que llegó de `main` por merge): `INSTALACION_Y_MIGRACION.md` (§2, §2.2, §3.2, §3.4, §3.9, §8, §9),
  `GOBIERNO_Y_OPERACION.md` completo, `SEGURIDAD.md`, `LIMITACIONES_Y_PENDIENTES.md` (L-01, L-02, L-07, L-53 a L-58),
  `RESUMEN_EJECUTIVO.md`, `PREGUNTAS_FRECUENTES_TI.md`, la marca de `DOCUMENTO_DATIC.md`, `scripts/expediente-pdf.mjs` y
  la guía de Erika en `docs/presentacion/`.
- **Contra qué:** los archivos reales del repositorio en esta rama y las anotaciones de `CLAUDE.md` (carpeta superior) sobre
  los scripts 45 y 46 (7-dic-2026) y las decisiones de Erika.

## 1. Veredicto

**APROBADO CON OBSERVACIONES.** Los cambios dicen lo mismo que `CLAUDE.md` sobre S-1 y S-2 (45: 8/8; 46: 5/5; producción
32 perfiles, 4 activos, 513 filas de auditoría, 0 eslabones rotos), presentan el registro público como **abierto por
decisión de Erika del 7-dic-2026** y dicen en todos los documentos que **solo la opción A funciona sin desarrollo**. El SQL
del primer Super administrador (§3.9) es correcto contra el esquema real. Se encontraron 10 citas mal o desactualizadas y
5 errores de redacción o de cifra; todos quedaron corregidos (sección 3). Quedan 7 observaciones que no son errores evidentes
(sección 4).

## 2. Citas comprobadas

Se comprobaron **116 citas** `archivo:línea` (o `archivo` + sección) contra el archivo real; **10 estaban mal** (todas
corregidas). Muestra por grupo:

| Grupo                              | Citas | Mal | Ejemplos comprobados                                                                                                                                                                                        |
| ---------------------------------- | ----- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/01_schema.sql`           | 13    | 1   | `:16-21` (config), `:49-50` (rol y roles), `:72-74` (disparador), `:232-234` (`trg_audit_profiles`), `:341-345`, `:350-351`, `:393-396`, `:212-226`; **mal:** `:348-349` (ver 3.1)                          |
| Scripts 05 a 46 y el `00`          | 24    | 0   | `45:113-126`, `45:40-45`, `45:51-58`, `45:171-203`, `45:128-138`, `45:164-166`, `46:11-22`, `46:81`, `41:116`, `27:28-42`, `27:41`, `39:41`, `40:39`, `39:115-117`, `00:4-5`, `00:7`, `16:1-11`             |
| `gestion-cuentas/index.ts`         | 13    | 0   | `:21`, `:54-62`, `:70-71`, `:73-82`, `:97-99`, `:100-114` (L-53), `:109-111`, `:114`, `:145-160`, `:163-188`, `:200-201`, `:235-245`                                                                        |
| 3.0 (`frontend/src`)               | 16    | 0   | `entorno.ts:43-44`, `seguridad.ts:8`, `PantallaCuentas.tsx:194`, `:431-460`, `:579-606`, `:651`, `:643-678`, `cuentas.ts:95-98`, `PantallaConfiguracion.tsx:299-305`, `:490`, `PantallaAuditoria.tsx:26-29` |
| Regla `*.supabase.co` (L-54)       | 5     | 0   | `entorno.ts:43-44`, `scripts/mantener-activo.mjs:12`, `scripts/copia-externa.mjs:98`, `backend/.../config.py:43` y `:110-112`; además `scripts/build.mjs:54-56` y `publicar.yml:73-76`                      |
| Copias, workflows y otros          | 27    | 0   | `respaldo/index.ts:40` (CONSERVAR = 14), `:148`, `copia-externa.yml:17` (lunes 7:00 a. m.) y `:59` (90 días), `mantener-activo.yml:20-21` (dos al día), `RESPALDOS.md:63-66`, `DESPLIEGUE.md:113-114`       |
| Líneas de `DATOS_POR_COMPLETAR.md` | 18    | 9   | **mal:** `PREGUNTAS_DIFICILES.md:68`, `:30`, `:209`, `:198`; `PREGUNTAS_FRECUENTES_TI.md:169`, `:201`, `:250`, `:263`; `CHULETA.md:44` (ver 3.6)                                                            |

Nota sobre L-54: la regla de la 3.0 y del backend exige exactamente 20 caracteres (`[a-z0-9]{20}`); la de los dos scripts,
uno o más (`[a-z0-9]+`). Las dos rechazan cualquier dominio que no sea `*.supabase.co`, que es lo que afirma el expediente.

### SQL del primer Super administrador (§3.9)

Correcto contra el esquema: las columnas `id`, `email`, `rol`, `activo` y `dependencia_id` existen
(`supabase/01_schema.sql:45-53`); `'admin'` está en el `check` (`:49-50`); no hay en los scripts 01 a 46 otro disparador
ni restricción sobre `profiles` que impida el `update` (búsqueda de `on public.profiles` y `alter table … profiles`: solo
`trg_audit_profiles` y la RLS); `postgres` no está sujeto a RLS, y el disparador de auditoría anota `sistema` cuando no hay
sesión (`41:116`). Desde el 45, el perfil nace con `activo = false` (`45:118-124`), así que la consulta del paso 2 debe dar
`enlace` / `false`, como dice el texto. Sin `aal2`, `current_rol()` devuelve nulo para `admin` (`27:30-33`): el paso 4 es
necesario. Sigue **no ensayado** en un Supabase vacío (el propio documento lo dice).

## 3. Errores corregidos en esta validación

1. **`profiles_read` citada en el 01** (`SEGURIDAD.md` §1.6 y `GOBIERNO_Y_OPERACION.md` §6.1 citaban
   `01_schema.sql:348-349`). El script 05 reemplaza esa política (`supabase/05_actividad_informes.sql:34-36`, agrega
   `alcalde`). Cita cambiada a `05_actividad_informes.sql:35-36`. La conclusión (una cuenta inactiva solo ve su perfil) no
   cambia: `current_rol()` es nulo si no está activa (`27:41`).
2. **`SEGURIDAD.md` §7.4, «Huecos conocidos»:** decía que S-1, S-2 y las funciones de `anon` «se cerraron con el script
   45». S-1 se cerró con el **46**. Corregido.
3. **`INSTALACION_Y_MIGRACION.md` §3.2, punto 2:** decía que el `00` contiene «01 a 45» (`main` e16397e); el `00` de la
   rama ya trae el 46 (`supabase/00_instalar_todo.sql:4`). Corregido a «01 a 46», rama al día con `main` aab8def.
4. **`INSTALACION_Y_MIGRACION.md` §3.9, paso 3:** «Es la misma sentencia que usan las pruebas»; la prueba hace un `update`
   por `id` con parámetros (`tests/cuentas-nuevas-45.test.mjs:80`), no por correo. Cambiado a «la misma actualización
   (rol, dependencia y `activo`)».
5. **`GOBIERNO_Y_OPERACION.md` §11 y `PREGUNTAS_FRECUENTES_TI.md` n.º 29:** decían que **todas** las escrituras en
   producción fueron «tras validación por otro agente». No consta así para el 36 (ejecutado con el «sí» expreso de Erika
   el 4-dic, antes de la autorización permanente) ni para el cambio de `SITIO_URL` (parte del plan de retiro de
   sentisalud, con su «sí»), según `CLAUDE.md`. Redactado como: autorización expresa o la permanente para scripts
   validados por otro agente, con ensayo previo en prueba de los scripts y la función.
6. **`DATOS_POR_COMPLETAR.md`, filas 1 a 7 y 10:** 9 números de línea corridos por las ediciones (los marcadores
   «COMPLETAR» están ahora en `PREGUNTAS_DIFICILES.md:32`, `:70`, `:207`, `:218`; `PREGUNTAS_FRECUENTES_TI.md:176`, `:208`,
   `:257`, `:277`; `CHULETA.md:45`). Corregidos.
7. **`DOCUMENTO_DATIC.md`, marca de histórico:** «prevalecen los 9 documentos del expediente» cuando el PDF ya tiene 10
   (`scripts/expediente-pdf.mjs:18-29`). Cambiado a 10 (sin Prettier, como se pidió).

## 4. Observaciones pendientes (no corregidas: requieren decisión o código)

1. **L-53 y el procedimiento de §6.2 no cierran del todo el caso de la cuenta auto-registrada.** «Activar e invitar»
   (`gestion-cuentas/index.ts:145-160`) y «Otras cuentas» solo activan y, en el primer caso, envían un enlace; **no
   invalidan la contraseña** que fijó quien hizo el registro. Si quien se registró no es el titular (por ejemplo, porque un
   filtro de correo confirmó el enlace), seguiría entrando con su contraseña. Propuesta para el implementador: al activar
   una cuenta que nació por registro público, poner una contraseña aleatoria como hace «Cambiar titular» (`:175-177`), y
   decirlo en L-53 y en `GOBIERNO_Y_OPERACION.md` §6.2.
2. **«Inactiva y sin rol».** El perfil nace con `rol = 'enlace'` (`01_schema.sql:49`) y sin efecto porque está inactivo;
   `INSTALACION_Y_MIGRACION.md` §3.9 lo dice bien («inactivas como `enlace`»), pero SEGURIDAD, LIMITACIONES, RESUMEN,
   PREGUNTAS y GOBIERNO dicen «sin rol». Sugerido: «sin rol efectivo».
3. **§3.9, paso 3:** en el SQL Editor el bloque `begin … commit` corre completo; la instrucción «si dice UPDATE 0: ROLLBACK»
   no se puede aplicar a mitad. Es inocuo (con 0 filas no cambia nada), pero conviene escribirlo en dos pasos.
4. **Ventana sin cambios:** `CHULETA.md:58` y `GOBIERNO_Y_OPERACION.md` §5 dicen «19-dic-2026 al 6-ene-2027»; `CLAUDE.md`
   dice «solo antes del 18-dic-2026 o después del 7-ene-2027» (y en otro punto permite el paso 5 «desde el 7-ene»). Por
   aclarar con Erika qué fechas exactas valen.
5. **Registro abierto:** Erika quiere que «cualquier persona con un correo de cali.gov.co pueda registrarse sola»
   (`CLAUDE.md`, decisiones del 7-dic), pero ninguna de las dos apps tiene pantalla de registro (`SEGURIDAD.md` §1.1;
   búsqueda de `signUp` en `frontend/src` y `src/js`: 0). El expediente ya lo dice y lo pregunta (`DATOS_POR_COMPLETAR.md`
   n.º 14); además `CLAUDE.md` anota «preguntado a Erika si acepta ese paso de activación; ver respuesta» sin la respuesta:
   **por verificar**.
6. **`PREGUNTAS_DIFICILES.md:121`:** queda «[COMPLETAR el jueves: estado del script 47]».
7. **Región de Supabase (§10 de GOBIERNO):** la fuente sigue siendo solo `CLAUDE.md` («East US»); el documento ya lo marca
   «por verificar» con el panel.

Sin contradicciones encontradas en: la 2.x (todos los documentos revisados la dan por retirada desde el 20-nov-2026,
ninguno dice «en uso»), las cifras de copias (14 diarias, `respaldo/index.ts:40`; externa semanal, `copia-externa.yml:17`,
90 días, `:59`), el RPO (1 día; hasta unos 7 si se pierde el proyecto, marcado como deducción), la consulta para no pausar
(dos veces al día, `mantener-activo.yml:20-21`) y el uso de IA (§11 no dice más de lo que consta en `CLAUDE.md`).

## 5. Comandos ejecutados (salida real, 7-dic-2026)

- `npx prettier --check` sobre los 5 `.md` tocados (sin `DOCUMENTO_DATIC.md`): «All matched files use Prettier code
  style!».
- `npm run formato:revisar`: «All matched files use Prettier code style!».
- `npm run lint`: construcción demo y ESLint sin errores.
- `npm test`: «Todas las pruebas pasaron en UTC y America/Bogota» (las pruebas de PGlite se omitieron porque no se indicó
  `CE_PGLITE`; este cambio solo toca documentos).
