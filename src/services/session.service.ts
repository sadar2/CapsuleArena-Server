import {
    createHash
} from "node:crypto";

import { prisma } from "../lib/prisma.js";


// ------------------------------------------------------------
// AUTHENTICATED USER
// ------------------------------------------------------------
//
// Información pública del usuario que necesitamos después
// de validar una Session.
//
// Esta interfaz nos permite utilizar exactamente la misma
// estructura tanto desde HTTP como desde WebSocket.
//
export interface AuthenticatedUser {

    id: string;
    email: string;
    displayName: string;
    createdAt: Date;
}


// ------------------------------------------------------------
// SESSION AUTH CONTEXT
// ------------------------------------------------------------
//
// Resultado que devolveremos cuando un token represente
// una Session válida.
//
// Contiene:
//
// - sessionId:
//   identifica la sesión concreta.
//
// - user:
//   identifica al jugador propietario de esa sesión.
//
export interface SessionAuthContext {

    sessionId: string;
    user: AuthenticatedUser;
}


// ------------------------------------------------------------
// VALIDATE SESSION TOKEN
// ------------------------------------------------------------
//
// Esta función contiene la lógica COMÚN de autenticación
// mediante token.
//
// Será utilizada por:
//
// requireAuth()       → peticiones HTTP
//
// WebSocket           → conexión persistente
//
// De esta forma no duplicamos la lógica de seguridad.
//
export async function validateSessionToken(
    token: string
): Promise<SessionAuthContext | null> {

    // --------------------------------------------------------
    // 1. VALIDAR FORMATO
    // --------------------------------------------------------
    //
    // Los tokens de CapsuleArena se generan mediante:
    //
    // randomBytes(32).toString("hex")
    //
    // Por tanto tienen exactamente:
    //
    // 64 caracteres hexadecimales.
    //

    if (!/^[a-f0-9]{64}$/i.test(token)) {
        return null;
    }


    // --------------------------------------------------------
    // 2. CALCULAR SHA-256
    // --------------------------------------------------------
    //
    // PostgreSQL almacena token_hash, nunca el token real.
    //

    const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");


    // --------------------------------------------------------
    // 3. BUSCAR SESSION
    // --------------------------------------------------------
    //
    // tokenHash es UNIQUE en PostgreSQL.
    //
    // Recuperamos también el User relacionado para evitar
    // otra consulta posterior.
    //

    const session = await prisma.session.findUnique({
        where: {
            tokenHash
        },

        select: {
            id: true,
            expiresAt: true,
            revokedAt: true,

            user: {
                select: {
                    id: true,
                    email: true,
                    createdAt: true,
                    profile: {
                        select: {
                            displayName: true
                        }
                    }
                }
            }
        }
    });


    // --------------------------------------------------------
    // 4. SESSION INEXISTENTE
    // --------------------------------------------------------

    if (!session) {
        return null;
    }


    // --------------------------------------------------------
    // 5. SESSION REVOCADA
    // --------------------------------------------------------

    if (session.revokedAt !== null) {
        return null;
    }


    // --------------------------------------------------------
    // 6. SESSION EXPIRADA
    // --------------------------------------------------------

    const now = new Date();

    if (session.expiresAt <= now) {
        return null;
    }


    // --------------------------------------------------------
    // 7. ACTUALIZAR ÚLTIMA ACTIVIDAD
    // --------------------------------------------------------
    //
    // La sesión acaba de demostrar que sigue siendo válida.
    //
    // Por eso actualizamos:
    //
    // sessions.last_seen_at
    //

    await prisma.session.update({
        where: {
            id: session.id
        },
        data: {
            lastSeenAt: now
        }
    });


    // --------------------------------------------------------
    // 8. DEVOLVER CONTEXTO
    // --------------------------------------------------------

    return {
        sessionId: session.id,
        user: {
            id: session.user.id,
            email: session.user.email,
            displayName: session.user.profile?.displayName ?? "",
            createdAt: session.user.createdAt
        }
    };
}

// ------------------------------------------------------------
// ACTIVE USER SESSION
// ------------------------------------------------------------
//
// Representa una Session que todavía es válida desde
// el punto de vista de PostgreSQL.
//
// Es decir:
//
// - revokedAt == null
// - expiresAt > ahora
//
// IMPORTANTE:
//
// Que una Session sea válida en PostgreSQL NO significa
// necesariamente que su WebSocket siga conectado.
//
// Esa segunda comprobación se hará posteriormente mediante:
//
// isWebSocketConnectionActive(sessionId)
//
export interface ActiveUserSession {

    id: string;
    createdAt: Date;
    expiresAt: Date;
    lastSeenAt: Date | null;
}


// ------------------------------------------------------------
// FIND ACTIVE SESSIONS FOR USER
// ------------------------------------------------------------
//
// Devuelve todas las sesiones que actualmente siguen siendo
// válidas para un usuario.
//
// Esto nos permite detectar:
//
// 0 sesiones válidas
//     → login normal.
//
// 1 sesión válida
//     → comprobar si su WebSocket está vivo.
//
// varias sesiones válidas
//     → situación heredada de pruebas anteriores o de una
//       posible carrera; debemos tratarla correctamente.
//
export async function findActiveSessionsForUser(
    userId: string
): Promise<ActiveUserSession[]> {

    const now = new Date();


    // --------------------------------------------------------
    // BUSCAR SESIONES VÁLIDAS
    // --------------------------------------------------------
    //
    // Condiciones:
    //
    // userId:
    //   deben pertenecer al usuario que intenta hacer login.
    //
    // revokedAt: null
    //   todavía no han sido cerradas mediante logout o
    //   revocación.
    //
    // expiresAt > now
    //   todavía no han caducado.
    //

    const sessions = await prisma.session.findMany({
        where: {
            userId,
            revokedAt: null,
            expiresAt: {
                gt: now
            }
        },

        select: {
            id: true,
            createdAt: true,
            expiresAt: true,
            lastSeenAt: true
        },

        // La sesión más reciente aparecerá primero.
        orderBy: {
            createdAt: "desc"
        }
    });


    return sessions;
}

// ------------------------------------------------------------
// REVOKE SESSIONS
// ------------------------------------------------------------
//
// Revoca varias sesiones simultáneamente.
//
// Se utilizará principalmente para limpiar sesiones zombie:
//
// Session válida en PostgreSQL
//              +
// sin WebSocket activo
//              ↓
//        sesión zombie
//              ↓
// revokedAt = ahora
//
export async function revokeSessions(
    sessionIds: string[]
): Promise<number> {

    // Si no tenemos ninguna Session, evitamos lanzar
    // innecesariamente una consulta UPDATE.
    if (sessionIds.length === 0) {
        return 0;
    }


    const result = await prisma.session.updateMany({
        where: {
            id: {
                in: sessionIds
            },

            // Seguridad adicional:
            //
            // solo revocamos sesiones que todavía no
            // estuvieran revocadas.
            revokedAt: null
        },

        data: {
            revokedAt: new Date()
        }
    });


    // updateMany() devuelve, entre otros datos,
    // cuántas filas fueron modificadas.
    return result.count;
}
