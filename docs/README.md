# docs/ · índice de la documentación

> **Documentos internos en un repositorio privado (2-ene-2027).** Las auditorías, validaciones, ejecuciones en Supabase,
> guías con servicios y secretos, pendientes, el expediente y el PDF para DATIC, la presentación, la demo, los borradores
> de Ley 1581 y el **registro de agentes** (`docs/datic/REGISTRO_AGENTES.md`) están en el repositorio PRIVADO
> `seguimiento-control-entes-cali/control-entes-documentos`, con **la misma ruta** que tenían aquí. Donde este repositorio
> dice «(repositorio privado control-entes-documentos)», el documento se busca allá con esa ruta. El historial de este
> repositorio no se reescribió: las versiones anteriores siguen en los commits viejos.

Los archivos `docs/HOJA_DE_RUTA_README.md` (repositorio privado control-entes-documentos) y `docs/LEY_1581_README.md` (repositorio privado control-entes-documentos) son documentos, no portadas de carpeta; conservan su
nombre porque lo citan scripts SQL ya ejecutados (`supabase/32_ids_dependencia_ente.sql:3-4`,
`supabase/33_llaves_dependencia_ente.sql:3`). Ver `docs/PROPUESTA_ORDEN_REPOSITORIO.md` (repositorio privado control-entes-documentos) §5.

## Para DATIC
| Documento | Contenido |
|---|---|
| `docs/datic/RESUMEN_EJECUTIVO.md` (repositorio privado control-entes-documentos) | **Expediente técnico vigente: se empieza aquí.** Lo completan, en la misma carpeta, ARQUITECTURA, MODELO_DE_DATOS, SEGURIDAD, FUNCIONALIDADES, INSTALACION_Y_MIGRACION, CALIDAD_Y_PRUEBAS, GOBIERNO_Y_OPERACION, LIMITACIONES_Y_PENDIENTES, PREGUNTAS_FRECUENTES_TI y ANEXO_EVIDENCIAS |
| `docs/datic/pdf/` (repositorio privado control-entes-documentos) | Versión ejecutiva de esos capítulos: el texto del PDF |
| [datic/ley1581/AVISO_DE_PRIVACIDAD.md](datic/ley1581/AVISO_DE_PRIVACIDAD.md) | Aviso de privacidad que muestra la app; los demás borradores de Ley 1581, en `docs/datic/ley1581/` (repositorio privado control-entes-documentos) |
| `docs/datic/evidencias/` (repositorio privado control-entes-documentos) | Conteos y avisos leídos en producción, pruebas integrales |
| `docs/datic/DOCUMENTO_DATIC.md` (repositorio privado control-entes-documentos) | Histórico: documento anterior al expediente; prevalece el expediente |
| `docs/datic/PRESENTACION_DATIC.md` (repositorio privado control-entes-documentos) | Guion de la presentación |
| `docs/datic/REGISTRO_AGENTES.md` (repositorio privado control-entes-documentos) | Registro de los agentes que trabajaron en el proyecto |
| `docs/datic/demo/` (repositorio privado control-entes-documentos) | Guion, matriz de permisos de planes y plan de la demostración |
| [datic/GUIA_PAQUETE_ENTREGA.md](datic/GUIA_PAQUETE_ENTREGA.md) | Cómo se arma el paquete de entrega para DATIC |
| [datic/CIERRE_POR_INACTIVIDAD.md](datic/CIERRE_POR_INACTIVIDAD.md) | Cierre de sesión por inactividad (30 minutos) |
| `docs/ENTREGA_DATIC.md` (repositorio privado control-entes-documentos) | Entrega a DATIC: qué se entrega, opciones de operación |
| [manuales/](manuales/) | Manuales en Word y PDF (instalación, manejo, módulos, técnico, planes) |

## Funcionamiento de la aplicación
| Documento | Contenido |
|---|---|
| [ARQUITECTURA.md](ARQUITECTURA.md) | Histórico de la 2.x; vigente: `docs/datic/ARQUITECTURA.md` (repositorio privado control-entes-documentos) |
| [GUIA_DESARROLLO.md](GUIA_DESARROLLO.md) | Cómo hacer cambios en la 2.x |
| [DESPLIEGUE.md](DESPLIEGUE.md) | Guía por versiones de la 2.x; para instalar: `docs/datic/INSTALACION_Y_MIGRACION.md` (repositorio privado control-entes-documentos) |
| [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md) | Resumen anterior; vigente: `docs/datic/MODELO_DE_DATOS.md` (repositorio privado control-entes-documentos) |
| [REGLAS_DE_NEGOCIO.md](REGLAS_DE_NEGOCIO.md) | Oportunidad, semáforo, directorio, cruces, permisos |
| [PLANES_DE_MEJORAMIENTO.md](PLANES_DE_MEJORAMIENTO.md) | Formatos PM_01 y F14, indicadores, flujo de avances |
| [SEGURIDAD.md](SEGURIDAD.md) | Resumen anterior; vigente: `docs/datic/SEGURIDAD.md` (repositorio privado control-entes-documentos) |
| [RESPALDOS.md](RESPALDOS.md) | Copias de seguridad y restauración |

## Plan de trabajo y datos personales
| Documento | Contenido |
|---|---|
| `docs/HOJA_DE_RUTA_README.md` (repositorio privado control-entes-documentos) | Hoja de ruta: Fase 1 (datos y modelo) y Fase 2 (backend) |
| `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos) | Plan por pasos con estado y bitácora |
| `docs/LEY_1581_README.md` (repositorio privado control-entes-documentos) | Protección de datos personales (Ley 1581) |
| `docs/PROPUESTA_MINIMIZACION_DATOS.md` (repositorio privado control-entes-documentos) | Minimización de datos (P12, P16) |
| `docs/PROPUESTA_ORDEN_REPOSITORIO.md` (repositorio privado control-entes-documentos) | Orden del repositorio (propuesta y ejecución) |

## Subcarpetas
| Carpeta | Contenido |
|---|---|
| [backend/](backend/) | Instalación del servidor, inventario, diseño de módulos (B36, B37, B38, B51, B53), rendimiento y ensayos con Supabase local. El diseño general, el plan de construcción, las preguntas abiertas, la auditoría DATIC, las validaciones y las ejecuciones: `docs/backend/` (repositorio privado control-entes-documentos) |
| [migracion/](migracion/) | Plan de la 3.0, decisiones (ADR), matriz de permisos, base bajo control (F4) |
| [diseno/](diseno/) | `tokens.json`: colores del diseño |
| [imagenes/](imagenes/) | Capturas de la demo |
| [traslado/aviso-sentisalud/](traslado/aviso-sentisalud/) | Aviso publicado en la dirección vieja (sentisalud); el paso a paso del retiro: `docs/traslado/RETIRO_SENTISALUD.md` (repositorio privado control-entes-documentos) |
