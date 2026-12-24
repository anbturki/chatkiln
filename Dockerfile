FROM --platform=$BUILDPLATFORM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS manifests
WORKDIR /app
COPY package.json bun.lock ./
COPY client/package.json client/
COPY server/package.json server/
COPY web/package.json web/

FROM manifests AS dependencies
RUN bun install --frozen-lockfile --production --ignore-scripts --filter chatkiln-server

FROM manifests AS page
RUN bun install --frozen-lockfile --ignore-scripts
COPY client/src client/src
COPY web web
RUN bun run --cwd web build

FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies /app ./
COPY --from=page /app/web/dist web/dist
COPY LICENSE NOTICE THIRD_PARTY_LICENSES ./
COPY starter starter
COPY client/src client/src
COPY server/src server/src
RUN mkdir -p /data /run/models && chown node:node /data /run/models
USER node
EXPOSE 3450
CMD ["node", "server/src/main.ts"]
