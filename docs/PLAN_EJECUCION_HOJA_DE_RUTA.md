# Plan de ejecución por pasos · Hoja de ruta (Fase 1 y Fase 2)

> **Qué es:** la lista de tareas concretas para cumplir [HOJA_DE_RUTA_README.md](HOJA_DE_RUTA_README.md), con su estado.
> Se marca a medida que se avanza. El detalle de cada punto (norma, archivo, línea) sigue en
> [LEY_1581_README.md](LEY_1581_README.md) (números P20, P21…).
> **Creado:** 1-dic-2026, a pedido de Erika Yovanna Torres Valencia.

## Cómo se marca

| Marca | Significa |
|---|---|
| `[ ]` | Pendiente |
| `[~]` | En curso o hecho en el repositorio, **sin** validar |
| `[x]` | Hecho **y validado** por el agente validador (con evidencia en la bitácora) |
| `[E]` | Le toca a **Erika** (ejecutar SQL en Supabase, aprobar, publicar) |
| `[B]` | Bloqueado: depende de otro paso o de una decisión (se dice cuál) |

**Quién hace qué:** el **agente implementador** escribe scripts, pruebas y código y marca `[~]`. El **agente validador**
revisa, ejecuta las pruebas y solo él cambia `[~]` a `[x]`. Nada se ejecuta contra Supabase (ni producción ni prueba):
eso lo hace Erika y se marca `[E]`.

**Reglas fijas** (de la hoja de ruta y de CLAUDE.md): lo publicado no se rompe; primero se agrega, al final se quita;
scripts numerados desde el **32**, idempotentes y con consulta de verificación al final; toda regla nueva lleva prueba en
`tests/`; sin claves ni datos reales en el repositorio.

**Criterio de salida de cada bloque:** `npm run formato:revisar`, `npm run lint` y `npm test` en verde; con
`CE_PGLITE`, `tests/rls.test.mjs` en verde y `verificar_cadena_auditoria()` con `ok = true` tras instalar los scripts
nuevos; `00_instalar_todo.sql` regenerado; la 2.x y la 3.0 sin cambios de comportamiento.

---

## FASE 1 · Datos y modelo relacional

### Bloque A · Medir (P20, P22) · solo lectura

- [x] A1. Consulta de solo lectura `supabase/consultas/medir_p20_nombres.sql`: cuántos `organismo`/`ente` del histórico,
  directorio y notificaciones no coinciden con `dependencias` y `entes` (exactos, por `org_oficial()` y sin pareja), con
  la lista de los que no emparejan.
- [x] A2. Consulta de solo lectura `supabase/consultas/medir_p22_indices.sql`: llaves foráneas sin índice.
- [x] A3. Prueba de que A1 y A2 corren sin error y no escriben nada (PGlite con datos ficticios).
- [E] A4. Erika ejecuta A1 y A2 en **producción** (son de solo lectura) y pega el resultado aquí abajo.
- [ ] A5. Con el resultado de A1: lista de nombres que hay que emparejar a mano (sin datos personales en el repositorio).

Resultado de A4: _(pendiente)_

### Bloque B · Llaves foráneas por pasos compatibles (P21, P22, P23)

- [x] B1. Script **32**: columnas `dependencia_id` / `ente_id` **vacías y opcionales** en histórico, directorio y
  notificaciones (y `informes.dependencia_id`).
- [x] B2. Script 32 (mismo): llenado inicial emparejando con `org_oficial()`; lo que no empareje queda `null` y se lista.
- [~] B3. Script 32 (mismo): disparadores que rellenan el id cuando la app publicada inserta o cambia el texto (la app
  no se entera).
  Observación (validador): en PGlite, 4.000 inserciones pasaron de 58 ms a 2.580 ms con el disparador; medir la carga de
  Excel (`cargar_historico`) en `control-entes-prueba` frente al tiempo máximo por consulta del rol `authenticated`.
- [x] B4. Script **33**: llaves `not valid` + `validate constraint`.
- [x] B5. Script **34**: índices de las columnas con llave (P22, lista del Resumen sencillo parte C).
- [x] B6. Pruebas en `tests/` (PGlite): columnas, llenado, disparador al insertar/actualizar texto, rechazo de id
  inexistente, auditoría `ok = true`, RLS sin cambios, idempotencia (correr dos veces).
- [B] B7. `pm_planes.ente_id` obligatorio. **Bloqueado por A4** (saber si hay planes sin `ente_id`).
- [B] B8. uuid sueltos hacia `profiles(id)` (P23). **Bloqueado:** decisión pendiente (`on delete set null` o no borrar
  cuentas).
- [E] B9. Erika ensaya 32→34 en `control-entes-prueba`, luego producción; `npm run bd:huella` en `frontend/` después.
- [B] B10. Retirar el texto viejo. **Bloqueado:** solo cuando la app nueva escriba el id y esté publicada.
- No se toca: `audit_log`, `hist_key`, `tema_manual.row_key`, `cruce_revision.clave` (P24).

### Bloque C · Cifrado del celular en modo compatible (P8, P27, P12, P16)

- [B] C0. **Decisión de Erika:** método de cifrado (pgcrypto con clave en Vault) y quién puede ver el número.
- [ ] C1. Script **35**: columnas `telefono_cifrado` y `telefono_huella` (unicidad) en directorio, notificaciones y
  dependencias; funciones de cifrar y huella que leen la clave de Vault (nunca en el repositorio).
