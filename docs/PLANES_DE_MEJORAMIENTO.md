# Planes de mejoramiento

Módulo para formular, hacer seguimiento y reportar los planes de mejoramiento suscritos con:

- **Contraloría General de Santiago de Cali (CGSC)**: formato **PM_01 CGSC**, columnas (1) a (18) (Res. Reglamentaria
  1000.30.00.24.043 de 2024; plantilla oficial en su versión del 24-feb-2025). Es el único formato que se imprime y se
  firma: lo firman el representante legal (el Alcalde) y el ordenador del gasto del organismo, secretaría o dependencia.
- **Contraloría General de la República (CGR)**: la REG-ORG-0073 de 2026 no adopta un formato para imprimir y firmar;
  el plan se registra en **SIRECI** (formulario 400 F14.1; SIMEJORA desde el segundo semestre de 2026). La app genera
  una **hoja de trabajo para SIRECI (F14/F14.1)**, sin firmas, para preparar lo que se digita allí. No es un formato
  oficial vigente.

Código: `src/js/19-planes-de-mejoramiento.js`, `src/css/14-planes-de-mejoramiento.css`.
Base de datos: `supabase/13_planes_mejoramiento.sql`. Pruebas: `tests/planes.test.cjs`.

## Modelo

```
plan (formato, contraloría, ejercicio, fecha de suscripción, …)
 └─ hallazgo (número, dependencia responsable, condición, causa, efecto, connotaciones, cuantía, macroproceso)
     └─ acción (acción, propósito, actividades, meta, unidad, cantidad, inicio, fin,
                dependencia responsable, responsable, fuente y lugar de verificación)
         └─ avance (fecha de corte, avance ACUMULADO, descripción, ORFEO, PDF,
                    estado: por validar → validado | devuelto)
```

| Columna PM_01 | Campo | Columna F14 / F14.1 | Campo |
|---|---|---|---|
| (1) Entidad auditada | `entidad` | ENTIDAD / NIT | `entidad`, `nit` |
| (2) Nombre del ejercicio de fiscalización | `ejercicio` | REPRESENTANTE LEGAL | `representante_legal` |
| (3) Tipo de ejercicio | `tipo_ejercicio` | PERIODO FISCAL | `periodo_auditado` |
| (4) Fecha de suscripción | `fecha_suscripcion` | MODALIDAD DE AUDITORÍA | `modalidad` |
| (5) Vigencia PVCFT | `vigencia_pvcft` | FECHA DE SUSCRIPCIÓN | `fecha_suscripcion` |
| (6) N.º hallazgo | `numero` | Código hallazgo | `numero` |
| (7) Descripción de la condición y causa | `descripcion` (+ `causa`) | Descripción / Causa / Efecto | `descripcion`, `causa`, `efecto` |
| (8) Connotación | `connotaciones` | Acción de mejoramiento | `accion` |
| (9) Macroproceso, criterio u otro | `macroproceso` | Propósito de la acción | `proposito` |
| (10) Acción correctiva | `accion` | Descripción de las actividades | `actividad` |
| (11) Meta | `meta` (cantidad 100 %) | Unidad de medida / Cantidad | `unidad_medida`, `cantidad` |
| (12) Fuente de verificación | `fuente_verificacion` | Fecha iniciación | `fecha_inicio` |
| (13) Lugar de verificación | `lugar_verificacion` | Fecha terminación | `fecha_fin` |
| (14) Fecha terminación | `fecha_fin` | Área responsable | `dependencia_id` |
| (15) Responsable (nombre y cargo) | `responsable` + `dependencia_id` | Avance físico (F14.1) | avance validado |
| (16) Descripción del avance | avance validado | Observaciones (F14.1) | descripción del avance |
| (17) Fecha de corte del avance | avance validado | Fecha de evaluación (F14.1) | fecha de corte |
| (18) % de avance | avance validado | | |

El PM_01 no trae fecha de inicio: se usa la fecha de suscripción del plan (editable por acción).

## Indicadores (metodología del Formulario 14.1 de la CGR)

Son las mismas fórmulas de la plantilla oficial (verificadas recalculando en Excel/LibreOffice):

- Plazo en semanas = (fecha fin − fecha inicio) / 7
- % avance = mín(1, avance físico / cantidad de la meta)
- PLAI = plazo × % avance; PLAVI = PLAI si la acción venció a la fecha de evaluación; PAAVI = plazo si venció
- **Cumplimiento (CPM)** = Σ PLAVI / Σ PAAVI · **Avance (AP)** = Σ PLAI / Σ plazo

Solo cuentan los avances **validados** con fecha de corte hasta la fecha de evaluación. Si a esa fecha no hay
metas vencidas, el cumplimiento se muestra como "—" (no se inventa un 0 %). Para el PM_01 se aplican las mismas
fórmulas como referencia interna.

