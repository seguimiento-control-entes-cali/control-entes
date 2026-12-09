# Preguntas frecuentes de TI · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Las 15 preguntas más probables de un equipo de TI al
recibir la aplicación, con respuesta corta. Las 30 preguntas completas están en `docs/datic/PREGUNTAS_FRECUENTES_TI.md` del
repositorio.

## A. La aplicación

### 1. ¿Qué hace y quién la usa?

Registra los requerimientos de los entes de control, los asigna a una dependencia, controla el plazo con un semáforo y
recibe la respuesta (radicado ORFEO y PDF); además gestiona los planes de mejoramiento de punta a punta. Cinco roles:
Super administrador, Alcalde / Despacho, Control Interno, Secretario(a) y Enlace. Producción: 32 perfiles, 4 activos.

### 2. ¿Con qué tecnologías está construida?

App web instalable (PWA) en React 18 + TypeScript, publicada en GitHub Pages; Supabase (PostgreSQL 17.11 con RLS, Auth,
Storage y 4 Edge Functions); backend propio en Python 3.12 + FastAPI, construido y en preproducción en Render. No se usa
Vercel.

### 3. ¿Se integra con ORFEO u otros sistemas?

No hay integración por API con ORFEO: la app guarda el número del radicado de salida (validado por la base) y el PDF. Los
datos de ORFEO llegan por el Excel de control. WhatsApp y correo se abren con enlaces y la persona envía el mensaje. Con el
SIA Contralorías solo se anota la fecha de cargue.

## B. Seguridad

### 4. ¿Cómo ingresan los usuarios? ¿Hay doble factor?

Correo y contraseña en Supabase Auth, con código TOTP que **exige la base** al Super administrador (y a Alcalde y Control
Interno si lo activaron). Las cuentas se crean **solo por invitación** (registro público cerrado) y toda cuenta nueva nace
inactiva. **No hay integración con el directorio activo**; se decide con DATIC.

### 5. ¿Cómo se controla qué ve y qué cambia cada usuario?

En la **base**: RLS en todas las tablas, políticas solo para usuarios con sesión y funciones que revisan rol y dependencia
antes de cerrar, validar o resolver. La pantalla solo oculta lo que el rol no ve. Se prueba rol por rol en PostgreSQL real
en cada cambio.

### 6. ¿Qué debilidades de seguridad conocidas tiene hoy?

Las dos más serias (PDF visibles para cualquier dependencia y registro público abierto) **ya están corregidas en
producción**. Siguen abiertas: sin CSP, contraseñas filtradas sin revisar (exige plan de pago), celular sin cifrar y Ley 1581
incompleta. Lista priorizada: capítulo de Limitaciones y pendientes.

### 7. ¿Hay auditoría? ¿Se puede alterar?

Sí: cada cambio queda con usuario (lo pone el servidor), hora y valores «de → a», encadenado con SHA-256; la base impide
editarla o borrarla y un botón verifica la cadena. Producción: 513 filas, 0 eslabones rotos. Límite: un administrador de la
base podría reconstruir la cadena; no se auditan `config` ni las descargas de PDF.

### 8. ¿Qué datos personales guarda y cómo cumple la Ley 1581?

Nombre y correo de funcionarios; nombre, celular y correo de titulares de dependencias; texto libre que puede citar
ciudadanos. Protección: acceso por rol, auditoría, enmascarado y celular oculto en la auditoría nueva. **Falta:** aviso de
privacidad, política aplicada, canal de titulares, contratos con encargados y cifrado del celular.

### 9. ¿Dónde están físicamente los datos?

En Supabase, región **East US** (Estados Unidos): es transmisión internacional y su tratamiento lo revisa Jurídica. El backend
en preproducción corre en Render (Virginia) y solo maneja la base de **prueba** con datos ficticios; antes de pasarle datos
reales va el aviso de Ley 1581.

## C. Operación y continuidad

### 10. ¿Hay copias de seguridad? ¿Cuánto se puede perder?

Copia **diaria** (se conservan 14), copia **externa semanal** cifrada con AES-256 (90 días) y ZIP de archivos a mano. RPO:
hasta 1 día. RTO y simulacro: **no acordados**. Restaurar se probó en el mismo proyecto de prueba, con huellas idénticas;
en otro servidor, nunca.

### 11. ¿Soporta 240 usuarios a la vez?

Es la meta (el triple de los unos 80 de hoy, con menos de 2 s). Prueba de carga del 8-dic-2026: con los datos de hoy, 80,
150 y 240 usuarios **cumplen** (4 de 5 corridas); con 10 veces el volumen **cumple**; con 100 veces **aún no**. Falta
repetirla con el backend en Render.

## D. Proveedores, costos y migración

### 12. ¿Cuánto cuesta hoy?

Supabase en **plan gratuito** y GitHub Pages con repositorio público. El servidor provisional del backend en Render cuesta
7 USD al mes (precio de lista; lo paga la responsable). El plan de pago de Supabase: **por verificar**. Costo del plan de
GitHub y del servidor definitivo: **Por definir con DATIC en la reunión del 11-dic-2026**.

### 13. ¿Qué tan atada está a Supabase? ¿Se puede instalar en servidores de la Alcaldía?

La base es PostgreSQL estándar instalada con scripts propios; ata a Supabase el uso de Auth, Storage, Edge Functions,
`pg_cron`/`pg_net`/Vault y la Data API. Opciones: A) Supabase de pago (funciona hoy), B1) Supabase autoalojado (no probado,
exige un cambio de código), B2) PostgreSQL y backend propios (exige conectar el backend).

### 14. ¿Qué es el backend y en qué estado está?

Un API en FastAPI con 72 rutas y 88 operaciones que se interpondrá entre la app y la base, con un rol sin privilegios que
deja decidir a las mismas políticas y a la auditoría. Está construido, probado contra la base de prueba y con carga, y en
**preproducción** en Render (`control-entes-backend-prueba`). **Ninguna pantalla lo usa todavía**; DATIC decide dónde
queda.

## E. Desarrollo

### 15. ¿Quién la desarrolló? ¿Se usó inteligencia artificial?

La desarrolló Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno que presta sus servicios en la Oficina
de la Secretaría Privada,
con **inteligencia artificial** (Claude, de Anthropic). **Al funcionar, la app no usa IA.** Trabajaron **204 agentes al
9-dic-2026**: cada cambio lo hace un implementador, lo valida otro agente distinto, pasa las pruebas obligatorias de GitHub y
un auditor revisa cada bloque; los cambios de base van primero a la base de prueba. Las decisiones las aprueba la
responsable.
