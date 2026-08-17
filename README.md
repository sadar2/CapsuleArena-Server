# CapsuleArena Server

Backend del proyecto **CapsuleArena**, desarrollado como parte del TFG.

## Objetivo

CapsuleArena Server proporciona los servicios persistentes y de coordinación necesarios para el juego:

- autenticación de usuarios;
- gestión de sesiones;
- perfiles de jugador;
- configuración de cápsulas;
- salas online;
- reportes de partidas;
- estadísticas;
- rankings.

## Arquitectura

El backend **no ejecuta la simulación de las partidas**.

Las partidas online continúan funcionando mediante Unity, Netcode for GameObjects y Unity Transport:

```text
Unity Host <--------------------> Unity Guest
          Gameplay / Netcode P2P
```

## Fase 9 — HTTP y HTTPS (Opción C)

Node sigue escuchando **HTTP/WS en :3000** (sin reescribir Express).  
Nginx termina TLS en **:443** y hace reverse proxy hacia `api:3000`.

| Entorno | Unity `BackendConfig` | URL |
|---------|------------------------|-----|
| Dev | `useTls = false`, puerto 3000 | `http://<vm>:3000` / `ws://<vm>:3000/ws` |
| Prod TFG | `useTls = true`, puerto 443 | `https://<vm>` / `wss://<vm>/ws` |

`.env` **no se versiona** (usuario, password y `DATABASE_URL`). Copiarlo a mano en la VM.

### Arranque en Linux Mint (VM)

```bash
# 1. Conservar el .env de la VM (secretos).
# 2. Copiar o git pull esta carpeta.
# 3. Certificado autofirmado (IP de la VM):
chmod +x scripts/generate-dev-certs.sh
./scripts/generate-dev-certs.sh 192.168.1.73

# 4. Contenedores (postgres + migrate + api + nginx)
docker compose up -d --build

# 5. Comprobar
curl http://127.0.0.1:3000/health
curl -k https://127.0.0.1/health
```

Firewall Mint: permitir **443** (y **3000** si sigues usando HTTP en el Editor).

En Windows, instala/confía `nginx/certs/server.crt` para que Unity no rechace el certificado de desarrollo.