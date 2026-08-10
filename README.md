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
