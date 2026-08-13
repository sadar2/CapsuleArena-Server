import type {
    Server as HttpServer
} from "node:http";

import {
    WebSocketServer
} from "ws";

import type {
    WebSocket
} from "ws";

import {
    validateSessionToken
} from "../services/session.service.js";

import {
    notifySessionDisconnected,
    resolveSessionChallenge
} from "../services/session-challenge.service.js";

import {
    registerWebSocketConnection,
    removeWebSocketConnection
} from "./ws.registry.js";


// ------------------------------------------------------------
// CONFIGURACIÓN DEL HEARTBEAT WEBSOCKET
// ------------------------------------------------------------
//
// Cada 5 segundos el servidor comprobará que los clientes
// WebSocket siguen respondiendo.
//
// El objetivo es detectar conexiones rotas que podrían quedar
// aparentemente OPEN durante bastante tiempo a nivel TCP.
//
// Ejemplos:
//
// - pérdida repentina de Wi-Fi;
// - desconexión de cable;
// - caída de red;
// - cliente que desaparece sin cerrar limpiamente el socket.
//
// El protocolo será:
//
// servidor
//    ↓
// PING
//    ↓
// cliente
//    ↓
// PONG
//
// Si en el siguiente ciclo no hemos recibido PONG:
//
// socket.terminate()
//
// Esto disparará posteriormente el evento "close", que ya
// tenemos conectado con:
//
// removeWebSocketConnection()
// notifySessionDisconnected()
//
const WEBSOCKET_HEARTBEAT_INTERVAL_MS =
    5_000;


// ------------------------------------------------------------
// ESTADO DE VIDA DE LOS SOCKETS
// ------------------------------------------------------------
//
// WebSocket → boolean
//
// true:
//     el cliente ha demostrado recientemente que sigue vivo.
//
// false:
//     hemos enviado un PING y todavía no hemos recibido PONG.
//
// Utilizamos WeakMap porque el estado pertenece únicamente
// al objeto WebSocket mientras ese objeto exista.
//
// Conceptualmente en C# sería parecido a mantener:
//
// Dictionary<WebSocket, bool>
//
// pero sin obligarnos a conservar referencias adicionales
// cuando el WebSocket deja de existir.
//
const socketAlive =
    new WeakMap<WebSocket, boolean>();