Estado de cada acción hoy: **cumplida** (100 %), **vencida** (pasó la fecha fin sin 100 %), **vence en 30 días**,
**en término**. Además: *por validar* (hay un reporte pendiente) y *devuelta* (Control Interno la devolvió).

## Flujo

1. **Formular o importar** (Super administrador o Control Interno): botón *Importar Excel* (PM_01 o F14/F14.1) o
   *Nuevo plan* → hallazgos → acciones. La importación muestra una vista previa: formato detectado, datos del
   plan, dependencia reconocida para cada acción (editable), errores que bloquean y avisos. Es atómica: o entra
   todo o nada. No permite importar dos veces el mismo plan. Un plan creado a mano nace «en formulación» y solo pasa a
   «en ejecución» (Registrar la suscripción, script 43) cuando todos sus hallazgos tienen acciones, no hay observaciones
   de Control Interno pendientes y Control Interno validó la formulación de cada hallazgo (scripts 39 y 40, decisión de
   Erika del 5-dic-2026). «Importar Excel» es la única forma de registrar un plan que ya está suscrito.
   **Firmas del plan (script 51, decisión de Erika del 8-dic-2026).** Cuando Control Interno valida todos los hallazgos,
   el plan queda **«En firmas (dependencia)»** (estado que se muestra; en la base sigue «en formulación») y vuelve a la
   dependencia: la dependencia lo imprime (*Exportar formato*), recoge las firmas y, en un PM_01 de la CGSC, carga el
   **plan firmado** en PDF con el nombre del **ordenador del gasto** que firmó (desde *Mis acciones de mejora* →
   *Planes para firmar*). El PM_01 lleva dos firmas: la del **representante legal** (el Alcalde, o su delegado) y la del
   **ordenador del gasto** de la dependencia (el secretario). Después **Control Interno** (o el Super administrador como
   respaldo) revisa y **registra la suscripción**: ve las dos firmas y el PDF; la base no la deja registrar sin el
   nombre del ordenador del gasto ni sin el PDF firmado que cargó la dependencia. Control Interno no aprueba ni
   refrenda el plan (Ley 87 de 1993, art. 12, parágrafo): solo registra. El Despacho del Alcalde solo consulta. En los
   planes de la CGR (F14, SIRECI) y «OTRO» basta el representante legal; el PDF es opcional. Detalle y pasos de
   instalación: `docs/backend/SCRIPT_51.md` (repositorio privado control-entes-documentos).
   **Dependencia responsable del hallazgo.** Al agregar un hallazgo, Control Interno (o el Super administrador) elige la
   dependencia que escribe el análisis de causa y las acciones. Se cambia con el lápiz *Editar hallazgo* mientras está en
   formulación o devuelto; enviado o validado se ve, pero no se cambia. Si ya había análisis o acciones de otra
   dependencia, la ventana explica qué pasa con ellos y pide confirmar. Los que faltan se ven como «Sin dependencia
   asignada» y con el filtro del mismo nombre. Si el hallazgo ya está validado y no la tiene, se completa con *Asignar
   dependencia*: una sola vez y solo con una dependencia que tenga acciones en él.
   Detalle: `docs/backend/DEPENDENCIA_DEL_HALLAZGO.md` (repositorio privado control-entes-documentos).
2. **Reportar avance** (solo la dependencia: secretario o enlace, desde *Mis acciones de mejora*; ni Control Interno ni el
   Super administrador reportan, Control Interno revisa; decisión de Erika, 5-dic-2026): fecha de corte, avance acumulado, descripción y soporte (PDF o radicado ORFEO de 10 a 20
   dígitos; al menos uno, y la base también lo exige). Solo en planes suscritos y en hallazgos validados por Control
   Interno. Una acción solo puede tener un reporte por validar. Ya no existe «validar de inmediato».
3. **Validar o devolver** (Control Interno o Super administrador como respaldo): al validar, el avance pasa a la acción
   y a los indicadores; al devolver, la observación es obligatoria y la dependencia la ve. Nadie valida ni devuelve lo
   que él mismo reportó o envió (separación de funciones). El Super administrador no formula el análisis de causa ni las
   acciones en ningún estado (los formula la dependencia; si hay un error, Control Interno devuelve el hallazgo y la
   dependencia corrige y reenvía; decisión de Erika, 5-dic-2026). Las prórrogas las concede la Contraloría y en la app las
   registra Control Interno (el Super administrador, como respaldo).
