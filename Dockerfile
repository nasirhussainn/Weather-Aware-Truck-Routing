FROM node:24-alpine AS web
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend .
RUN npm run build

FROM python:3.12-slim
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend .
COPY --from=web /app/dist /app/frontend/dist
RUN python -m whitenoise.compress /app/frontend/dist
CMD gunicorn config.wsgi --bind 0.0.0.0:${PORT:-8000} --threads 8 --timeout 90