// ============================================================
// WEBSOCKET SERVER
// ============================================================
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
// Responsabilidades actuales:
//
// - aceptar conexiones WebSocket;
// - autenticar mediante Session;
// - mantener sessionId → socket;
// - gestionar session_challenge_response;
// - detectar desconexiones;
// - detectar conexiones rotas mediante heartbeat.
//
export function createWebSocketServer(
    httpServer: HttpServer
): WebSocketServer {

    // --------------------------------------------------------
    // 1. CREAR WEBSOCKET SERVER
    // --------------------------------------------------------

    const webSocketServer =
        new WebSocketServer({
            server: httpServer,
            path: "/ws"
        });


    // ========================================================
    // HEARTBEAT GLOBAL
    // ========================================================
    //
    // Solo necesitamos UN temporizador para todo el servidor.
    //
    // No creamos un setInterval por cliente.
    //
    // Cada ciclo recorre:
    //
    // webSocketServer.clients
    //
    // que contiene los WebSocket actualmente conectados.
    //

    const heartbeatInterval =
        setInterval(
            () => {

                for (
                    const socket
                    of webSocketServer.clients
                ) {

                    // ----------------------------------------
                    // SOCKET QUE YA NO ESTÁ OPEN
                    // ----------------------------------------
                    //
                    // Si ya está cerrando o cerrado, no
                    // intentamos enviarle ningún PING.
                    //

                    if (
                        socket.readyState !==
                        socket.OPEN
                    ) {

                        continue;
                    }


                    // ----------------------------------------
                    // NO RESPONDIÓ AL PING ANTERIOR
                    // ----------------------------------------
                    //
                    // En el ciclo anterior marcamos:
                    //
                    // socketAlive = false
                    //
                    // y enviamos PING.
                    //
                    // Si continúa false significa que desde
                    // entonces no hemos recibido PONG.
                    //

                    if (
                        socketAlive.get(socket) ===
                        false
                    ) {

                        console.warn(
                            "WebSocket heartbeat failed. Terminating unresponsive connection."
                        );


                        // terminate() destruye inmediatamente
                        // la conexión.
                        //
                        // Después se ejecutará nuestro evento:
                        //
                        // socket.on("close")
                        //
                        // y allí limpiaremos registry y
                        // challenges pendientes.
                        //
                        socket.terminate();

                        continue;
                    }


                    // ----------------------------------------
                    // PREPARAR NUEVA COMPROBACIÓN
                    // ----------------------------------------
                    //
                    // Antes de mandar PING marcamos el socket
                    // provisionalmente como no confirmado.
                    //
                    // Cuando llegue PONG volveremos a:
                    //
                    // true
                    //

                    socketAlive.set(
                        socket,
                        false
                    );


                    // ----------------------------------------
                    // ENVIAR PING
                    // ----------------------------------------

                    socket.ping();
                }
            },
            WEBSOCKET_HEARTBEAT_INTERVAL_MS
        );


    // --------------------------------------------------------
    // LIMPIAR INTERVALO SI CIERRA EL SERVIDOR WS
    // --------------------------------------------------------
    //
    // Evita dejar vivo el setInterval si el WebSocketServer
    // completo se detiene.
    //

    webSocketServer.on(
        "close",
        () => {

            clearInterval(
                heartbeatInterval
            );
        }
    );


    // ========================================================
    // NUEVA CONEXIÓN
    // ========================================================

    webSocketServer.on(
        "connection",
        (socket) => {

            console.log(
                "WebSocket client connected."
            );


            // ------------------------------------------------
            // 2. MARCAR SOCKET COMO VIVO
            // ------------------------------------------------
            //
            // Acaba de establecer una conexión correctamente,
            // por lo que inicialmente sabemos que responde.
            //

            socketAlive.set(
                socket,
                true
            );


            // ------------------------------------------------
            // 3. RECIBIR PONG
            // ------------------------------------------------
            //
            // Cada PONG confirma que el extremo remoto sigue
            // respondiendo.
            //
            // El cliente WebSocket responde automáticamente a
            // los PING del protocolo.
            //

            socket.on(
                "pong",
                () => {

                    socketAlive.set(
                        socket,
                        true
                    );
                }
            );


            // ------------------------------------------------
            // 4. ERROR DEL SOCKET
            // ------------------------------------------------
            //
            // Registramos también los errores de transporte.
            //
            // El evento close realizará posteriormente la
            // limpieza del estado asociado a la Session.
            //

            socket.on(
                "error",
                (error) => {

                    console.error(
                        "WebSocket connection error:",
                        error
                    );
                }
            );


            // ------------------------------------------------
            // ESTADO DE ESTA CONEXIÓN
            // ------------------------------------------------
            //
            // null:
            //     WebSocket todavía no autenticado.
            //
            // string:
            //     sessionId validado por CapsuleArena Server.
            //

            let authenticatedSessionId:
                string | null =
                null;


            // ------------------------------------------------
            // 5. CONFIRMAR APERTURA
            // ------------------------------------------------
            //
            // Esto significa únicamente:
            //
            // WebSocket conectado.
            //
            // Todavía NO significa:
            //
            // Session autenticada.
            //

            socket.send(
                JSON.stringify({
                    type: "connected"
                })
            );


            // =================================================
            // MENSAJES DEL CLIENTE
            // =================================================

            socket.on(
                "message",
                async (data) => {

                    try {

                        // ------------------------------------
                        // 6. CONVERTIR MENSAJE A TEXTO
                        // ------------------------------------

                        const text =
                            data.toString();


                        // ------------------------------------
                        // 7. INTERPRETAR JSON
                        // ------------------------------------
                        //
                        // No confiamos todavía en la
                        // estructura recibida.
                        //

                        const message: unknown =
                            JSON.parse(text);


                        // ------------------------------------
                        // 8. VALIDAR ESTRUCTURA BÁSICA
                        // ------------------------------------

                        if (
                            typeof message !== "object" ||
                            message === null
                        ) {

                            socket.send(
                                JSON.stringify({
                                    type: "error",
                                    error:
                                        "INVALID_MESSAGE"
                                })
                            );

                            return;
                        }


                        // Permitimos inspeccionar propiedades,
                        // pero sus valores continúan siendo
                        // unknown hasta validarlos.
                        //

                        const parsedMessage =
                            message as Record<
                                string,
                                unknown
                            >;


                        // ====================================================
                        // AUTH
                        // ====================================================
                        //
                        // {
                        //     "type": "auth",
                        //     "token": "..."
                        // }
                        //

                        if (
                            parsedMessage.type ===
                            "auth"
                        ) {

                            // --------------------------------
                            // 9. EVITAR DOBLE AUTENTICACIÓN
                            // --------------------------------

                            if (
                                authenticatedSessionId !==
                                null
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error:
                                            "ALREADY_AUTHENTICATED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 10. VALIDAR TOKEN
                            // --------------------------------

                            if (
                                typeof parsedMessage.token !==
                                "string"
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "auth_error",
                                        error:
                                            "UNAUTHORIZED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 11. VALIDAR SESSION
                            // --------------------------------
                            //
                            // Se reutiliza el mismo servicio
                            // utilizado por HTTP.
                            //

                            const authContext =
                                await validateSessionToken(
                                    parsedMessage.token
                                );


                            // --------------------------------
                            // 12. SESSION INVÁLIDA
                            // --------------------------------

                            if (!authContext) {

                                socket.send(
                                    JSON.stringify({
                                        type: "auth_error",
                                        error:
                                            "UNAUTHORIZED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 13. WEBSOCKET AUTENTICADO
                            // --------------------------------

                            authenticatedSessionId =
                                authContext.sessionId;


                            // Registrar globalmente:
                            //
                            // sessionId → WebSocket
                            //

                            registerWebSocketConnection(
                                authenticatedSessionId,
                                socket
                            );


                            console.log(
                                `WebSocket authenticated for session ${authenticatedSessionId}.`
                            );


                            // --------------------------------
                            // 14. CONFIRMAR AUTENTICACIÓN
                            // --------------------------------

                            socket.send(
                                JSON.stringify({
                                    type: "auth_ok"
                                })
                            );

                            return;
                        }


                        // ====================================================
                        // SESSION CHALLENGE RESPONSE
                        // ====================================================
                        //
                        // {
                        //     "type":
                        //         "session_challenge_response",
                        //
                        //     "challengeId": "...",
                        //
                        //     "decision":
                        //         "accept" | "deny"
                        // }
                        //

                        if (
                            parsedMessage.type ===
                            "session_challenge_response"
                        ) {

                            // --------------------------------
                            // 15. REQUIERE AUTENTICACIÓN
                            // --------------------------------

                            if (
                                authenticatedSessionId ===
                                null
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error:
                                            "UNAUTHORIZED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 16. VALIDAR CHALLENGE ID
                            // --------------------------------

                            if (
                                typeof
                                    parsedMessage.challengeId !==
                                "string"
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error:
                                            "INVALID_CHALLENGE_RESPONSE"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 17. VALIDAR DECISIÓN
                            // --------------------------------

                            const decision =
                                parsedMessage.decision;


                            if (
                                decision !== "accept" &&
                                decision !== "deny"
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error:
                                            "INVALID_CHALLENGE_RESPONSE"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 18. RESOLVER CHALLENGE
                            // --------------------------------
                            //
                            // No confiamos en un sessionId
                            // enviado por el cliente.
                            //
                            // Utilizamos el sessionId que el
                            // servidor obtuvo durante auth.
                            //

                            const challengeResolved =
                                resolveSessionChallenge(
                                    parsedMessage.challengeId,
                                    authenticatedSessionId,
                                    decision
                                );


                            // --------------------------------
                            // 19. CHALLENGE INVÁLIDO
                            // --------------------------------

                            if (!challengeResolved) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error:
                                            "INVALID_SESSION_CHALLENGE"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 20. CHALLENGE RESUELTO
                            // --------------------------------

                            console.log(
                                `Session challenge ${parsedMessage.challengeId} resolved with ${decision} by session ${authenticatedSessionId}.`
                            );

                            return;
                        }


                        // ====================================================
                        // TIPO DE MENSAJE DESCONOCIDO
                        // ====================================================

                        socket.send(
                            JSON.stringify({
                                type: "error",
                                error:
                                    "UNKNOWN_MESSAGE_TYPE"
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
                                error:
                                    "INVALID_MESSAGE"
                            })
                        );
                    }
                }
            );


            // =================================================
            // DESCONEXIÓN
            // =================================================

            socket.on(
                "close",
                () => {

                    // ----------------------------------------
                    // 21. WEBSOCKET AUTENTICADO
                    // ----------------------------------------

                    if (
                        authenticatedSessionId !==
                        null
                    ) {

                        // Primero eliminamos la conexión del
                        // registry.
                        //
                        // Desde este instante ya no puede
                        // considerarse LIVE.
                        //

                        removeWebSocketConnection(
                            authenticatedSessionId,
                            socket
                        );


                        // Si existía un challenge pendiente
                        // para esta Session:
                        //
                        // resultado = disconnected
                        //
                        // El login B podrá revocar A como
                        // zombie y continuar.
                        //

                        notifySessionDisconnected(
                            authenticatedSessionId
                        );


                        console.log(
                            `Authenticated WebSocket disconnected for session ${authenticatedSessionId}.`
                        );

                        return;
                    }


                    // ----------------------------------------
                    // 22. WEBSOCKET NO AUTENTICADO
                    // ----------------------------------------

                    console.log(
                        "Unauthenticated WebSocket client disconnected."
                    );
                }
            );
        }
    );


    return webSocketServer;
}
