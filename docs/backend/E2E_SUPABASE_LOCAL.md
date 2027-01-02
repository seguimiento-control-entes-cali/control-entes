# El robot de la app real sobre una Supabase local, en GitHub Actions

El robot de `docs/backend/PRUEBAS_APP_REAL.md` (repositorio privado control-entes-documentos) hace los mismos casos, sin y con el backend propio, contra una
Supabase que se enciende **dentro del runner** de GitHub y desaparece al terminar. No gasta la cuota de transferencia de
la organización (L-64), no usa secretos de GitHub y no necesita a nadie.

**No reemplaza** la corrida final contra `control-entes-prueba`: ver §5.

## 1. Cómo se corre

Actions → «Pruebas de la app real en Supabase local (E2E)» → Run workflow → modo (`los dos`, `sin backend` o
`con backend`). Flujo: `.github/workflows/e2e-app-real-local.yml`. Solo a mano; no publica nada. El botón aparece cuando el
flujo está en `main`.

El artefacto `e2e-app-real-local-<modo>-<corrida>` (14 días) trae el resumen, las capturas de las fallas y el PM_01
ficticio. Antes de subirlo se revisa que ningún archivo traiga contraseñas, el segundo factor, claves secretas ni sesiones
(`supabase-local.mjs --revisar-artefactos`).

## 2. Qué se enciende

| Pieza | Cómo |
|---|---|
| Supabase | CLI 3.7.0, con su huella SHA-256 fijada. PostgreSQL 17, Auth, Storage, API, pooler (Supavisor, modo transacción) y funciones. Configuración: `tests/e2e/app-real/supabase-local/config.jsonc` |
| Base | Los scripts de `supabase/`, con `generar({ comoProduccion: true })` (`scripts/generar-instalador.mjs`), sin el 37, que se instala aparte y después (rol `ce_app`, como quedó en producción el 27-dic-2026), más el 57 y el 42. La clave del celular se crea al azar dentro de Vault y no sale de la base |
| Función | `gestion-cuentas`, la del repositorio, con *Verify JWT* apagado, como está desplegada |
| Cuentas | Las seis `@ficticio.test` del robot, con contraseña al azar en cada corrida (oculta en el registro antes de usarse). Nacen inactivas (script 45) y las activa `preparar_cuentas_e2e.sql`. El segundo factor lo inscribe `inscribir-totp.mjs` |
| 3.0 | Construida en el runner con `VITE_SUPABASE_URL=http://127.0.0.1:54321` |
| Backend | El de la rama, con `CE_AUTH_MODO=jwks` contra las claves públicas de esa Supabase y `ce_app` por el pooler local |

No se instalan: el 11 (datos reales), el 15 (ya no hace nada), el 21, el 25 y el 38 (tareas de `pg_cron`; el 21 exige una
dirección `https` de Supabase) y el 24 (tampoco está en producción). Si aparece un script nuevo sin decidir, la
preparación se detiene (`planDeInstalacion`).

## 3. Cómo se garantiza que no toca los proyectos reales

1. **Destino explícito.** Solo con `CE_E2E_DESTINO=local` se acepta una Supabase local, y entonces **todo** (Supabase, la
   app y el backend) debe estar en `127.0.0.1`. Sin esa variable, el robot acepta lo mismo que antes: solo
   `control-entes-prueba`. Producción se rechaza siempre.
2. **No se puede publicar por error.** `frontend/guarda-construccion.ts` exige `VITE_SUPABASE_LOCAL=si` para construir con
   una dirección local (`127.0.0.1` o `localhost`) y revisa que lo construido no nombre producción ni prueba. `publicar.yml` no pone esa variable y
   además rechaza toda dirección que no sea `https://<proyecto>.supabase.co`. El backend acepta la dirección local solo con `CE_ENTORNO` `desarrollo` o `prueba`.
3. **Cortafuegos** (`tests/e2e/app-real/cortafuegos.mjs`). Antes de instalar nada se ponen reglas de `iptables` que cortan
   y **cuentan** las consultas DNS y los saludos TLS hacia `*.supabase.co` y `*.onrender.com`, y las consultas DNS del pooler
   real (`*.pooler.supabase.com`). Valen para el runner y para los contenedores. Al ponerlas se demuestra que cortan; al
   final la cuenta debe ser 0 y se repite la prueba, también desde el contenedor de la base. Si no, la corrida falla.
4. **El navegador.** El robot anota a qué servidores habló y falla si alguno no es `127.0.0.1`.

