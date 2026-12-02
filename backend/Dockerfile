# Imagen del backend de Control de Entes (paso B-10 / B-12). Se construye en GitHub Actions (no hay Docker en el equipo).
# Etiquetas verificadas el 2-dic-2026 en Docker Hub: python:3.12.16-slim existe (actualizada 2026-11-28).
# El resumen criptográfico (digest) de la imagen base no se fijó: por verificar (fijarlo cuando DATIC lo pida).
# La versión de uv es la misma de uv.lock/CI (0.13.12); que exista la imagen ghcr.io/astral-sh/uv:0.13.12: por verificar
# en la primera construcción en Actions.

FROM ghcr.io/astral-sh/uv:0.13.12 AS uv

FROM python:3.12.16-slim AS construccion
COPY --from=uv /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PYTHON=/usr/local/bin/python
WORKDIR /app
# 1) solo las dependencias (capa que se reutiliza mientras no cambie uv.lock)
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project --no-editable --no-dev
# 2) el proyecto, instalado (sin modo editable) para copiar solo el entorno virtual a la imagen final
COPY src ./src
RUN uv sync --locked --no-editable --no-dev

FROM python:3.12.16-slim
# Usuario sin privilegios: la aplicación nunca corre como root.
RUN groupadd --system --gid 10001 ce \
    && useradd --system --uid 10001 --gid ce --no-create-home --shell /usr/sbin/nologin ce
COPY --from=construccion --chown=ce:ce /app/.venv /app/.venv
ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
USER ce
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/salud', timeout=3).status == 200 else 1)"]
# Las variables CE_* (ver .env.example) las entrega quien instala el contenedor; sin ellas el arranque se detiene
# con un mensaje claro (código de salida 2). Sin ninguna clave dentro de la imagen.
CMD ["uvicorn", "--factory", "control_entes.main:app_desde_entorno", "--host", "0.0.0.0", "--port", "8000"]
