# supabase/ · base de datos (PostgreSQL en Supabase)

| Contenido | Qué es |
|---|---|
| `01_…sql` a `48_…sql` | Scripts numerados, en orden. Cada cambio de base es un script nuevo, idempotente y con consulta de verificación al final |
| `00_instalar_todo.sql` | **Generado**, no se edita a mano: `node scripts/generar-instalador.mjs`. Une todos los `NN_*.sql` en una sola transacción, salvo los de `EXCLUIDOS` (`scripts/generar-instalador.mjs:24`): 11 (datos reales), 15 (ya no hace nada), 21, 25 y 38 (programan tareas; se ejecutan aparte) |
| `consultas/` | Consultas de solo lectura (`huella_esquema.sql`, `medir_p16_textos.sql`, `medir_p20_nombres.sql`, `medir_p22_indices.sql`) y `lectura_previa_39_40.sql` (solo lectura, antes de ejecutar el 39 y el 40), `deshacer_39.sql` y `deshacer_40.sql` (reversas de los scripts 39 y 40: se ejecutan solo con la aprobación de Erika, primero el 40), `lectura_previa_44.sql` y `deshacer_44.sql` (lectura previa y reversa del 44; si se deshace el 39, antes se deshace el 44), `lectura_previa_45.sql` y `deshacer_45.sql` (lectura previa y reversa del 45; la reversa vuelve a abrir los hallazgos), `lectura_previa_46.sql` y `deshacer_46.sql` (lectura previa y reversa del 46; la reversa vuelve a abrir el hallazgo S-1), `lectura_previa_47.sql` y `deshacer_47.sql` (lectura previa y reversa del 47; la reversa vuelve a abrir el riesgo de la ruta ajena; si se deshace el 39 o el 40, antes se deshace el 47), `lectura_previa_43.sql` y `deshacer_43.sql` (lectura previa y reversa del 43; la reversa desactiva el disparador y conserva las columnas), `lectura_previa_48.sql` y `deshacer_48.sql` (lectura previa y reversa del 48; la reversa desactiva el disparador y vuelve a abrir la observación O1), y `deshacer_28.sql`, la reversa del script 28 para emergencias (solo con aprobación expresa) |
| `functions/` | Funciones del servidor: `avisos-planes`, `gestion-cuentas`, `respaldo`, `resumen-semanal` |
| `huella_esquema.json` | Huella del esquema calculada desde los scripts (`npm run bd:huella` en `frontend/`); la usan el frontend y el backend (`backend/src/control_entes/herramientas/esquema_conocido.py:34`) |

Huecos en la numeración: el 11 no se versiona porque lleva datos reales (`docs/DESPLIEGUE.md:6-7`); el 35 está
reservado para el teléfono cifrado, aún por hacer (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md`, tareas C1 y C2). El 42 (cifrado del
celular) está reservado y todavía no existe; el 43, el 44 y el 45 se hicieron antes que él.
El 43 («Registrar la suscripción», decisión de Erika del 5-dic-2026; `docs/backend/SCRIPT_43.md`): `pm_planes` guarda nombre y
cargo de quien firmó el plan y quién registró la suscripción en la app y cuándo; al pasar el plan a «en ejecución» con sesión
de usuario se exigen nombre y cargo (disparador `trg_pm_suscripcion_registro`, después de la regla H1 del 40). Requiere el 40.
El 46 (hallazgo S-1 de `docs/datic/SEGURIDAD.md`): los PDF del depósito `soportes` solo los lee quien ve el requerimiento
o el avance al que pertenecen, el Super administrador (también los huérfanos) y quien los subió; no depende del 45.
El 47 (riesgo residual del 46, `docs/backend/VALIDACION_SCRIPT_46.md` §5): `cerrar_requerimiento` y `pm_reportar_avance`
solo aceptan un PDF que la misma cuenta subió al depósito `soportes` (owner), con el formato de ruta de la app y que
ningún otro registro usa; sin PDF todo sigue igual. Requiere el 39 y el 40; se recomienda después del 46.
El 48 (observación O1 de `docs/backend/VALIDACION_PR_113.md` §3): una cuenta inactiva solo pasa a activa por la función
`gestion-cuentas` (service_role) o por el dueño de la base; con sesión de usuario, ni el Super administrador la activa
escribiendo en `profiles` (disparador `trg_profiles_activar_guard`). Desactivar y cambiar rol o dependencia siguen igual.

Script 45 (7-dic-2026): toda cuenta nueva nace inactiva (la activa el Super administrador en Gestión de cuentas) y anon
ya no ejecuta funciones security definer. Recomendaciones que el 45 NO hace:
- Registro público de Supabase Auth: queda ABIERTO por decisión de Erika (7-dic-2026: «quiero que cualquier persona con
  un correo de cali.gov.co pueda registrarse sola»). La barrera es el 45: la cuenta nace inactiva hasta que el Super
  administrador la activa. Ejecutado en prueba y producción el 7-dic-2026 (8/8 true).
- Fijar `search_path` en las 15 funciones que el asesor marca con «search_path mutable» (no son security definer; varias
  son SQL inmutables que PostgreSQL expande en línea y fijarles `search_path` lo impide): script aparte con su prueba.
- Las 21 funciones security definer que authenticated puede ejecutar son las RPC del negocio (revisan el rol por dentro)
  y las 6 que usan las políticas y la app: se dejan; el asesor las marca como aviso.

Cómo se ejecutan (regla de las instrucciones del proyecto): primero en `control-entes-prueba`, después en
producción, con lectura previa y verificación. Instalación y orden: [docs/DESPLIEGUE.md](../docs/DESPLIEGUE.md);
copias: [docs/RESPALDOS.md](../docs/RESPALDOS.md); tablas: [docs/MODELO_DE_DATOS.md](../docs/MODELO_DE_DATOS.md).
