# Guía · Ensayo de conexión LOCAL de la 3.0 con el backend de prueba

> Paso **a3** de [DIAGNOSTICO_CONEXION_18DIC.md](DIAGNOSTICO_CONEXION_18DIC.md) §5. Es para Claude y para Erika. Todo
> ocurre en el equipo y en los servicios de **prueba**: la base `control-entes-prueba`, el servidor de Render
> `control-entes-backend-prueba` y cuentas ficticias `@ficticio.test`. **No se publica nada, no se toca producción y la
> 3.0 que usan todos sigue igual.** Escrita el 18-dic-2026; lo marcado «por verificar» no se ha comprobado.

## 1. Qué se prueba y por qué

La 3.0 ya sabe hablar con el backend (B-50), pero eso nunca se ha probado con un **ingreso real**: el comparador B-51
corrió en bases gemelas de GitHub Actions con tokens fabricados (`B51_PARIDAD.md:123-135`). Este ensayo cubre lo que falta:
ingreso con contraseña y segundo factor, token real verificado por el backend con las claves públicas del proyecto
(`CE_AUTH_MODO=jwks`, puesto en el Render de prueba el 18-dic-2026), CORS, pantallas y la vuelta a Supabase cuando un
grupo se apaga (B-55).

Por qué no se usa la 3.0 publicada: la de producción usa la base de producción y el Render de prueba solo acepta
tokens de `control-entes-prueba` (el emisor sale de `CE_SUPABASE_URL`, `backend/src/control_entes/core/auth_config.py:86-99`).
Mezclarlas no funcionaría y solo llenaría «Salud del sistema» de producción con avisos (diagnóstico §4).

## 2. Las dos protecciones que impiden mezclar producción con prueba

1. **Guarda de la construcción** (`frontend/guarda-construccion.ts`, complemento `guardaConstruccion()` que
   `frontend/vite.config.ts` pone primero en `plugins`). Corre en **toda** construcción de la 3.0 (`npm run build` =
   `tsc -b && vite build`, `frontend/package.json`), es decir, en la publicación (`.github/workflows/publicar.yml:86`) y en
   este ensayo. Detiene la construcción si:
   - Supabase es de **producción** (`xnerfqmjgunqddpwpoep`) y `VITE_BACKEND_URL` es el backend de **prueba**
     (`backend-prueba`);
   - Supabase es de **prueba** (`znyodmfsuqegjhaknggt`) y el backend no es el de prueba ni uno local, o trae la dirección
     de producción;
   - la construcción usa la base de **prueba** y algún archivo construido trae la dirección de **producción**.
   Prueba: `frontend/pruebas/guarda-construccion.test.ts` (11 casos). Construcción real comprobada el 18-dic-2026:
   `vite build` con producción + backend de prueba termina con «Guarda de la construcción: … no se construye» y código 1.
2. **Script del ensayo** (`scripts/ensayo-conexion-local.mjs`): fija Supabase en `control-entes-prueba` (no se puede
   cambiar), solo acepta el backend de prueba o uno local, solo una clave `sb_publishable_…`, borra del entorno toda
   variable `VITE_*` heredada, construye en `build/ensayo-conexion/` (ignorada por git, `.gitignore`: `build/`), revisa que
   ningún archivo construido traiga la dirección de producción y sirve **solo** en `127.0.0.1`. No lee ni escribe
   `configuracion.json` (esa es la de producción). Prueba: `tests/ensayo-conexion-local.test.mjs` (29 verificaciones).

## 3. Antes del día del ensayo (Claude)

1. `origin/main` al día en la carpeta de trabajo y dependencias del frontend instaladas (`frontend/node_modules`).
2. Render de prueba en `main`: `GET https://control-entes-backend-prueba.onrender.com/salud` debe mostrar el `commit` de
   `origin/main` (paso a2 del diagnóstico; `backend/src/control_entes/core/config.py:116-120`) y
   `GET /api/v1/interruptor` debe responder `{"grupos":{}}` (todo apagado).
3. Clave **publicable** de `control-entes-prueba` (empieza por `sb_publishable_`; es pública por diseño, la misma que usa
   la variable de Actions `CE_PRUEBA_CLAVE_PUBLICABLE`, `.github/workflows/mantener-activo.yml:13`). La lee Claude en
   modo de solo lectura con el conector de Supabase (claves publicables del proyecto de prueba) o Erika la copia del
   panel: Project Settings → API Keys. **Nunca** la clave secreta.
4. Cuentas: las 7 `carga.b44.*@ficticio.test` (admin, alcalde, control interno, secretario y enlace de las dependencias
   1 y 2; `backend/tests/carga/sql/cuentas_carga_prueba.sql:9-11`, `:33-39`) y `admin2.prueba@ficticio.test` (admin con
   segundo factor, 8-dic-2026). **Las contraseñas no se escriben en esta guía ni en ningún archivo**: las tiene Erika.
   Qué cuentas tienen segundo factor: **por verificar** el día del ensayo (el administrador necesita `aal2` para ver datos).

## 4. Construir y servir (Claude, en el equipo)

En PowerShell, desde la carpeta del repositorio:

```powershell
$env:CE_PRUEBA_CLAVE_PUBLICABLE = 'sb_publishable_…'   # la de control-entes-prueba (pública)
node scripts/ensayo-conexion-local.mjs --servir
```

- Construye la 3.0 `institucional` con `VITE_SUPABASE_URL=https://znyodmfsuqegjhaknggt.supabase.co`, esa clave y
  `VITE_BACKEND_URL=https://control-entes-backend-prueba.onrender.com`, y la sirve en **http://127.0.0.1:5190/**.
