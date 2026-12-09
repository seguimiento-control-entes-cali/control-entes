# App de prueba por roles (entrega DATIC, 9-dic-2026)

**Estado: EN CURSO, SIN VALIDAR.** Interrumpido a medias porque el portátil se suspende. Nada de esto está validado por
otro agente.

## Cómo se arma

```
node docs/datic/demo/app-prueba/armar-app-prueba.mjs <carpeta-de-salida>
```

- Origen: `main` e0007f8 (worktree `pruebas-ramas/app-prueba-roles`, rama `feat/app-prueba-roles-9dic`), sin parches de código.
  Solo los ajustes de datos de ejemplo en memoria (los mismos `AJUSTES_DEMO` de la demo con voz): celulares de la semilla
  → 573000000000 (30 reemplazos) y correos de ejemplo → `*.demo@cali.gov.co` (3).
- Variante demo (datos ficticios en memoria, sin red ni Supabase), un solo HTML, sin PWA, sin guion ni motor de voz.
- Resultado del armado (9-dic-2026, salida real): 9.052.321 bytes, **SHA-256
  6c8e66baf1245ea87665829ecb970157d57afd07101116dbdfb92ea4952e13f1**, 34 s.
- Las 3 plantillas (`frontend/plantillas/`: PM_01 CGSC, formato de causas MEDE01, oficio .docx) van incrustadas byte a byte
  (comprobado con node buscando su base64 en el HTML).
- Copiado a `Escritorio/Control de Entes - Entrega DATIC/Demo/App de prueba - todos los roles.html` (misma huella). La
  versión anterior (0916b8d7…, construida el 25-nov) y su guía quedaron en `scratchpad/demo_anterior/` con «(8-dic)» en el nombre.

## Hecho (pruebas en Edge, archivo abierto desde la carpeta Demo con file://)

| Rol | Usuario | Entra | Qué ve |
|---|---|---|---|
| Enlace | enlace.demo@cali.gov.co | sí | Expediente de su dependencia (Salud Pública); menú de 9 opciones, sin Planes generales ni Configuración |
| Secretario(a) | secretaria.demo@cali.gov.co | sí | Expediente de Salud Pública; menú de 8 opciones |
| Control Interno | control.interno.demo@cali.gov.co | sí | Menú completo de supervisión (17 opciones), sin Cuentas ni Configuración |
| Alcalde y Despacho | despacho.demo@cali.gov.co | sí | Mismo menú de supervisión (17 opciones) |
| Super administrador | admin.demo@cali.gov.co + código 123456 | sí | Pide el código; menú con Cuentas y roles y Configuración (20 opciones) |

Salir: botón con el ícono de flecha, abajo a la izquierda (título «Cerrar sesión», `frontend/src/features/navegacion/Marco.tsx:188-196`);
vuelve a la pantalla de ingreso. Consola: sin errores hasta este punto.

Flujo del plan (plan ficticio «Actuación especial… en salud», `frontend/src/datos/demo/planes-semilla.ts:242-330`):
1. Enlace: análisis de causa (5 porqués + causa raíz) → «Análisis de causa guardado»; acción con sugerencia → «Acción
   agregada»; «Enviar a Control Interno» → «Enviado a Control Interno para su validación». OK.
2. Control Interno: «Pendientes de su revisión» → Revisar → ve los 2 hallazgos con Validar/Devolver y «Registrar traslado».
   Al guardar un traslado la orden de prueba se quedó sin respuesta (por investigar: posible cuadro del navegador).

## Hallazgos (no se parchearon)

- **Regla «quien cargó el plan firmado no registra la suscripción» NO está en el modo demo ni en la pantalla**: la aplica
  solo la base (`supabase/51_suscripcion_dos_firmas.sql:198-202`). En la demo, `reglasDeLaBase` (`frontend/src/datos/demo/index.ts:292-305`)
  revisa H1, firmante y `bloqueosDosFirmas` (`frontend/src/dominio/plan-firmado.ts:97-104`, solo ordenador y PDF), no quién cargó.
  Solo afecta al Super administrador (único rol que puede cargar y registrar: `frontend/src/dominio/planes.ts:746`).
- Tras «Salir», la siguiente cuenta entra en la última pantalla de la anterior (la dirección `#/dependencia` se conserva);
  para volver al inicio se pulsa «Centro de mando». Por verificar si es deseado.
- Semilla: el hallazgo 2 dice «Enviado por secretario.demo@cali.gov.co» (`planes-semilla.ts:309`), pero la cuenta es
  `secretaria.demo@cali.gov.co` (`frontend/src/datos/demo/index.ts:90`).
- Connotaciones: catálogo con administrativa, disciplinaria, fiscal, penal, sancionatoria y otra (`frontend/src/dominio/planes.ts:26-33`);
  la semilla solo usa administrativa, disciplinaria, sancionatoria y fiscal. Traslados: pantalla `features/planes/Traslados.tsx`
  y memoria de la demo (`datos/demo/index.ts:164`).

## Falta

- Terminar el flujo: CI valida → dependencia carga el PDF firmado → CI registra la suscripción → avance → validación.
- Revisar el bloqueo al guardar el traslado.
- Carpeta Demo: «Usuarios y claves de prueba.txt» (y HTML), carpeta «Archivos de prueba» con archivos ficticios, guía por
  roles actualizada (ruta «Demo», «Registrar la suscripción», dos firmas, ícono de salir).
- Validación de otro agente.
