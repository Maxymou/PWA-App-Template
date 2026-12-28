# Contexte de build : racine du dépôt (voir docker-compose.yml).
FROM node:26.15.1-alpine3.25 AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# Les scripts d'installation des paquets ne sont pas exécutés : aucun n'est nécessaire ici.
RUN npm ci --workspace backend --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:26.15.1-alpine3.25
# npm et yarn ne servent pas à l'exécution : moins de code, moins de vulnérabilités.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
  && install -d -o node -g node -m 0700 /data /app/runtime
WORKDIR /app/backend
COPY --from=dependencies /app/node_modules /app/node_modules
COPY package.json app.config.json /app/
COPY backend/package.json ./
COPY backend/src ./src
# Placé en dernier : changer de révision n'invalide pas les couches précédentes.
ARG APP_REVISION=dev
ENV NODE_ENV=production APP_REVISION=$APP_REVISION NODE_OPTIONS=--disable-warning=ExperimentalWarning
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --start-interval=1s --retries=3 \
  CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:3000/health"]
CMD ["node", "src/server.ts"]