- Al terminar de construir escribe «Revisión de la salida: N archivos, ninguno con la dirección de producción».
- Para servir otra vez sin reconstruir: `node scripts/ensayo-conexion-local.mjs --servir --sin-construir`. Otro puerto:
  `--puerto 5191` (entonces el origen de la sección 5 cambia igual). Backend local: `--backend http://127.0.0.1:8000`.
- Comprobado el 18-dic-2026 con una clave ficticia (solo para construir): 35 archivos, ninguno con la dirección de
  producción, y `http://127.0.0.1:5190/` respondió 200 con el título «Control de Entes 3.0». El ingreso real no se
  probó (clave ficticia).

## 5. Lo que cambia Erika en el Render de PRUEBA (con su «sí» de ese día)

Aunque es prueba, encender un grupo conecta una 3.0 con el backend; por eso se pide su «sí» ese día (diagnóstico §5).
En render.com → servicio **control-entes-backend-prueba** (nunca otro) → Environment:

1. **`CE_ORIGENES_PERMITIDOS`**: agregar `http://127.0.0.1:5190` separado por coma, sin quitar
   `https://seguimiento-control-entes-cali.github.io`. El backend admite `http://127.0.0.1` con puerto solo fuera de
   producción (`backend/src/control_entes/core/config.py:394`); no acepta comodines.
2. **`CE_GRUPOS_API`**: primero `lectura:solo_lectura`; al día siguiente, si todo salió bien, `lectura:completo`, y así
   por grupo (`requerimientos`, `planes`, `sistema_cuentas`; modos `completo` o `solo_lectura`,
   `backend/src/control_entes/core/config.py:69-78`; `frontend/src/datos/api/interruptor.ts:28-33`).
3. Guardar y esperar el despliegue. Si Render reinicia solo al guardar una variable: **por verificar** en ese momento.
4. Revisar (por verificar en el panel): `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO` y `CE_MONITOR_MODO`. Sin el modo
   `supabase` de almacén y funciones, la plantilla de oficio, los PDF y el grupo `sistema_cuentas` no se pueden ensayar
   (diagnóstico §2).

Comprobación de Claude después: `GET /api/v1/interruptor` muestra el grupo encendido. **Esto no afecta a la 3.0
publicada:** `configuracion.json` no trae `backendUrl`, así que la 3.0 de producción no lee este interruptor
(`frontend/src/datos/index.ts:24`; diagnóstico §1.2).

## 6. El ensayo (Erika ingresa; Claude mira)

Erika abre **http://127.0.0.1:5190/** en Edge o Chrome e ingresa con una cuenta ficticia. Claude anota cada caso.

| Grupo | Cuentas | Qué mirar |
|---|---|---|
| Ninguno encendido | cualquiera | Ingreso con contraseña y, si la cuenta lo tiene, segundo factor; la pantalla carga igual que la 3.0 publicada; en «Salud del sistema» no aparece «volvió a Supabase» |
| `lectura` | admin (`aal2`), control interno, secretario y enlace de dep 1 y 2 | Catálogos, directorio (celular completo o con los últimos 4 dígitos según el rol), histórico, auditoría, actividad y cruces: mismos datos que antes de encender; secretario y enlace solo ven lo suyo |
| `requerimientos` | enlace y secretario de dep 1 | Listar, cerrar con PDF ficticio, escalar; el de dep 2 no ve los de dep 1 |
| `planes` | enlace, control interno, admin | Formular, enviar, validar, reportar avance, prórroga, importar, papelera (B-52) |
| `sistema_cuentas` | admin2.prueba (`aal2`) | Configuración, cuentas, copias; requiere `CE_FUNCIONES_MODO=supabase` |

En cada grupo: (1) la red del navegador muestra pedidos a `control-entes-backend-prueba.onrender.com/api/v1/...` con
respuesta 200 (si responde 401 con una sesión real, el ensayo se detiene: es la prueba positiva de `jwks` que falta);
(2) «Configuración → Salud del sistema» no registra «el módulo … volvió a Supabase» (`frontend/src/datos/api/combinar.ts:90`);
(3) al final, `verificar_cadena_auditoria()` en `control-entes-prueba` devuelve ok (lectura de Claude).

**Vuelta atrás (B-55):** con la pestaña abierta, Erika quita `CE_GRUPOS_API` (lo deja vacío) y guarda. Claude mide en
cuánto tiempo la pestaña vuelve a Supabase: la 3.0 relee el interruptor cada 60 s (`interruptor.ts:37`) y un módulo que
falla queda apagado 5 min en esa pestaña (`interruptor.ts:39`). La medida real: **por verificar** en el ensayo.

## 7. Cómo apagar y dejar todo como estaba

1. Render de prueba: `CE_GRUPOS_API` vacío y quitar `http://127.0.0.1:5190` de `CE_ORIGENES_PERMITIDOS` (Erika).
2. Comprobar `GET /api/v1/interruptor` = `{"grupos":{}}` (Claude).
3. Detener el servidor local con Ctrl+C en la ventana donde corre.
4. En el navegador, la 3.0 de `127.0.0.1:5190` instaló su propio service worker; para quitarlo: borrar los datos del
   sitio `127.0.0.1:5190` en la configuración del navegador. No afecta a la 3.0 publicada (otro origen).
5. Borrar la carpeta `build/ensayo-conexion/` (es local e ignorada por git).
6. Anotar el resultado en `docs/backend/` (casos, tiempos, errores) y en CLAUDE.md, con su fecha.

## 8. Lo que este ensayo NO hace

- No publica ni cambia `configuracion.json`; no pone `backendUrl` en la 3.0 de producción.
- No usa la base de producción ni cuentas reales.
- No reemplaza el backend de producción: ese es otro servicio, con su propio «sí» (diagnóstico §5 (b)).
