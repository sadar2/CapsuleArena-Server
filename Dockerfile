# syntax=docker/dockerfile:1


# ============================================================
# CAPSULEARENA SERVER - DOCKERFILE
# ============================================================
#
# Construimos la API Node.js + TypeScript en varias etapas.
#
# Objetivo:
#
#   build
#     ↓
#   compilar TypeScript + generar Prisma Client
#
#   prod-deps
#     ↓
#   instalar solamente dependencias necesarias en ejecución
#
#   runtime
#     ↓
#   imagen final de CapsuleArena API
#
# También dejamos una etapa "migrate" que posteriormente
# utilizaremos desde Docker Compose para ejecutar:
#
#   prisma migrate deploy
#
# antes de arrancar la API.
#


# ============================================================
# ETAPA 1 - BUILD
# ============================================================

FROM node:24-bookworm-slim AS build

# Prisma necesita OpenSSL dentro de la imagen para detectar
# correctamente la librería criptográfica disponible.
#
# --no-install-recommends evita instalar paquetes innecesarios.
# Después eliminamos la caché de APT para no aumentar
# innecesariamente el tamaño de la imagen.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app


# ------------------------------------------------------------
# DEPENDENCIAS
# ------------------------------------------------------------
#
# Copiamos primero package.json y package-lock.json.
#
# De esta forma Docker puede reutilizar esta capa mientras
# las dependencias no cambien.
#

COPY package.json package-lock.json ./

RUN npm ci


# ------------------------------------------------------------
# CONFIGURACIÓN DEL PROYECTO
# ------------------------------------------------------------

COPY tsconfig.json ./
COPY prisma.config.ts ./


# ------------------------------------------------------------
# PRISMA
# ------------------------------------------------------------

COPY prisma ./prisma


# ------------------------------------------------------------
# CÓDIGO FUENTE
# ------------------------------------------------------------

COPY src ./src


# ------------------------------------------------------------
# GENERAR PRISMA CLIENT
# ------------------------------------------------------------
#
# prisma.config.ts espera DATABASE_URL.
#
# Durante el BUILD no necesitamos conectarnos realmente
# a PostgreSQL, pero proporcionamos una URL temporal válida
# para que Prisma pueda cargar su configuración.
#
# Esta URL NO será utilizada en ejecución.
#

RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    npx prisma generate


# ------------------------------------------------------------
# COMPILAR TYPESCRIPT
# ------------------------------------------------------------
#
# src/
#   ↓
# TypeScript
#   ↓
# dist/
#

RUN npm run build



# ============================================================
# ETAPA 2 - DEPENDENCIAS DE PRODUCCIÓN
# ============================================================

FROM node:24-bookworm-slim AS prod-deps

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --omit=dev



# ============================================================
# ETAPA 3 - RUNTIME
# ============================================================
#
# Esta será la imagen que ejecutará realmente:
#
# CapsuleArena API
#
# No necesita:
#
# - TypeScript compiler
# - tsx
# - código TypeScript original
#
# Ejecutará directamente:
#
# dist/index.js
#

FROM node:24-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production


# Dependencias necesarias en ejecución.
COPY --from=prod-deps /app/node_modules ./node_modules


# Código JavaScript compilado.
COPY --from=build /app/dist ./dist


# package.json contiene el script:
#
# "start": "node dist/index.js"
#
COPY package.json ./


# CapsuleArena Server escucha dentro del contenedor
# en el puerto 3000.
EXPOSE 3000


# Arranque de la API.
CMD ["npm", "start"]



# ============================================================
# ETAPA 4 - MIGRACIONES
# ============================================================
#
# Esta etapa NO será el servidor permanente.
#
# Será un contenedor temporal cuya única misión será:
#
# PostgreSQL listo
#       ↓
# prisma migrate deploy
#       ↓
# terminar correctamente
#       ↓
# arrancar CapsuleArena API
#
# Mantiene las dependencias de desarrollo porque aquí
# necesitamos la CLI de Prisma.
#

FROM build AS migrate

CMD ["npx", "prisma", "migrate", "deploy"]