4. **Exportar** a una fecha de corte. CGSC: el PM_01 sale sobre la plantilla oficial (mismo diseño, listas oficiales
   de entidad y tipo de actuación, y el bloque oficial de firmas con el nombre de cada firmante); el informe semestral
   (art. 11) es el mismo PM_01 con las columnas 16, 17 y 18. Sin la plantilla (por ejemplo, sin conexión) no se
   descarga nada. CGR: hoja de trabajo para SIRECI (F14/F14.1, con fórmulas, totales y evaluación), sin firmas; el plan
   se registra en SIRECI. Revisar el archivo antes de firmarlo (PM_01) o de digitarlo (SIRECI).
5. **Notificar** a la dependencia (WhatsApp o correo) las acciones vencidas y por vencer; queda en la bitácora.

La pestaña **Calidad de datos** lista lo que impide medir o exportar bien: acciones sin dependencia, sin meta o sin
fuente de verificación, plazo de cero días, fechas anteriores a la suscripción, hallazgos sin acciones, NIT faltante y,
en el PM_01, descripciones (columna 7, con la causa) de más de 40 palabras.

## Seguridad (garantizada por la base de datos)

- Crean y editan planes y hallazgos: `admin` y `control_interno` (la dependencia los trae con *Importar Excel*, no los
  crea a mano). Ven todo: también `alcalde`.
- Las acciones las formula la dependencia (el Super administrador corrige); Control Interno no las crea ni las borra.
- El estado de la formulación de un hallazgo y la fecha del SIA solo cambian con las funciones del módulo (enviar,
  validar, devolver, anotar SIA), para todos los roles.
- Un requerimiento no se crea ya cerrado ni se cierra con una edición directa: solo con «Cerrar con respuesta», que
  exige el PDF.
- `secretario` y `enlace` ven solo las acciones de su dependencia (y sus hallazgos y planes) y reportan solo esas.
- El avance de una acción no se puede editar directamente: solo cambia al validar un reporte o al importar.
- No se borran acciones, hallazgos ni planes con avances reportados por las dependencias.
- Todo queda en la cadena de auditoría SHA-256.

## Instalación

Ejecutar una vez `supabase/13_planes_mejoramiento.sql` en el SQL Editor (es idempotente). Al final muestra el
conteo de las cuatro tablas (en cero la primera vez). Si no se ha ejecutado, la pantalla lo indica.

La lectura y escritura de Excel usa SheetJS 0.20.3, servida desde `vendor/web/` (se publica como `vendor/` junto a
`index.html`, sin internet). Se carga solo al importar o exportar y el service worker la guarda para uso sin conexión.


## Reglas de la Contraloría General de Santiago de Cali (versión 2.6)

Fuente: Resolución Reglamentaria 1000.30.00.24.043 del 17 de junio de 2024 y Resolución Reglamentaria
1000.30.00.24.003 del 16 de enero de 2024. Código: `src/js/19-planes-norma-y-memoria.js` y
`supabase/20_norma_cgsc_y_memoria.sql`.

| Regla | 24.043 (planes desde el 1-ene-2025) | 24.003 (planes presentados del 24-ene al 31-dic-2024) | Artículo |
|---|---|---|---|
| Calificación de cada acción | 0 o 2 | 0, 1 o 2 (el 1 solo con metas parciales fijadas) | 12 |
| Ponderación y concepto | 20 % cumplimiento, 80 % efectividad; «Cumple» desde 80 puntos | Igual | 12 y par. 4 |
| Plazo máximo de una acción | 6 meses | 1 año | 5 |
| Presentación del plan | 15 días hábiles desde la radicación del informe final | Igual | 7 |
| Informes semestrales | 15 días hábiles después del 30-jun y del 31-dic; columnas 16, 17 y 18 | Igual | 11 |
| Prórroga de presentación (plan o informe semestral) | Una vez; pedida con 5 días hábiles de antelación; máximo 5 días hábiles | Igual | 15 |
| Prórroga de una acción | Una vez; más de la mitad de la meta cumplida; máximo 30 % del plazo inicial; pedida 15 días hábiles antes | Igual | 16 |
| Acciones con menos de 100 puntos | Nuevo plan con el 30 % del tiempo inicial | Nuevo plan con Control Interno (mecanismo interno) | 12, par. 5 |
| Otra incidencia | Traslado a DIAN, Ministerio de Salud, Superintendencias, ADRES… | — | 2 |

La resolución aplicable se deduce de la fecha de suscripción (art. 19 y 20 de la 24.043) y se puede fijar a mano
en el plan. La base de datos impide calificar con 1 en planes de la 24.043 y verifica en las prórrogas de acción el
avance validado y el 30 %; los días hábiles los verifica la aplicación con el calendario de festivos de Colombia
(incluida la Ley 2578 de 2026).

Nombre del anexo para el SIA Contralorías (manual «Subida de planes de mejoramiento»):
`FORMATO_202001_PM_CGSC_<AAAAMM>_<sigla>_<número>_<año>.xlsx`.
