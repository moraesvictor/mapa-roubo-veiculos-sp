# syntax=docker/dockerfile:1
FROM node:22-slim AS baixar
ARG DADOS_REPO=moraesvictor/mapa-dados
COPY apps/bff/baixar-dados.mjs /baixar-dados.mjs
RUN --mount=type=secret,id=github_token_dados,required=true node /baixar-dados.mjs

FROM scratch AS dados
COPY --from=baixar /mapa.duckdb /mapa.duckdb

FROM node:22-slim AS dependencias
WORKDIR /app
RUN npm install --global pnpm@11.17.0 --no-audit --no-fund && npm cache clean --force
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bff/package.json apps/bff/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile --prod --filter @mapa/bff... && rm -rf /root/.local/share/pnpm /root/.cache

FROM node:22-slim
ENV NODE_ENV=production PORT=10000 DADOS=/app/dados/mapa.duckdb
WORKDIR /app
COPY --from=dependencias /app ./
COPY packages/core/src packages/core/src
COPY apps/bff/src apps/bff/src
COPY --from=dados /mapa.duckdb dados/mapa.duckdb
USER node
EXPOSE 10000
CMD ["node", "apps/bff/src/server.ts"]
