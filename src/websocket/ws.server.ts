import type {
    Server as HttpServer
} from "node:http";

import {
    WebSocketServer
} from "ws";


// ------------------------------------------------------------
// WEBSOCKET SERVER
// ------------------------------------------------------------
//
// Conecta el servidor WebSocket al mismo servidor HTTP
// utilizado por Express.
//
// HTTP:
//
// http://192.168.1.73:3000
//
// WebSocket:
//
// ws://192.168.1.73:3000/ws
//
// En esta primera versión NO hay:
//
// - autenticación;
// - tokens;
// - Session;
// - challenge;
// - control de sesión única.
//
// Solo queremos comprobar que la infraestructura funciona.
//
export function createWebSocketServer(
    httpServer: HttpServer
): WebSocketServer {

    // --------------------------------------------------------
    // CREAR WEBSOCKET SERVER
    // --------------------------------------------------------
    //
    // No abrimos otro puerto.
    //
    // "server" indica que reutilizamos el HttpServer que
    // también atiende las peticiones de Express.
    //
    // "path" limita el handshake WebSocket a:
    //
    // /ws
    //
    const webSocketServer = new WebSocketServer({
        server: httpServer,
        path: "/ws"
    });


    // --------------------------------------------------------
    // NUEVA CONEXIÓN
    // --------------------------------------------------------
    //
    // Este evento se ejecuta cada vez que un cliente completa
    // correctamente el handshake WebSocket.
    //
    webSocketServer.on(
        "connection",
        (socket) => {

            console.log(
                "WebSocket client connected."
            );


            // Enviamos un mensaje mínimo para demostrar
            // que el canal bidireccional está funcionando.
            //
            // Usamos JSON porque posteriormente todos los
            // mensajes de CapsuleArena seguirán este formato.
            socket.send(
                JSON.stringify({
                    type: "connected"
                })
            );


            // ------------------------------------------------
            // DESCONEXIÓN
            // ------------------------------------------------

            socket.on(
                "close",
                () => {

                    console.log(
                        "WebSocket client disconnected."
                    );
                }
            );
        }
    );


    return webSocketServer;
}
