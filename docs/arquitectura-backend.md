# CapsulaArena Survivor — Estructura del Backend

Documento de referencia para el desarrollo del servidor online (`CapsuleArena-Server`).
Define la arquitectura esperada, el rol de cada software y las funciones principales del modo **Survivor**.

![Diagrama general del backend](./arquitectura-backend-survivor.png)

---

## 1. Visión general

El backend separa tres planos:

| Plano | Responsabilidad |
| --- | --- |
| **Edge / API** | Entrada HTTP y WebSocket, autenticación, enrutado |
| **Dominio de juego** | Matchmaking, salas, loop Survivor, progresión |
| **Datos e infra** | Persistencia, caché, colas, observabilidad |

El cliente (Unity u otro) habla con el servidor por **REST/HTTPS** (lobby, perfil, tienda) y por **WebSocket** (partida en tiempo real).

---

## 2. Diagrama de arquitectura

```mermaid
flowchart TB
  subgraph Clientes
    U[Cliente Unity / CapsulaArena]
    A[Panel Admin]
  end

  subgraph Edge["Edge"]
    GW[API Gateway / Reverse Proxy<br/>Nginx o Caddy]
  end

  subgraph Server["CapsuleArena-Server"]
    API[API REST<br/>NestJS / Fastify]
    WS[Realtime Gateway<br/>WebSocket / Socket.IO]
    AUTH[Auth Service]
    MM[Matchmaking]
    ROOM[Room / Session Manager]
    LOOP[Game Loop Survivor]
    PROG[Progression / Inventory]
    LB[Leaderboards]
    ADM[Admin API]
  end

  subgraph Datos["Capa de datos"]
    PG[(PostgreSQL)]
    RD[(Redis)]
    S3[(Object Storage<br/>S3 / MinIO)]
  end

  subgraph Ops["Operaciones"]
    LOG[Logs + Metrics<br/>OpenTelemetry / Prometheus]
  end

  U -->|HTTPS REST| GW
  U -->|WebSocket| GW
  A -->|HTTPS| GW
  GW --> API
  GW --> WS
  API --> AUTH
  API --> PROG
  API --> LB
  API --> ADM
  WS --> MM
  WS --> ROOM
  ROOM --> LOOP
  AUTH --> PG
  AUTH --> RD
  MM --> RD
  ROOM --> RD
  LOOP --> RD
  PROG --> PG
  LB --> PG
  LOOP -.->|replays / snapshots| S3
  Server --> LOG
```

---

## 3. Stack de software: qué es cada pieza

| Software | Qué es | Para qué lo usamos |
| --- | --- | --- |
| **Node.js + TypeScript** | Runtime y lenguaje del servidor | Base del backend: tipado, async I/O, ecosistema de juegos online |
| **NestJS** (o Fastify) | Framework HTTP modular | API REST, módulos claros (auth, perfil, matchmaking), inyección de dependencias |
| **Socket.IO** (o `ws`) | Capacidad realtime sobre WebSocket | Tick de partida, inputs de jugadores, sincronización de estado Survivor |
| **PostgreSQL** | Base de datos relacional | Usuarios, inventario, progresión, historial de partidas, rankings |
| **Redis** | Caché / store en memoria | Sesiones, colas de matchmaking, estado caliente de salas, rate limiting |
| **Nginx / Caddy** | Reverse proxy | TLS, balanceo, enrutar REST vs WebSocket |
| **Docker + Compose** | Contenedores | Entorno local reproducible (API, Postgres, Redis) |
| **Prisma / Drizzle** | ORM / query builder | Migraciones y acceso tipado a PostgreSQL |
| **JWT + refresh tokens** | Autenticación sin estado | Login, identidad en REST y handshake WebSocket |
| **MinIO / S3** | Almacenamiento de objetos | Replays, builds de cliente, assets versionados (opcional) |
| **OpenTelemetry + Prometheus** | Observabilidad | Latencia, errores, jugadores concurrentes, tick rate |
| **GitHub Actions** | CI | Lint, tests, build de imagen Docker |

> Decisión de arranque recomendada: **NestJS + Socket.IO + PostgreSQL + Redis + Docker**.
> Se puede cambiar NestJS por Fastify si se prioriza minimalismo; el diagrama de módulos se mantiene igual.

---

## 4. Módulos del servidor y sus funciones

```mermaid
flowchart LR
  subgraph CapsuleArenaServer["src/"]
    direction TB
    auth[auth/]
    users[users/]
    matchmaking[matchmaking/]
    rooms[rooms/]
    survivor[survivor/]
    progression[progression/]
    leaderboards[leaderboards/]
    admin[admin/]
    shared[shared/]
  end
```

### `auth/` — Identidad

- Registro / login
- Emisión y renovación de JWT
- Validación de token en REST y en conexión WebSocket
- (Opcional) enlace con Steam / Discord más adelante

### `users/` — Perfil de jugador

