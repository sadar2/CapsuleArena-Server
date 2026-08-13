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
    notifySessionDisconnected,
    resolveSessionChallenge
} from "../services/session-challenge.service.js";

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
// El WebSocket se autentica mediante una Session real
// de CapsuleArena.
//
// Además, empieza a gestionar el protocolo de sustitución
// de sesión mediante:
//
// session_challenge
// session_challenge_response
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
            // Cada WebSocket mantiene su Session autenticada.
            //
            // null:
            //     todavía no está autenticado.
            //
            // string:
            //     contiene el sessionId validado por
            //     CapsuleArena Server.
            //
            let authenticatedSessionId: string | null =
                null;


            // ------------------------------------------------
            // CONEXIÓN ABIERTA
            // ------------------------------------------------
            //
            // El canal WebSocket está abierto.
            //
            // IMPORTANTE:
            //
            // esto todavía NO significa que el cliente
            // esté autenticado.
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

                        const text =
                            data.toString();


                        // ------------------------------------
                        // 2. INTERPRETAR JSON
                        // ------------------------------------
                        //
                        // No confiamos todavía en la estructura
                        // recibida desde el cliente.
                        //

                        const message: unknown =
                            JSON.parse(text);


                        // ------------------------------------
                        // 3. VALIDAR ESTRUCTURA BÁSICA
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


                        // Convertimos el objeto desconocido en
                        // una estructura que nos permita
                        // inspeccionar sus propiedades.
                        //
                        // Los valores continúan siendo unknown
                        // y deben validarse individualmente.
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
                        // Primer mensaje operativo esperado:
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
                            // 4. EVITAR DOBLE AUTENTICACIÓN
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
                            // 5. VALIDAR TOKEN
                            // --------------------------------

                            if (
                                typeof parsedMessage.token !==
                                "string"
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
                            // 6. VALIDAR SESSION
                            // --------------------------------
                            //
                            // Se reutiliza exactamente el mismo
                            // servicio utilizado por HTTP.
                            //

                            const authContext =
                                await validateSessionToken(
                                    parsedMessage.token
                                );


                            // --------------------------------
                            // 7. SESSION INVÁLIDA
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
                            // 8. WEBSOCKET AUTENTICADO
                            // --------------------------------

                            authenticatedSessionId =
                                authContext.sessionId;


                            // Registramos globalmente:
                            //
                            // sessionId → WebSocket
                            //
                            // Esto permitirá posteriormente
                            // localizar a Session A cuando
                            // aparezca un login B.
                            //
                            registerWebSocketConnection(
                                authenticatedSessionId,
                                socket
                            );


                            console.log(
                                `WebSocket authenticated for session ${authenticatedSessionId}.`
                            );


                            // --------------------------------
                            // 9. CONFIRMAR AUTENTICACIÓN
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
                        // Session A puede recibir:
                        //
                        // {
                        //     "type": "session_challenge",
                        //     "challengeId": "...",
                        //     ...
                        // }
                        //
                        // y responder:
                        //
                        // {
                        //     "type":
                        //         "session_challenge_response",
                        //
                        //     "challengeId": "...",
                        //
                        //     "decision":
                        //         "accept"
                        // }
                        //
                        // o:
                        //
                        // decision = "deny"
                        //
                        if (
                            parsedMessage.type ===
                            "session_challenge_response"
                        ) {

                            // --------------------------------
                            // 10. DEBE ESTAR AUTENTICADO
                            // --------------------------------
                            //
                            // Una conexión anónima nunca puede
                            // responder a un challenge.
                            //

                            if (
                                authenticatedSessionId ===
                                null
                            ) {

                                socket.send(
                                    JSON.stringify({
                                        type: "error",
                                        error: "UNAUTHORIZED"
                                    })
                                );

                                return;
                            }


                            // --------------------------------
                            // 11. VALIDAR CHALLENGE ID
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
                            // 12. VALIDAR DECISIÓN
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
                            // 13. RESOLVER CHALLENGE
                            // --------------------------------
                            //
                            // MUY IMPORTANTE:
                            //
                            // El sessionId NO viene enviado
                            // por el cliente.
                            //
                            // Utilizamos el identificador que
                            // el propio servidor obtuvo durante
                            // la autenticación del WebSocket.
                            //
                            // De esta manera otro cliente no
                            // puede hacerse pasar por Session A.
                            //

                            const challengeResolved =
                                resolveSessionChallenge(
                                    parsedMessage.challengeId,
                                    authenticatedSessionId,
                                    decision
                                );


                            // --------------------------------
                            // 14. CHALLENGE INVÁLIDO
                            // --------------------------------
                            //
                            // Puede significar:
                            //
                            // - challengeId inexistente;
                            // - challenge ya resuelto;
                            // - challenge perteneciente a otra
                            //   Session.
                            //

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
                            // 15. CHALLENGE RESUELTO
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
                           authenticatedSessionId !==
                                null
                        ) {

                   // Primero eliminamos el WebSocket del registry.
                   //
                   // A partir de este instante la Session ya no puede
                   // considerarse LIVE.
                   removeWebSocketConnection(
                   authenticatedSessionId,
                   socket
                   );


                    // Si esta Session tenía un challenge pendiente,
                    // lo resolvemos como:
                    //
                    // disconnected
                    //
                    // Esto permitirá que el login B continúe aplicando
                    // nuestra regla:
                    //
                    // A sin WebSocket → zombie → revocar A → permitir B.
                    notifySessionDisconnected(
                    authenticatedSessionId
                    );


                    console.log(
                    `Authenticated WebSocket disconnected for session ${authenticatedSessionId}.`
                    );
                    }
                }
            );
        }
    );


    return webSocketServer;
}
