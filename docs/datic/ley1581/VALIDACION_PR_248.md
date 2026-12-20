# Validación del PR #248 · Aviso de privacidad en la 3.0

Validador distinto del implementador. Fecha: 20-dic-2026. Sin tocar Supabase ni Render reales.

**Veredicto: aprobado con correcciones.** DATIC no ha revisado ni aprobado el texto.

## 1. Datos que el aviso afirma

Se leyó cada fila del §5 de `AVISO_DE_PRIVACIDAD.md` contra los scripts y la 3.0. Lo que decía era cierto, pero faltaban datos:

| Faltaba | Comprobación | Corrección |
| --- | --- | --- |
| Dirección IP y navegador de cada ingreso | Supabase Auth **sí** los guarda: columnas `user_agent` e `ip` de `auth.sessions` (`migrations/20231027141322_add_session_refresh_columns.up.sql`), llenadas con cada sesión (`internal/models/refresh_token.go:57-58`, `:130-135`) y al renovarla (`internal/tokens/service.go:617-626`); código público leído en el commit 2732acc. La documentación oficial remite a la columna `ip` de `auth.sessions` (https://supabase.com/docs/guides/auth/audit-logs) | En el aviso, el borrador y `SEGURIDAD.md` §10.1 |
| Contraseña y clave de la verificación en dos pasos | `auth.users.encrypted_password` guarda solo una huella bcrypt (https://supabase.com/docs/guides/auth/password-security); `auth.mfa_factors.secret` | En el aviso y el borrador |
| Errores de la aplicación, con el correo de la persona | `supabase/17_respaldos_y_monitoreo.sql:27-36`, `:50-63`; lo llama la 3.0 (`frontend/src/datos/supabase/index.ts:1129`) | En el aviso y el borrador |

No se leyó `auth.sessions` de los proyectos reales: la afirmación se apoya en el código y la documentación de Supabase.

## 2. Normas

Leídas en el gestor normativo de Función Pública (Ley 1581, `norma.php?i=49981`; Decreto 1074, `norma.php?i=76608`):

- Ley 1581: art. 8 (los seis derechos), art. 12 (qué informar), art. 14 (10 días hábiles, hasta 5 más) y art. 15 (15 días
  hábiles, hasta 8 más). El aviso decía «prorrogables en los términos de la Ley»; ahora dice cuánto y que se informa el motivo.
- Decreto 1074, art. 2.2.2.25.3.3: los cuatro elementos mínimos están.
- Dirección, teléfonos y título de la página enlazada: iguales a los de la página 1344 de cali.gov.co.

## 3. Otras correcciones

- El párrafo de datos, muy largo, quedó en dos: «Datos de quien usa la aplicación» y «Datos de otras personas».
- Prueba nueva: el borrador y la app deben decir lo mismo palabra por palabra (antes solo era una instrucción).
- Cinco casos nuevos de correo o enlace engañoso (sitio parecido, usuario antes del dominio, código con la dirección oficial,
  dos destinatarios, dominio parecido). El filtro ya los rechazaba.
- `docs/presentacion/GUION_PRESENTACION.md`, `docs/presentacion/PREGUNTAS_DIFICILES.md`,
  `docs/datic/demo/PREGUNTAS_PREVISTAS_DATIC.md` y `docs/datic/ANEXO_EVIDENCIAS.md` ya no dicen que falta el aviso.

## 4. Pruebas

- Pruebas del cambio: 22 de 22; tipos y lint de las carpetas tocadas sin errores. Batería completa: GitHub Actions del PR.
- **Mutaciones propias: 18 de 18 detectadas** (16 antes de dividir el párrafo, cambio que no toca la lógica, y 2 después): correo vacío,
  «POR DEFINIR», correo ajeno, otro correo válido sin actualizar el documento, enlace peligroso, filtros de correo y de
  enlace anulados o debilitados, IP retirada, plazo cambiado, enlace del ingreso retirado o sin efecto, cursor que no vuelve,
  ventana sin enlace a la política o sin versión, dato borrado del aviso y botón de «Mi cuenta» sin efecto.
- **Sin conexión:** con el servidor apagado, la demo construida abre y muestra el texto completo.
- **Robot E2E:** sus selectores (`#correo`, `#clave`, botón «Ingresar», ventanas por nombre) no chocan con el texto nuevo. Además se
  corrió una vez sobre la rama, con la base local dentro de GitHub (ejecución 50662154987, commit 63086b3): 10 de 10 casos sin
  el backend y todos en OK con el backend.

## 5. Revisión visual (Edge, demo)

Altura del borde inferior de «Ingresar», sin el recuadro de usuarios de prueba y con «¿Olvidaste tu contraseña?», para
imitar la pantalla real:

| Pantalla | Antes | Con el aviso | ¿A la vista? |
| --- | --- | --- | --- |
| 1280x600 | 422 | 399 | Sí |
| 375x667 | 463 | 415 | Sí |
| 375x812 | 536 | 469 | Sí |

En 1280x600 y 375x667 la página ahora se desplaza unos 60 y 40 puntos, solo para terminar de ver la línea de autoría; el botón
y el enlace del aviso se ven sin desplazarse. No hay desborde horizontal. En la demo, el recuadro de usuarios de prueba ya
dejaba el botón fuera de la primera vista y el aviso no lo movió.

## 6. Por verificar

- Revisión del texto por DATIC; buzón definitivo; versión y acto que adopta la política.
- Si el aviso debe nombrar a los encargados (Supabase, GitHub, Google, WhatsApp) y que la base está en Estados Unidos
  (`ENCARGADOS_Y_TRANSFERENCIA.md`, E6). El contenido mínimo del decreto no lo pide expresamente.
- «Los cambios sustanciales se informan en la pantalla de ingreso»: la app muestra la versión del aviso, pero no tiene un
  mensaje automático de cambio; quien cambie el texto debe anunciarlo ahí.
