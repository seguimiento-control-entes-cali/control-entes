# App de prueba por roles (entrega DATIC, 9-dic-2026)

**Estado: HECHO POR EL IMPLEMENTADOR, SIN VALIDAR.** Falta que otro agente repita el armado y las pruebas (regla 4).

## 1. Cómo se arma

```
node docs/datic/demo/app-prueba/armar-app-prueba.mjs <carpeta-de-salida>
node docs/datic/demo/app-prueba/archivos-de-prueba.mjs "<Demo>/Archivos de prueba" <PM_01 exportado por la app>
```

- Origen: `main` **e0007f8** (worktree `pruebas-ramas/app-prueba-roles`, rama `feat/app-prueba-roles-9dic`), sin cambios
  en `frontend/` (`git diff e0007f8 HEAD -- frontend` vacío). Solo ajustes de datos de ejemplo en memoria (los mismos
  `AJUSTES_DEMO` de la demo con voz): celulares de la semilla → 573000000000 (30) y correos de ejemplo → `*.demo@cali.gov.co` (3).
- Variante demo (datos ficticios en memoria, sin red ni Supabase), un solo HTML, sin PWA, sin guion ni voz.
- **SHA-256 6c8e66baf1245ea87665829ecb970157d57afd07101116dbdfb92ea4952e13f1** (9.052.321 bytes). Armado dos veces
  (7:4x y 9:1x del 9-dic): misma huella en las dos.
- Las 3 plantillas de `frontend/plantillas/` van incrustadas byte a byte (comprobado buscando su base64 en el HTML).
- Copiado a `Escritorio/Control de Entes - Entrega DATIC/Demo/App de prueba - todos los roles.html` (misma huella). La
  anterior (0916b8d7…, construida el 25-nov) y su guía quedaron en `scratchpad/demo_anterior/` con «(8-dic)» en el nombre.

## 2. Roles probados (Edge, archivo abierto desde la carpeta Demo con file://, un solo navegador)

| Rol | Usuario | Entra | Qué ve |
|---|---|---|---|
| Enlace | enlace.demo@cali.gov.co | sí | Expediente de Salud Pública; menú de 9 opciones |
| Secretario(a) | secretaria.demo@cali.gov.co | sí | Expediente de Salud Pública; menú de 8 opciones |
| Control Interno | control.interno.demo@cali.gov.co | sí | Menú de supervisión, 17 opciones (sin Cuentas ni Configuración) |
| Alcalde y Despacho | despacho.demo@cali.gov.co | sí | Mismo menú de 17 opciones |
| Super administrador | admin.demo@cali.gov.co + 123456 | sí | Pide el código; 20 opciones (con Cuentas y roles y Configuración) |

Salir: botón de la flecha abajo a la izquierda (`aria-label="Salir"`, título «Cerrar sesión», `frontend/src/features/navegacion/Marco.tsx:188-196`);
en los 5 casos volvió a la pantalla de ingreso.

## 3. Flujo del plan (sin recargar; plan ficticio de `frontend/src/datos/demo/planes-semilla.ts:242-330`)

1. Enlace: análisis de causa → «Análisis de causa guardado»; acción con sugerencia → «Acción agregada»; «Enviar a Control Interno» → «Enviado…». OK.
2. Control Interno: «Registrar traslado» (disciplinaria) → «Traslado guardado»; «Validar» hallazgos 1 y 2 → plan «En firmas (dependencia)». OK.
3. Control Interno intenta «Registrar la suscripción» antes del PDF: botón deshabilitado con «Indique el nombre del ordenador del gasto…» y «Falta el plan firmado…». OK.
4. Enlace: «Exportar formato» → `FORMATO_202001_PM_CGSC_202612_AEF.xlsx`; leído con SheetJS: D5 «DISTRITO DE SANTIAGO DE CALI», B17 rótulo del
   representante legal y B20 «…ordenador del gasto del organismo, secretaría, unidad, departamento, entidad o Anexidad». La dependencia no ve «Registrar la suscripción». OK.
