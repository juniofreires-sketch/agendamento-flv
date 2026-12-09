# A TI deve informar uma imagem Node.js 24 slim homologada, preferencialmente por digest.
# Sem valor padrão: o build corporativo não escolhe um registro externo implicitamente.
ARG NODE_IMAGE
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate \
    && pnpm install --frozen-lockfile
COPY build.mjs production-api.js ./
COPY deployment/public-config.mjs ./deployment/public-config.mjs
COPY public/ ./public/
ENV FLV_RUNTIME_CONFIG=1
RUN pnpm run build

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build --chown=1000:1000 /app/dist/ ./dist/
COPY --chown=1000:1000 deployment/ ./deployment/
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "deployment/server.mjs"]
