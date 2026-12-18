# En curso: histórico por partes (rama `perf/historico-por-vigencia`)

Estado al 18-dic-2026 (pausa por cierre del portátil). NADA de esto está validado.

## Hecho
- `GET /api/v1/historico/radicados` acepta `vigencia`, `desde` y `limite` (opcionales; máximo 100 000). Sin ellos la
  respuesta es la de siempre. Con ellos: parte EXACTA de la lista completa (misma `i` global, mismos bytes); la página
  sigue en la última `i` + 1 cuando trae `limite` filas; `corte` = el de las filas de la parte.
- Camino rápido (`_SQL_HISTORICO_JSON_PARTE` en `repositorio_bd.py`) y lento (`recortar` en `dominio/modelos.py`).
- OpenAPI regenerado (solo agrega los 3 parámetros y la descripción).
- Pruebas unitarias `tests/unit/test_historico_partes.py` (pasaron: 87 con contrato de OpenAPI).
- Pruebas de integración nuevas al final de `tests/integracion/test_historico_api.py` (`test_partes_*`): ESCRITAS,
  su corrida local quedó sin terminar (sin resultado).
- Herramienta de carga: `--historico por-vigencia` (escenario.py, ejecutar.py) y entrada `historico` en
  `.github/workflows/backend-carga.yml`; pruebas en `tests/unit/test_carga_b44.py` SIN correr todavía.

## Falta
1. ruff, mypy y pytest de unit/contrato/carga; correr `test_historico_api.py -k "partes or x100 or validador_226"`
   con PostgreSQL portátil (CE_PG_ADMIN_URL=postgresql://postgres@127.0.0.1:54329/postgres, CE_EXIGIR_BD=1).
2. Medir en Actions: B-44 local ×100, 240 usuarios, workers 2, pool 20, `historico=por-vigencia`; comparar con 50283925242.
3. Sección §5 de RENDIMIENTO_X100.md, PRUEBA_CARGA_B44.md, fila en REGISTRO_AGENTES.md, PR y validador aparte.
4. Bases ce_* viejas en el PostgreSQL portátil (anteriores a esta tarea; lista en la carpeta temporal): no son de esta
   rama; las que cree la prueba las borra la propia prueba.
