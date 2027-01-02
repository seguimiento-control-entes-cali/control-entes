# Política de seguridad · Control de Entes

Aplicación de la Alcaldía Distrital de Santiago de Cali para el seguimiento de requerimientos de entes de control y
planes de mejoramiento. Responsable: Oficina de la Secretaría Privada y Despacho del Alcalde.

## Versiones que reciben correcciones de seguridad

| Versión                  | Carpeta     | Estado                                                                      |
| ------------------------ | ----------- | --------------------------------------------------------------------------- |
| 3.0 (React + TypeScript) | `frontend/` | En uso (publicada en `/v3/`). Recibe correcciones.                          |
| 2.6.2                    | `src/`      | Retirada: su dirección redirige a `/v3/`. Recibe solo correcciones graves. |
| Backend 0.1.0 (FastAPI)  | `backend/`  | Construido y en preproducción con datos ficticios; no está conectado a ninguna app. Recibe correcciones. |
| 2.6.0 y anteriores       | —           | Sin soporte. La dirección vieja muestra solo el aviso de traslado.          |

## Cómo reportar una vulnerabilidad

**No abra un _issue_ público** ni publique el detalle en otro sitio.

1. Use el reporte privado de GitHub: pestaña **Security** del repositorio → **Report a vulnerability**. Si esa opción
   no aparece, escriba a la Oficina de la Secretaría Privada y Despacho del Alcalde por los canales institucionales de
   la Alcaldía de Cali, indicando solo que tiene un reporte de seguridad para «Control de Entes»; allí le dan un medio
   privado para enviar el detalle.
2. Incluya: qué componente (3.0, 2.6.2, backend, base de datos o funciones), pasos para reproducirlo, qué se puede ver
   o cambiar, y desde qué rol.
3. **No pruebe contra producción** ni con datos reales: use la demo con datos ficticios (`npm run dev`) o una copia
   local. No intente leer, cambiar ni borrar información de otras personas.

## Qué pasa después

- Acuse de recibo y primera valoración: en un plazo objetivo de 5 días hábiles.
- La corrección se trabaja en una rama privada o sin publicar el detalle, con prueba que demuestre el arreglo, y pasa
  por las pruebas obligatorias de `main` antes de publicarse.
- Los cambios en la base de datos se entregan como scripts numerados, se ensayan primero en el proyecto de prueba y
  después en producción.
- Si el caso involucra datos personales (Ley 1581 de 2012), se informa a la Oficina responsable y a DATIC para lo que
  corresponda.

## Controles que ya tiene el proyecto

- Permisos en la base de datos con RLS en todas las tablas, probados rol por rol en cada cambio (`tests/rls.test.mjs`).
- Bitácora de auditoría encadenada que no se puede editar ni borrar (`supabase/01_schema.sql`).
- Ninguna clave secreta en el código: la única clave en el repositorio es la publicable de Supabase (pública por
  diseño). Ver `.gitignore` y `docs/`.
- Revisión automática en GitHub Actions: Dependabot (`.github/dependabot.yml`), `npm audit`, `pip-audit` y Trivy
  (`.github/workflows/vulnerabilidades.yml`) y escáner de secretos gitleaks (`.github/workflows/secretos.yml`); detalle en
  `docs/datic/SEGURIDAD.md` (repositorio privado control-entes-documentos) §8.