5. Enlace: «Cargar el plan firmado» (ordenador + PDF) → «Plan firmado cargado: Control Interno ya puede registrar la suscripción»; «Anotar que ya se subió al SIA» → OK.
6. Control Interno: «Registrar la suscripción» (ve ordenador y PDF cargado) → «Suscripción registrada: el plan queda en ejecución». OK.
7. Enlace: «Reportar avance» 40 % con PDF → «Avance enviado…». Control Interno: «Por validar» → «Validar» → «Avance validado…». OK.

Archivos de prueba usados en la app: «Plan de ejemplo CGSC.xlsx» importado (2 hallazgos, 2 acciones); «Soporte de ejemplo.pdf» al cerrar un
requerimiento con ORFEO (huella mostrada 4eef19dda9…, igual a la del archivo); «Plantilla de oficio de ejemplo.docx» en Dependencias
(«Plantilla … guardada»); «Excel de control de ejemplo - Vigencia 2026.xlsx» en la vista previa (6 registros, sin filas con problemas; se canceló).
«Plan firmado de ejemplo.pdf»: empieza por `%PDF-` (lo que exige `frontend/src/dominio/plan-firmado.ts`, errorPdfFirmado); **por verificar** subirlo en la app
(en el flujo se usó un PDF equivalente generado en la página).

Consola: 0 errores, 0 avisos, 0 excepciones (registro de CDP; solo las 2 descargas del PM_01).

## 4. Hallazgos (no se parchearon)

- **«Quien cargó el plan firmado no registra la suscripción» no está en el modo demo ni en la pantalla**: solo en la base
  (`supabase/51_suscripcion_dos_firmas.sql:198-202`). La demo revisa H1, firmante y `bloqueosDosFirmas` (`frontend/src/datos/demo/index.ts:292-305`,
  `frontend/src/dominio/plan-firmado.ts:97-104`), no quién cargó. Afecta solo al Super administrador (`frontend/src/dominio/planes.ts:746`). No probado en la pantalla.
- Tras «Salir», la siguiente cuenta abre en la última pantalla de la anterior: la redirección al inicio del rol solo se aplica a rutas
  desconocidas (`Marco.tsx:298`, `frontend/src/dominio/menu.ts:95-96`). Se explica en la guía.
- El PM_01 exportado de un plan en formulación lleva «Fecha de suscripción (4): 14 de diciembre de 2026» (B8): el PR #163 la ocultó en pantalla, no en la exportación.
- Semilla: «Enviado por secretario.demo@cali.gov.co» (`planes-semilla.ts:309`) y la cuenta es `secretaria.demo@`; un avance de la semilla dice
  «Reportado por enlace@cali.gov.co» (no es `*.demo@`); dependencia «Unidad Administrativa Especial Estudios Takeshima»
  (`frontend/src/datos/demo/catalogos-semilla.ts:210`): por verificar que sea ficticia y adecuada.
- Connotaciones: catálogo con administrativa, disciplinaria, fiscal, penal, sancionatoria y otra (`frontend/src/dominio/planes.ts:26-33`); la semilla no usa penal ni otra.

## 5. Carpeta Demo (escritorio)

`App de prueba - todos los roles.html` (6c8e66ba…), `Usuarios y claves de prueba.txt` (9fae1585…) y `.html` (eb93470f…),
`Guia de practica por roles.txt` (3036f4a9…; ruta «Demo», «Registrar la suscripción», dos firmas, flecha de salir) y `Archivos de prueba/`:
Soporte de ejemplo.pdf (4eef19dd…), Plan firmado de ejemplo.pdf (1315edfc…), Plan de ejemplo CGSC.xlsx (a3d0fd6d…, PM_01 exportado por la propia app
de su plan ficticio), Plantilla de oficio de ejemplo.docx (5fd118ff…, copia de `frontend/plantillas/oficio_respuesta_ejemplo.docx`) y
Excel de control de ejemplo - Vigencia 2026.xlsx (74781b14…). Copias de los tres textos en esta carpeta del repositorio.

## 6. Por verificar

- Validación por otro agente (armado, huella, roles y flujo).
- Subir «Plan firmado de ejemplo.pdf» en la app; «Cuentas y roles», «Auditoría», «Devolver» y «Proyectar respuesta» no se probaron.
- Abrir el PM_01 en Excel real; probar en el equipo de Erika con doble clic (aquí se usó Edge con un perfil aparte).
