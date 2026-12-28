# Histórico: estados a hoy y lo registrado en la app (fallas 11 y 12)

Decisión de Erika del 27-dic-2026. Afecta la 3.0 (los tres adaptadores: Supabase, demo y backend) y el backend.
No necesita script de base de datos.

## Qué cambia para los usuarios

1. **Estados a hoy (falla 11).** Un radicado abierto («Sin respuesta (vencida)» o «Pendiente en término») se calcula a
   la fecha de HOY en Colombia, con días hábiles y festivos:
   - vencida si la fecha máxima es anterior a hoy, con los días hábiles de retraso hasta hoy;
   - pendiente en término si no.
   - Los cerrados no cambian.
   - La fecha del último Excel se sigue mostrando aparte: «estados al DD/MM/AAAA · último Excel: corte DD/MM/AAAA».
   - Lo ven el Centro de mando, Cumplimiento, el Informe, el Histórico, el expediente y las ventanas de WhatsApp.
2. **Lo registrado a mano entra en el histórico y en los informes (falla 12).** Los requerimientos de la tabla
   `requerimientos` con `hist_key` nulo se unen por RADICADO.

## Regla de unión (la misma en la 3.0 y en el backend)

`completarHistorico` (`frontend/src/dominio/historico.ts`) y `completar_historico`
(`backend/src/control_entes/modules/historico/dominio/modelos.py`):

1. El radicado se compara sin espacios y en mayúsculas.
2. **Manda el Excel.** Si el mismo radicado llega en el Excel (ORFEO de entrada o radicación del ente), no se agrega
   otra fila: no hay doble conteo.
3. Si el Excel lo tiene abierto y en la app ya se cerró (con fecha de cierre), se aplica ese cierre a la fila del Excel
   (igual que un cierre del histórico). Si el Excel ya trae la respuesta, el Excel manda.
4. Lo registrado en la app que no está en el Excel se agrega al final, en el orden de registro:
   - `regApp: true`, `rad: null`, `orfE` = el radicado, `term: null`, `tiem: null`;
   - ente «—» si no tiene;
   - organismo y nivel escritos como en el Excel cuando coinciden (sin tildes ni mayúsculas); si no, el nombre de la
     dependencia y nivel vacío;
   - abierto → estado a hoy; cerrado → con su cierre (a tiempo o tardío según la fecha de cierre).
   - Un requerimiento «cerrado» sin fecha de cierre cuenta como abierto.
5. El **corte** sigue siendo el del Excel (las filas de la app no lo mueven).

## Cambio del contrato de `GET /api/v1/historico/radicados`

- Respuesta: `{"filas": [...], "corte": "...", "hoy": "AAAA-MM-DD"}`. `hoy` es nuevo (`public.hoy_colombia()`).
- Cada fila trae `regApp` (el backend lo manda siempre; la 3.0 directa solo en las filas de la app). La regla T-11 del
  comparador B-51 (`frontend/pruebas/paridad/tolerancias.ts`) lo tolera igual que `cerradaApp`.
- Las PARTES (`vigencia`, `desde`, `limite`) traen solo las filas del Excel, con cierres y estados a hoy. Lo registrado
  en la app va solo en la lista completa.
- ETag: `VERSION_DE_LOS_CIERRES` pasa a 2. La etiqueta incluye la fecha de hoy, lo registrado en la app, los radicados
  del Excel que coinciden y la forma de escribir cada organismo. Al cambiar el día, las etiquetas viejas dejan de valer.
- La consulta armada en la base marca ahora TODAS las filas abiertas (no solo las que tienen cierre) para calcular su
  estado a hoy en Python. Es más trabajo por petición con muchas filas abiertas: medir en ×100 queda **por verificar**
  (sin lanzar cargas contra Supabase hasta resolver la cuota).

## Rendimiento de los días hábiles

Calcular a hoy recorría día por día cada radicado abierto: 165 abiertos de la demo tardaban unos 300 ms. Ahora
`contarHabiles` (`frontend/src/dominio/dias-habiles.ts`) y `contar_habiles`
(`backend/src/control_entes/modules/historico/dominio/dias_habiles.py`) cuentan por semanas completas y restan los
festivos entre semana. Las pruebas comparan contra el conteo día por día en más de 15.000 rangos (2019-2031):
`frontend/pruebas/dias-habiles-rapido.test.ts` y `backend/tests/unit/test_historico.py`.

## Pruebas

- 3.0: `pruebas/historico-al-dia.test.ts`, `pruebas/datos-supabase-historico.test.ts`,
  `pruebas/historico-condicional.test.ts`, `src/app/Historico.test.tsx`.
- Backend: `tests/unit/test_historico.py` (paridad con `completarHistorico` generada por
  `generar_paridad_historico.mjs`, casos `hoy`, `manuales` y `completo`), `test_historico_partes.py`,
  `test_historico_condicional.py`.

## Pendiente

- `sembrar_desde_historico` (12) crea requerimientos con `hist_key`. Uno registrado a mano antes con el mismo radicado
  no se repite en el histórico (lo cubre la regla 2), pero puede quedar duplicado en la tabla `requerimientos`: por
  verificar.
- `\s` de PostgreSQL y de JavaScript podrían diferir en espacios raros (por ejemplo, espacio duro) al comparar radicados:
  por verificar.
- La vista previa del Excel («cambian») compara contra lo cargado sin las filas de la app; puede contar como cambio una
  diferencia que solo viene del cálculo a hoy: por verificar con un Excel real.
