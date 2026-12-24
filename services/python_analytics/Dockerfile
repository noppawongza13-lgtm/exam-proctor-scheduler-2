# ETMS Python Analytics & Fairness Microservice Container
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV TZ=Asia/Bangkok
ENV PYTHON_ANALYTICS_HOST=0.0.0.0
ENV PYTHON_ANALYTICS_PORT=8001

COPY app.py ./app.py

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/health', timeout=3)" || exit 1

CMD ["python", "app.py"]
