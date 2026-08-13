// ------------------------------------------------------------
// CapsuleArena Server
// Punto de entrada principal del backend.
// ------------------------------------------------------------

import {
    createServer
} from "node:http";

import { app } from "./app.js";

import {
    createWebSocketServer
} from "./websocket/ws.server.js";


// ------------------------------------------------------------
// CONFIGURACIÓN DEL SERVIDOR
// ------------------------------------------------------------

const port: number = 3000;

const host: string = "0.0.0.0";


// ------------------------------------------------------------
// HTTP SERVER
// ------------------------------------------------------------
//
// Antes utilizábamos directamente:
//
// app.listen(...)
//
// Ahora necesitamos compartir el mismo servidor de red entre:
//
// - Express / HTTP
// - WebSocket
//
// createServer(app) crea el servidor HTTP y utiliza nuestra
// aplicación Express para procesar las peticiones HTTP.
//
const httpServer = createServer(app);


// ------------------------------------------------------------
// WEBSOCKET SERVER
// ------------------------------------------------------------
//
// Conectamos WebSocket al mismo HttpServer.
//
// Ambos utilizarán:
//
// 0.0.0.0:3000
//
createWebSocketServer(
    httpServer
);


// ------------------------------------------------------------
// ARRANQUE
// ------------------------------------------------------------

httpServer.listen(
    port,
    host,
    () => {

        console.log(
            `CapsuleArena Server is on fire y escuchando en http://${host}:${port}`
        );

        console.log(
            `CapsuleArena WebSocket escuchando en ws://${host}:${port}/ws`
        );
    }
);
