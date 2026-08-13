import type {
    ActiveUserSession
} from "./session.service.js";

import {
    findActiveSessionsForUser
} from "./session.service.js";

import {
    isWebSocketConnectionActive
} from "../websocket/ws.registry.js";


// ------------------------------------------------------------
// CONFIGURACIÓN DE PRESENCIA
// ------------------------------------------------------------
//
// Después de crear una Session damos al cliente un pequeño
// margen para abrir y autenticar su WebSocket.
//
// Durante este tiempo NO consideramos la Session zombie.
//
const WEBSOCKET_CONNECT_GRACE_SECONDS = 30;


// ------------------------------------------------------------
// USER SESSION PRESENCE
// ------------------------------------------------------------
//
// Clasificamos las Sessions válidas de un usuario en:
//
// liveSessions
//     Session válida + WebSocket OPEN.
//
// connectingSessions
//     Session válida + sin WebSocket,
//     pero creada recientemente.
//
// zombieSessions
//     Session válida + sin WebSocket
//     y fuera del periodo de gracia.
//
export interface UserSessionPresence {

    liveSessions: ActiveUserSession[];

    connectingSessions: ActiveUserSession[];

    zombieSessions: ActiveUserSession[];
}


// ------------------------------------------------------------
// GET USER SESSION PRESENCE
// ------------------------------------------------------------
export async function getUserSessionPresence(
    userId: string
): Promise<UserSessionPresence> {

    const activeSessions =
        await findActiveSessionsForUser(userId);


    const liveSessions: ActiveUserSession[] = [];

    const connectingSessions: ActiveUserSession[] = [];

    const zombieSessions: ActiveUserSession[] = [];


    const now = new Date();

    const graceMilliseconds =
        WEBSOCKET_CONNECT_GRACE_SECONDS * 1000;


    for (const session of activeSessions) {

        // ----------------------------------------------------
        // 1. WEBSOCKET VIVO
        // ----------------------------------------------------

        const isConnected =
            isWebSocketConnectionActive(
                session.id
            );


        if (isConnected) {

            liveSessions.push(
                session
            );

            continue;
        }


        // ----------------------------------------------------
        // 2. SESSION RECIÉN CREADA
        // ----------------------------------------------------
        //
        // Todavía puede estar esperando a que el cliente
        // abra y autentique su WebSocket.
        //

        const sessionAgeMilliseconds =
            now.getTime() -
            session.createdAt.getTime();


        if (
            sessionAgeMilliseconds <
            graceMilliseconds
        ) {

            connectingSessions.push(
                session
            );

            continue;
        }


        // ----------------------------------------------------
        // 3. SESSION ZOMBIE
        // ----------------------------------------------------

        zombieSessions.push(
            session
        );
    }


    return {
        liveSessions,
        connectingSessions,
        zombieSessions
    };
}
