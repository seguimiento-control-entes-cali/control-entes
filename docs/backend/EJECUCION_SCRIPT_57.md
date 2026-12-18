# Ejecución del script 57

Script `supabase/57_completar_dependencia_hallazgos.sql` (md5 `1f1dc03aef001d988d75a398539c060e`), validado en
[VALIDACION_PR_210.md](VALIDACION_PR_210.md). Ejecutado el 18-dic-2026 por el conector de Supabase como `postgres`, sin
usuario, con el encabezado de comentarios abreviado y el cuerpo igual. PostgreSQL 17.11 en las dos bases.

| Comprobación | `control-entes-prueba` | Producción |
|---|---|---|
| Guardas antes | la del 40 y la del 55; 5 disparadores activos | la del 40 y la del 55; 5 disparadores activos |
| Hallazgos que se completarían antes | 0 (sus 3 acciones no tienen dependencia) | 5 |
| Verificación del script | 3 de 3 en `true`; nada que completar | 5 de 5 en `true`; completados 5; sin resolver: ninguno |
| Auditoría antes y después | 66 y 66, 0 eslabones rotos | 515 y 520 (+5, usuario «sistema»), 0 eslabones rotos |
| Huella de estados de los hallazgos | `48921369…`, sin cambio | `b2e6d4e0…`, igual antes y después |
| Huella de las acciones | `e68aa4da…`, sin cambio | `a6ff50d8…`, igual antes y después |
| Evento `script-57` | ninguno | id 27, 18-dic-2026 05:53:06 UTC |
| Otros datos después | sin cambios | 204 requerimientos, 3 planes, 5 hallazgos y 7 acciones |

## Ensayo con datos ficticios en la base de prueba

Dentro de una operación que se deshizo completa (terminó con un error provocado a propósito), se le puso dependencia a dos de
las tres acciones ficticias (1 y 2) y se corrió el bloque del 57:

- completó el hallazgo 1 con la dependencia 1 y el hallazgo 2 con la 2;
- dejó sin tocar el hallazgo 3, cuya acción no tiene dependencia;
- la auditoría registró 2 cambios, de usuario «sistema», solo en `dependencia_id` y `updated_at`, con 0 eslabones rotos;
- quedó el evento con la lista exacta para la reversa.

Después del ensayo, todo quedó igual que antes: 0 acciones y 0 hallazgos con dependencia, 0 eventos del 57, auditoría 66 y las
mismas huellas.

## Los 5 hallazgos completados en producción

Todos validados, en planes en ejecución, y cada uno con la única dependencia de sus acciones (todas activas):

| Plan (denuncia fiscal) | Hallazgo | Dependencia |
|---|---|---|
| 896-2025 | 1 | 7 · Departamento Administrativo de Hacienda Municipal |
| 896-2025 | 2 | 22 · Secretaría de Seguridad y Justicia |
| 896-2025 | 3 | 22 · Secretaría de Seguridad y Justicia |
| 505-2025 | 1 | 3 · Departamento Administrativo de Control Interno |
| 042-2025 intersectorial | No.1 | 28 · Unidad Administrativa Especial de Gestión de Bienes y Servicios |

## Efecto

Producción ya no tiene hallazgos sin dependencia responsable: los informes y filtros por dependencia los cuentan bien. Nadie
estaba bloqueado antes (las acciones ya tenían dependencia), así que el uso diario no cambia.

## Volver atrás

`supabase/consultas/deshacer_57.sql` devuelve a vacío solo los hallazgos del evento que sigan validados y con esa misma
dependencia. Usarla requiere el «sí» de la responsable, porque cambia datos reales.

## Por verificar

Que en la 3.0 los 5 hallazgos aparezcan con su dependencia en Planes de mejoramiento.
