FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 FOLIO_DB=/data/folio.sqlite3 PORT=8000
RUN pip install --no-cache-dir "waitress>=3.0.2,<4" && \
    useradd --system --uid 10001 folio && mkdir -p /data && chown folio /data
COPY --chown=folio server.py Folio.html ./
USER folio
EXPOSE 8000
VOLUME /data
HEALTHCHECK --interval=30s --timeout=4s CMD python -c "import os,urllib.request as u; u.urlopen('http://127.0.0.1:'+os.getenv('PORT','8000')+'/health',timeout=3)"
CMD ["sh", "-c", "exec waitress-serve --listen=0.0.0.0:${PORT} --max-request-body-size=1600000 server:application"]
