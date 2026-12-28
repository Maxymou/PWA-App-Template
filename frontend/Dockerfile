# Contexte de build : racine du dépôt (voir docker-compose.yml).
FROM node:26.15.1-alpine3.25 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace frontend --ignore-scripts --no-audit --no-fund
COPY app.config.json ./
COPY frontend ./frontend
ARG APP_REVISION=dev
ENV APP_REVISION=$APP_REVISION
RUN npm run build --workspace frontend

FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
COPY frontend/nginx/nginx.conf /etc/nginx/nginx.conf
COPY frontend/nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY --chmod=0755 frontend/nginx/trusted-proxy.sh /docker-entrypoint.d/30-trusted-proxy.sh
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 8080
# Traverse Nginx et le backend : « sain » veut dire que l'application répond vraiment.
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --start-interval=1s --retries=3 \
  CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:8080/health"]
