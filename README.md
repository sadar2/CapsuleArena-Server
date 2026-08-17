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

Node sigue en **HTTP/WS :3000**. Nginx termina TLS y hace proxy a `api:3000`.

En la VM de Mint **Apache suele ocupar 80 y 443**. Por eso el host publica HTTPS en **8443** (no hace falta parar Apache). OpenSSL corre **dentro de Docker**; no hay que instalarlo ni ejecutar scripts en el host.

| Entorno | Unity `BackendConfig` | URL |
|---------|------------------------|-----|
| Dev | `useTls = false`, puerto 3000 | `http://<vm>:3000` / `ws://<vm>:3000/ws` |
| HTTPS TFG | `useTls = true`, puerto **8443** | `https://<vm>:8443` / `wss://<vm>:8443/ws` |

`.env` **no se versiona**. Puedes añadir (sin tocar usuario/pass):

```
CERT_IP=192.168.1.73
HTTPS_HOST_PORT=8443
```

### Arranque en Linux Mint (VM)

```bash
cd ~/CapsuleArena-Server
docker compose up -d --build

curl http://127.0.0.1:3000/health
curl -k https://127.0.0.1:8443/health
```

Firewall: **8443** (y **3000** para el Editor). Si nginx quedó en estado `Created`, bórralo y vuelve a levantar:

```bash
docker rm -f capsulearena-nginx
docker compose up -d
```

En Windows, confía `nginx/certs/server.crt` para que Unity acepte el certificado de desarrollo.