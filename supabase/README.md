# supabase/ · base de datos (PostgreSQL en Supabase)

| Contenido | Qué es |
|---|---|
| `01_…sql` a `46_…sql` | Scripts numerados, en orden. Cada cambio de base es un script nuevo, idempotente y con consulta de verificación al final |
| `00_instalar_todo.sql` | **Generado**, no se edita a mano: `node scripts/generar-instalador.mjs`. Une todos los `NN_*.sql` en una sola transacción, salvo los de `EXCLUIDOS` (`scripts/generar-instalador.mjs:24`): 11 (datos reales), 15 (ya no hace nada), 21, 25 y 38 (programan tareas; se ejecutan aparte) |
| `consultas/` | Consultas de solo lectura (`huella_esquema.sql`, `medir_p16_textos.sql`, `medir_p20_nombres.sql`, `medir_p22_indices.sql`) y `lectura_previa_39_40.sql` (solo lectura, antes de ejecutar el 39 y el 40), `deshacer_39.sql` y `deshacer_40.sql` (reversas de los scripts 39 y 40: se ejecutan solo con la aprobación de Erika, primero el 40), `lectura_previa_44.sql` y `deshacer_44.sql` (lectura previa y reversa del 44; si se deshace el 39, antes se deshace el 44), `lectura_previa_46.sql` y `deshacer_46.sql` (lectura previa y reversa del 46; la reversa vuelve a abrir el hallazgo S-1), y `deshacer_28.sql`, la reversa del script 28 para emergencias (solo con aprobación expresa) |
| `functions/` | Funciones del servidor: `avisos-planes`, `gestion-cuentas`, `respaldo`, `resumen-semanal` |
| `huella_esquema.json` | Huella del esquema calculada desde los scripts (`npm run bd:huella` en `frontend/`); la usan el frontend y el backend (`backend/src/control_entes/herramientas/esquema_conocido.py:34`) |

Huecos en la numeración: el 11 no se versiona porque lleva datos reales (`docs/DESPLIEGUE.md:6-7`); el 35 está
reservado para el teléfono cifrado, aún por hacer (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md`, tareas C1 y C2). El 42 (cifrado del
celular) y el 43 («Registrar la suscripción») están reservados y todavía no existen; el 44 se hizo antes. El 45 está en
la rama `fix/cuentas-nuevas-inactivas-45` (sin unir al escribir esto). El 46 (hallazgo S-1 de `docs/datic/SEGURIDAD.md`):
los PDF del depósito `soportes` solo los lee quien ve el requerimiento o el avance al que pertenecen, el Super
administrador (también los huérfanos) y quien los subió; no depende del 45.

Cómo se ejecutan (regla de las instrucciones del proyecto): primero en `control-entes-prueba`, después en
producción, con lectura previa y verificación. Instalación y orden: [docs/DESPLIEGUE.md](../docs/DESPLIEGUE.md);
copias: [docs/RESPALDOS.md](../docs/RESPALDOS.md); tablas: [docs/MODELO_DE_DATOS.md](../docs/MODELO_DE_DATOS.md).