Límite del cortafuegos: reconoce los nombres en DNS y en TLS por TCP. No vería una conexión por QUIC o a una dirección IP
escrita a mano si nadie consultó antes el nombre; en el repositorio no hay ninguna.

## 4. Resultado

Ejecuciones 50642449108 y 50643294511 (20-dic-2026; la segunda, con el corte del pooler real): **10 de 10 sin backend y 13
de 13 con backend**, y 0 intentos de hablar con los servidores reales. Las cifras de la tabla son de la segunda.

| Caso | Sin backend | Con backend |
|---|---|---|
| Ingreso de los 5 roles (admin con código) | OK | OK |
| 3. Cargar un Excel | OK | OK |
| 1. Directorio, celular cifrado y visto según el rol | OK | OK |
| 2. Cerrar un requerimiento con PDF | OK | OK |
| Preparar el plan | OK | OK |
| 4. Prórroga | OK | OK |
| 5. Dos firmas | OK | OK |
| 7. PM_01 con LibreOffice | OK | OK |
| 6. Desactivar y activar una cuenta | OK | OK |
| 8. Las pantallas leen por el backend | no aplica | OK, 8 pantallas y 10 módulos |
| 9. Por dónde pasaron los datos | no aplica | OK, 120 lecturas y 13 escrituras por el backend; 0 directas y 0 vueltas |
| 10. Apagar el backend con la app abierta | no aplica | OK, siguió por Supabase 104 ms después del clic |
| Limpieza | OK | OK |

Antes, la ejecución 50641806445 falló por dos defectos **de las pruebas**, no de la app:

- La prueba inicial del cortafuegos dejaba dos saludos TLS sin cerrar y el sistema los reintentaba; esos 16 paquetes
  propios se contaban al final. Ahora se cierran con RST y se espera 8 segundos antes de dar la cuenta por iniciada.
- El humo con servidor simulado (`humo-backend.mjs`) seguía sin responder «/cuentas» un instante después de recargar. Si la
  página nueva alcanzaba a pedirla, quedaba colgada y la 3.0 volvía a Supabase, como debe. Podía pasar también en
  `e2e-app-real.yml`.

## 5. Qué NO demuestra (diferencias con la base real)

| Aspecto | Aquí | En los proyectos reales |
|---|---|---|
| PostgreSQL | 17.12, imagen de la CLI | 17.11 (leído el 10-dic-2026) |
| Versiones de Auth, Storage, API y funciones | Las de la CLI 3.7.0 | Las pone Supabase y no se pueden fijar |
| Pooler | Supavisor local, sin TLS, puerto 54329, usuario `ce_app.pooler-dev` | `*.pooler.supabase.com:6543`, con TLS y otro límite de conexiones |
| Puerta de entrada | Kong local, sin `https` | Red de Supabase, con límites de uso y filtros propios |
| Permisos de la plataforma | `postgres` tampoco es superusuario, pero el dueño y los permisos de objetos internos pueden variar | Los del proyecto |
| Registro y contraseñas | Los fija `config.jsonc` (registro cerrado, 10 caracteres con letras y números) | Los del panel: aquí no se comprueba que estén así |
| Correos | Quedan en un buzón local y el robot no los usa | Correo de Supabase, con límite por hora |
| Rol del backend (`ce_app`, script 37) | Instalado | Está en `control-entes-prueba` y en producción (desde el 27-dic-2026) |
| Funciones | Solo `gestion-cuentas` | También `respaldo` y `resumen-semanal` |
| Tareas programadas y copia diaria | No se instalan | `pg_cron` activo en producción |
| Claves de la CLI | Públicas e iguales en todos los equipos | Propias de cada proyecto |
| Datos | Base recién instalada, histórico vacío | Años de histórico y datos anteriores a varios scripts |
| Red y tiempos | Todo en el mismo equipo: **los tiempos no sirven para medir rendimiento** | Distancia, cuotas y carga compartida |

Por eso **sigue haciendo falta una corrida contra `control-entes-prueba`** (`e2e-app-real.yml`, sin y con backend), después
del 25-dic-2026 y comprobando antes que la cuota se reinició:

- antes de encender cada grupo de la 3.0 por el backend;
- después de cambiar la función `gestion-cuentas` o la configuración de Auth en el panel;
- después de ejecutar en la base de prueba scripts que toquen permisos, depósitos o Auth.

Para los demás cambios de la app, del backend o de los scripts basta esta corrida local.

## 6. Pruebas de las guardas

`tests/e2e-supabase-local.test.mjs` (en `npm test`, sin red), `frontend/pruebas/guarda-construccion.test.ts`,
`frontend/src/config/entorno.test.ts` y `backend/tests/unit/test_config.py`.