- Perfil público y privado
- Preferencias, avatar, región
- Estado online / offline

### `matchmaking/` — Emparejamiento

- Cola Survivor (solo / duo / squad según diseño)
- Matching por MMR o por región
- Creación de sala cuando el lobby está lleno o por timeout
- Cancelación de cola

### `rooms/` — Sesiones de partida

- Ciclo de vida de la sala: `waiting → starting → in_game → finished`
- Lista de jugadores conectados / desconectados
- Reconnect con grace period
- Broadcast de eventos de sala

### `survivor/` — Lógica del modo Survivor

Funciones del **game loop** (autoritativo en servidor):

| Función | Descripción |
| --- | --- |
| `startMatch` | Inicializa mapa, oleadas, spawn de jugadores |
| `tick` | Avanza simulación (tiempo, spawns, colisiones autoritativas) |
| `applyInput` | Aplica movimiento / disparo / habilidades del cliente |
| `spawnWave` | Genera oleadas de enemigos según curva de dificultad |
| `resolveCombat` | Daño, muerte, drops, XP |
| `grantReward` | Loot / upgrades temporales en partida |
| `checkWinLose` | Condiciones de victoria o derrota |
| `endMatch` | Cierra partida, calcula estadísticas y ranking |

### `progression/` — Meta-juego

- XP de cuenta, niveles, desbloqueos
- Inventario persistente (cápsulas, skins, mejoras)
- Recompensas post-partida
- Economía básica (moneda soft)

### `leaderboards/` — Rankings

- Ranking semanal / de temporada Survivor
- Consultas paginadas
- Invalidación de caché en Redis tras partida

### `admin/` — Operación

- Ban / mute
- Configuración de temporadas y curvas de oleadas
- Consulta de partidas y métricas

### `shared/` — Utilidades

- DTOs, errores, logging, config, contratos de eventos WS

---

## 5. Flujo de una partida Survivor

```mermaid
sequenceDiagram
  participant C as Cliente
  participant API as API REST
  participant MM as Matchmaking
  participant R as Room Manager
  participant G as Game Loop
  participant DB as PostgreSQL
  participant RD as Redis

  C->>API: Login
  API->>DB: Validar usuario
  API-->>C: JWT
  C->>MM: JoinQueue (WS + JWT)
  MM->>RD: Encolar jugador
  MM->>R: Crear sala
  R->>G: startMatch
  loop Cada tick
    C->>G: input
    G-->>C: state snapshot / delta
  end
  G->>DB: Guardar resultado + progresión
  G->>RD: Actualizar leaderboard cache
  G-->>C: match_end + rewards
```

---

## 6. Estructura de carpetas esperada

```text
CapsuleArena-Server/
├── docs/
│   ├── arquitectura-backend.md
│   └── arquitectura-backend-survivor.png
├── docker-compose.yml          # postgres + redis (+ api)
├── package.json
├── prisma/                     # o drizzle/
│   └── schema.prisma
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── auth/
│   ├── users/
│   ├── matchmaking/
│   ├── rooms/
│   ├── survivor/               # reglas y loop del modo
│   ├── progression/
│   ├── leaderboards/
│   ├── admin/
│   └── shared/
├── test/
└── README.md
```

---

## 7. Contratos mínimos (API / eventos)

### REST (ejemplos)

| Método | Ruta | Función |
| --- | --- | --- |
| `POST` | `/auth/register` | Crear cuenta |
| `POST` | `/auth/login` | Obtener tokens |
| `GET` | `/users/me` | Perfil actual |
| `GET` | `/leaderboards/survivor` | Ranking |
| `GET` | `/progression/me` | Inventario / nivel |

### WebSocket (ejemplos)

| Evento | Dirección | Función |
| --- | --- | --- |
| `queue.join` | C → S | Entrar a matchmaking Survivor |
| `queue.leave` | C → S | Salir de cola |
| `match.ready` | S → C | Sala lista, countdown |
| `match.input` | C → S | Input del frame |
| `match.state` | S → C | Snapshot / delta de estado |
| `match.end` | S → C | Resultado y recompensas |

---

## 8. Principios de diseño

1. **Servidor autoritativo**: el cliente predice; el servidor valida combate, spawns y victoria.
2. **Separar lobby y partida**: REST para meta-juego; WebSocket para realtime.
3. **Estado caliente en Redis, frío en PostgreSQL**: salas activas vs historial / progresión.
4. **Un módulo = una responsabilidad**: facilita testear el Survivor sin acoplarlo al auth.
5. **Configurable por datos**: curvas de oleadas y recompensas en DB/config, no hardcodeadas.

---

## 9. Orden de implementación sugerido

1. Docker Compose + PostgreSQL + Redis
2. Auth + Users (REST)
3. Rooms + WebSocket heartbeat
4. Matchmaking básico
5. Game loop Survivor mínimo (`tick` + 1 oleada)
6. Progression post-partida
7. Leaderboards
8. Admin + métricas
```