- [ ] C2. Script 35: llenado desde la columna actual y disparador que mantiene las nuevas al día.
- [ ] C3. Función `telefono_de(...)` que devuelve el número solo a los roles autorizados.
- [ ] C4. Pruebas (PGlite, con clave ficticia de prueba): cifra, descifra solo con rol autorizado, unicidad por huella.
- [B] C5. App 2.x y 3.0 leen por la función. **Publicación nueva: requiere aprobación de Erika** y prueba del WhatsApp.
- [B] C6. Vaciar la columna en claro y ajustar índice y restricción. **Solo después de C5.**
- [B] C7. Cifrar la copia semanal de Supabase (P27). **Bloqueado:** decisión de dónde vive la clave.
- [ ] C8. Propuesta para no guardar el texto completo del WhatsApp (P12) y revisión de datos sensibles en texto libre
  (P16): documento, sin cambiar datos.

### Bloque D · Documentos (P1 a P7) · Jurídica, en paralelo

- [E] D1. Política de tratamiento, aviso de privacidad, RNBD, contratos con encargados, incidentes. No dependen del código.

**Fase 1 termina cuando** B1–B10, C1–C7 están en `[x]` (menos lo marcado «no se toca») y la auditoría verifica `ok = true`.

---

## FASE 2 · Backend como intermediario

> **Bloqueado por la pregunta abierta 1** de la hoja de ruta: ¿lo construimos nosotros o sigue para DATIC (decisión del
> 11-nov-2026)? Mientras no se decida, solo se avanza en **documentos** que DATIC pueda usar.

- [ ] E1. Matriz de permisos por endpoint (rol × recurso × operación), sacada de las políticas RLS **reales** de los
  scripts (no de MODELO_DE_DATOS.md), en `docs/migracion/`.
- [ ] E2. Agregar a la F5 de [migracion/README.md](migracion/README.md) y a [ENTREGA_DATIC.md](ENTREGA_DATIC.md) los
  requisitos de cifrado, enmascarado y llaves (P29, P30).
- [B] E3. Meta de usuarios simultáneos. **Falta el dato** (pregunta abierta 2).
- [B] E4. Prueba de carga con datos ficticios ×10 y ×100 (P28) y medir auditoría (P25) y RLS (P26).
- [B] E5. Construir el backend. **Bloqueado por la pregunta abierta 1.**

---

## Bitácora de avance

| Fecha | Paso | Quién | Evidencia |
|---|---|---|---|
| 1-dic-2026 | Creación del plan | Claude, a pedido de Erika | — |
| 1-dic-2026 | A1, A2, A3, B1 a B6 (hechos en el repositorio, sin validar) | Agente implementador | Archivos nuevos: `supabase/consultas/medir_p20_nombres.sql`, `supabase/consultas/medir_p22_indices.sql`, `supabase/32_ids_dependencia_ente.sql`, `supabase/33_llaves_dependencia_ente.sql`, `supabase/34_indices_llaves.sql`, `tests/ayuda-pglite.mjs`, `tests/medir-p20-p22.test.mjs` (30 verificaciones) y `tests/llaves-foraneas.test.mjs` (87), estas dos registradas en `tests/ejecutar-pruebas.cjs`. Regenerados en local, sin Supabase: `supabase/00_instalar_todo.sql` (`node scripts/generar-instalador.mjs`; el generador toma solo los scripts 32 a 34), `supabase/huella_esquema.json` (`npm run bd:huella` en `frontend/`) y `frontend/src/datos/supabase/tipos.generados.ts` (`npm run tipos:bd`). Con `CE_PGLITE` apuntando a `frontend/`: `npm run formato:revisar` OK; `npm run lint` OK; `npm test` OK en UTC y America/Bogota (RLS 172, instalador 45, permisos-sobrantes 18, medir-p20-p22 30, llaves-foraneas 87); `npm run verificar` en `frontend/` OK (390 pruebas de vitest, tipos, huella al día, build). Nada se ejecutó contra Supabase. Faltan: B9 (Erika ensaya 32 a 34 en `control-entes-prueba` y luego producción; la huella ya está recalculada en el repositorio, hay que compararla con producción) y la validación por el agente validador |
| 1-dic-2026 | Validación de A1 a A3 y B1 a B6: en `[x]` A1, A2, A3, B1, B2, B4, B5 y B6; B3 queda en `[~]` (costo del disparador en la carga de Excel, por medir en `control-entes-prueba`) | Agente validador | Ejecutado por el validador, sin Supabase: `npm run formato:revisar` OK; `npm run lint` OK; `npm test` con `CE_PGLITE` apuntando a `frontend/` OK en UTC y America/Bogota (RLS 172, instalador 45, permisos-sobrantes 18, medir-p20-p22 30, llaves-foraneas 88); `node scripts/generar-instalador.mjs --revisar` «al día»; `npm run verificar` en `frontend/` OK (390/390 de vitest, tipos y huella al día, build; una primera pasada dio 3 fallas de espera en pruebas de pantalla por carga del equipo y la repetición salió 390/390). `git diff` del 00: solo cambia la línea «Contiene» y se agregan 32 a 34 al final; la huella y los tipos solo agregan. Sensibilidad (copia en la carpeta temporal): quitar el recálculo al actualizar, el apagado de `trg_dir_validar`, el `revoke` o el `validate` hace fallar `llaves-foraneas`; quitar la regla «una sola pareja» no fallaba, así que se agregó esa verificación (ahora 88 y falla). Comprobado aparte en PGlite: una falla durante el llenado deja `trg_dir_validar` encendido (se deshace la transacción); con `session_replication_role = replica` (restaurar una copia) los id quedan vacíos y repetir el 32 los llena. Corregido por el validador: comentario del 32 sobre por qué la validación no queda apagada (00 regenerado) y la verificación nueva en `tests/llaves-foraneas.test.mjs` |
