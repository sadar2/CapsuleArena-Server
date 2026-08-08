# CapsuleArena-Server

Servidor online de **CapsulaArena** (modo Survivor).

## Documentación

- [Estructura del backend](./docs/arquitectura-backend.md) — arquitectura esperada, stack de software, módulos y funciones.
- [Diagrama visual](./docs/arquitectura-backend-survivor.png)

## Stack previsto

| Pieza | Uso |
| --- | --- |
| Node.js + TypeScript + NestJS | API y módulos del servidor |
| Socket.IO / WebSocket | Partidas en tiempo real |
| PostgreSQL | Persistencia (usuarios, progresión, rankings) |
| Redis | Sesiones, matchmaking, estado de salas |
| Docker Compose | Entorno local |

## Estado

Repositorio en fase de diseño/arranque. La estructura de código se irá creando siguiendo el documento de arquitectura.
