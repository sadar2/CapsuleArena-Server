import type {
    Server as HttpServer
} from "node:http";

import {
    WebSocketServer
} from "ws";

import {
    validateSessionToken
} from "../services/session.service.js";

import {
    registerWebSocketConnection,
    removeWebSocketConnection
} from "./ws.registry.js";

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
// En esta fase empezamos a autenticar la conexión mediante
// una Session real de CapsuleArena.
//
export function createWebSocketServer(
    httpServer: HttpServer
): WebSocketServer {

    // --------------------------------------------------------
    // CREAR WEBSOCKET SERVER
    // --------------------------------------------------------

    const webSocketServer = new WebSocketServer({
        server: httpServer,
        path: "/ws"
    });


    // --------------------------------------------------------
    // NUEVA CONEXIÓN
    // --------------------------------------------------------

    webSocketServer.on(
        "connection",
        (socket) => {

            console.log(
                "WebSocket client connected."
            );


            // ------------------------------------------------
            // ESTADO DE ESTA CONEXIÓN
            // ------------------------------------------------
            //
            // Cada conexión WebSocket mantiene temporalmente
            // su propio estado.
            //
            // null:
            // todavía no ha sido autenticada.
            //
            // string:
            // contiene el sessionId validado.
            //
            let authenticatedSessionId: string | null = null;


            // ------------------------------------------------
            // CONEXIÓN ABIERTA
            // ------------------------------------------------
            //
            // Informamos al cliente de que el canal WebSocket
            // se ha abierto correctamente.
            //
            // Esto NO significa todavía que esté autenticado.
            //
            socket.send(
                JSON.stringify({
                    type: "connected"
                })
            );


            // ------------------------------------------------
            // MENSAJES DEL CLIENTE
            // ------------------------------------------------

            socket.on(
                "message",
                async (data) => {

                    try {

                        // ------------------------------------
                        // 1. CONVERTIR MENSAJE A TEXTO
                        // ------------------------------------

                        const text = data.toString();


                        // ------------------------------------
                        // 2. INTERPRETAR JSON
                        // ------------------------------------
                        //
                        // JSON.parse() devuelve un valor cuya
                        // estructura todavía no confiamos.
                        //

                        const message: unknown =
                            JSON.parse(text);


                        // ------------------------------------
                        // 3. COMPROBAR ESTRUCTURA BÁSICA
                        // ------------------------------------

                        if (
                            typeof message !== "object" ||
                            message === null
                        ) {

                            socket.send(
                                JSON.stringify({
                                    type: "error",
                                    error: "INVALID_MESSAGE"
                                })
                            );

                            return;
                        }


                        // Para poder comprobar las propiedades
                        // del objeto hacemos un narrowing básico.
                        //
                        const parsedMessage =
                            message as Record<string, unknown>;


                        // ------------------------------------
                        // 4. MENSAJE AUTH
                        // ------------------------------------

                        if (
                            parsedMessage.type === "auth"
                        ) {

                            // Evitamos autenticar dos veces la
                            // misma conexión.
                            //
                            if (
                                authenticatedSessionId !== null
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error: "ALREADY_AUTHENTICATED"
                                    })
                                );

                                return;
                            }


                            // El token debe existir y ser texto.
                            //
                            if (
                                typeof parsedMessage.token !== "string"
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "auth_error",
                                        error: "UNAUTHORIZED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 5. VALIDAR SESSION
                            // --------------------------------
                            //
                            // Reutilizamos EXACTAMENTE la misma
                            // lógica que utiliza requireAuth()
                            // para las peticiones HTTP.
                            //

                            const authContext =
                                await validateSessionToken(
                                    parsedMessage.token
                                );


                            // --------------------------------
                            // 6. TOKEN / SESSION INVÁLIDOS
                            // --------------------------------

                            if (!authContext) {

                                socket.send(
                                    JSON.stringify({
                                        type: "auth_error",
                                        error: "UNAUTHORIZED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 7. WEBSOCKET AUTENTICADO
                            // --------------------------------
                            //
                            // Guardamos temporalmente el
                            // sessionId dentro del estado de
                            // esta conexión.
                            //
                            // En 8.2.4 lo registraremos además
                            // globalmente:
                            //
                            // sessionId → socket
                            //

                            authenticatedSessionId =
                                authContext.sessionId;


                            console.log(
                                `WebSocket authenticated for session ${authenticatedSessionId}.`
                            );

                            // Registramos globalmente la relación:
                            //
                            // sessionId → WebSocket
                            //
                            // A partir de este momento otras partes del servidor
                            // podrán localizar esta conexión mediante su Session.
                            registerWebSocketConnection(
                                authenticatedSessionId,
                                socket
                            );

                            // --------------------------------
                            // 8. CONFIRMACIÓN AL CLIENTE
                            // --------------------------------

                            socket.send(
                                JSON.stringify({
                                    type: "auth_ok"
                                })
                            );

                            return;
                        }


                        // ------------------------------------
                        // 9. TIPO DE MENSAJE DESCONOCIDO
                        // ------------------------------------

                        socket.send(
                            JSON.stringify({
                                type: "error",
                                error: "UNKNOWN_MESSAGE_TYPE"
                            })
                        );
                    }
                    catch (error) {

                        // ------------------------------------
                        // JSON INVÁLIDO U OTRO ERROR
                        // ------------------------------------

                        console.error(
                            "Unexpected WebSocket message error:",
                            error
                        );

                        socket.send(
                            JSON.stringify({
                                type: "error",
                                error: "INVALID_MESSAGE"
                            })
                        );
                    }
                }
            );


            // ------------------------------------------------
            // DESCONEXIÓN
            // ------------------------------------------------

            socket.on(
                "close",
                () => {

                    if (
                          authenticatedSessionId !== null
                        ) {

                            removeWebSocketConnection(
                            authenticatedSessionId,
                           socket
                        );

                        console.log(
                         `Authenticated WebSocket disconnected for session ${authenticatedSessionId}.`
                        );
                    }
                    else {

                    console.log(
                         "Unauthenticated WebSocket client disconnected."
                          );
                    }
                }
            );
        }
    );


    return webSocketServer;
}
