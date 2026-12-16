# Imagen del backend de Control de Entes (paso B-10 / B-12). Se construye en GitHub Actions (no hay Docker en el equipo).
# Etiquetas verificadas el 2-dic-2026 en Docker Hub: python:3.12.16-slim existe (actualizada 2026-11-28).
# Imágenes base fijadas por su resumen criptográfico (digest), consultado el 2-dic-2026 (B-17):
#   python:3.12.16-slim -> sha256:5b5fe805... (lista multi-arquitectura; coincide en la API pública de Docker Hub
#     /v2/repositories/library/python/tags/3.12.16-slim y en el registro registry-1.docker.io, cabecera docker-content-digest);
#   ghcr.io/astral-sh/uv:0.13.12 -> sha256:9a080616... (docker-content-digest del registro ghcr.io).
# La etiqueta se conserva junto al digest para que se lea la versión; el digest es lo que manda. Para actualizar,
# repetir la consulta, cambiar los dos valores en un PR y dejar que Actions construya la imagen.

FROM ghcr.io/astral-sh/uv:0.13.12@sha256:9a080616fc96583cc7014041433121eec66b0e00d255a25b4d9ba81397716fbb AS uv

FROM python:3.12.16-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS construccion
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

FROM python:3.12.16-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
# Parches de seguridad de Debian sobre la imagen base fijada (flujo vulnerabilidades.yml, Trivy): la imagen oficial de
# Python se reconstruye con retraso frente a los avisos de Debian (glibc, OpenSSL, zstd…). Solo se actualizan los
# paquetes ya instalados (sin instalar nada nuevo) y se borra la lista de paquetes para no engordar la imagen.
# Usuario sin privilegios: la aplicación nunca corre como root.
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 ce \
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
# --no-server-header (AD-37): uvicorn no envía «server: uvicorn» (las demás cabeceras: core/cabeceras_seguridad.py).
CMD ["uvicorn", "--factory", "control_entes.main:app_desde_entorno", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
