# What apps are made, built and run in: Node, the starter app and its packages.
FROM --platform=$BUILDPLATFORM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS packages
ARG TARGETARCH
WORKDIR /packages
COPY starter/package.json starter/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund \
    --os=linux --libc=glibc --cpu="$(echo "$TARGETARCH" | sed s/amd64/x64/)" \
  && rm -rf node_modules/sharp node_modules/@img

FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
ENV NEXT_TELEMETRY_DISABLED=1
# Above every folder an app is put in, so each finds them and none has to copy them.
WORKDIR /
COPY --from=packages /packages/node_modules /node_modules
COPY starter /opt/starter
COPY image/*.mjs /opt/chatkiln/
COPY LICENSE NOTICE image/THIRD_PARTY_LICENSES /opt/chatkiln/
USER node
