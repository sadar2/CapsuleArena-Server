import {
    randomUUID
} from "node:crypto";

import {
    getWebSocketConnection
} from "../websocket/ws.registry.js";


// ------------------------------------------------------------
// CONFIGURACIÓN DEL CHALLENGE
// ------------------------------------------------------------
//
// Tiempo máximo que Session A tiene para responder:
//
// 20 segundos.
//
// Si durante esos 20 segundos A sigue conectada pero
// no responde:
//
// A mantiene su Session.
// B será rechazado con SESSION_REPLACEMENT_TIMEOUT.
//
const SESSION_CHALLENGE_TIMEOUT_MS =
    20_000;


// ------------------------------------------------------------
// SESSION CHALLENGE DECISION
// ------------------------------------------------------------
//
// Son las decisiones explícitas que puede enviar Session A
// mediante WebSocket.
//
export type SessionChallengeDecision =
    | "accept"
    | "deny";


// ------------------------------------------------------------
// SESSION CHALLENGE RESULT
// ------------------------------------------------------------
//
// Representa TODOS los posibles resultados del challenge.
//
// accept
//     A ha aceptado ser sustituida.
//
// deny
//     A ha rechazado expresamente la sustitución.
//
// timeout
//     A sigue conectada pero no ha respondido en 20 segundos.
//
// disconnected
//     A ha perdido/cerrado su WebSocket mientras el challenge
//     estaba pendiente.
//
export type SessionChallengeResult =
    | SessionChallengeDecision
    | "timeout"
    | "disconnected";


// ------------------------------------------------------------
// PENDING SESSION CHALLENGE
// ------------------------------------------------------------
//
// Representa un challenge que todavía está esperando
// resolución.
//
// challengeId:
//     identificador único del challenge.
//
// targetSessionId:
//     Session A a la que hemos enviado la pregunta.
//
// resolve:
//     completa la Promise que mantiene esperando al login B.
//
// timeout:
//     referencia al temporizador de 20 segundos.
//
// En C# podemos imaginar:
//
// resolve
//
// como la parte equivalente a completar:
//
// TaskCompletionSource<SessionChallengeResult>
//
interface PendingSessionChallenge {

    challengeId: string;

    targetSessionId: string;

    resolve: (
        result: SessionChallengeResult
    ) => void;

    timeout:
        ReturnType<typeof setTimeout>;
}


// ------------------------------------------------------------
// CHALLENGES PENDIENTES
// ------------------------------------------------------------
//
// challengeId → PendingSessionChallenge
//
// Permite localizar un challenge cuando A responde:
//
// session_challenge_response
//          ↓
// challengeId
//          ↓
// PendingSessionChallenge
//
const pendingChallenges =
    new Map<string, PendingSessionChallenge>();


// ------------------------------------------------------------
// CHALLENGE POR SESSION
// ------------------------------------------------------------
//
// sessionId → challengeId
//
// Esta segunda Map nos permite:
//
// 1. evitar varios challenges simultáneos contra A;
//
// 2. localizar rápidamente el challenge pendiente si A se
//    desconecta.
//
// Ejemplo:
//
// Session A
//    ↓
// challenge-123
//
const pendingChallengeBySession =
    new Map<string, string>();


// ------------------------------------------------------------
// CHALLENGE UNAVAILABLE ERROR
// ------------------------------------------------------------
//
// Carrera posible:
//
// loginUser()
//      ↓
// detecta A como LIVE
//      ↓
// A desconecta
//      ↓
// requestSessionChallenge()
//
// El WebSocket ya no existe o ya no está OPEN.
//
export class SessionChallengeUnavailableError
    extends Error {

    constructor() {

        super(
            "SESSION_CHALLENGE_UNAVAILABLE"
        );

        this.name =
            "SessionChallengeUnavailableError";
    }
}


// ------------------------------------------------------------
// CHALLENGE ALREADY PENDING ERROR
// ------------------------------------------------------------
//
// Evita que B y C puedan generar simultáneamente dos
// challenges diferentes contra la misma Session A.
//
export class SessionChallengeAlreadyPendingError
    extends Error {

    constructor() {

        super(
            "SESSION_CHALLENGE_ALREADY_PENDING"
        );

        this.name =
            "SessionChallengeAlreadyPendingError";
    }
}


// ------------------------------------------------------------
// CLEAN PENDING CHALLENGE
// ------------------------------------------------------------
//
// Elimina todo el estado temporal asociado a un challenge.
//
// Se utiliza para:
//
// - ACCEPT;
// - DENY;
// - TIMEOUT;
// - desconexión.
//
// También cancela el setTimeout.
//
// Centralizar esta limpieza evita dejar:
//
// - challenges huérfanos;
// - referencias en las Maps;
// - timers ejecutándose después de haber terminado.
//
function cleanPendingChallenge(
    challengeId: string
): PendingSessionChallenge | null {

    // --------------------------------------------------------
    // 1. BUSCAR CHALLENGE
    // --------------------------------------------------------

    const pendingChallenge =
        pendingChallenges.get(
            challengeId
        );


    if (!pendingChallenge) {

        return null;
    }


    // --------------------------------------------------------
    // 2. CANCELAR TIMEOUT
    // --------------------------------------------------------

    clearTimeout(
        pendingChallenge.timeout
    );


    // --------------------------------------------------------
    // 3. ELIMINAR POR CHALLENGE ID
    // --------------------------------------------------------

    pendingChallenges.delete(
        challengeId
    );


    // --------------------------------------------------------
    // 4. ELIMINAR RELACIÓN SESSION → CHALLENGE
    // --------------------------------------------------------
    //
    // Comprobamos que todavía apunta exactamente al mismo
    // challenge.
    //
    // Es una protección adicional frente a estados
    // concurrentes inesperados.
    //

    const registeredChallengeId =
        pendingChallengeBySession.get(
            pendingChallenge.targetSessionId
        );


    if (
        registeredChallengeId ===
        challengeId
    ) {

        pendingChallengeBySession.delete(
            pendingChallenge.targetSessionId
        );
    }


    return pendingChallenge;
}


// ============================================================
// REQUEST SESSION CHALLENGE
// ============================================================
//
// Envía un challenge a Session A.
//
// Devuelve una Promise que puede resolverse con:
//
// accept
// deny
// timeout
// disconnected
//
// El login B podrá hacer:
//
// const result =
//     await requestSessionChallenge(...);
//
// IMPORTANTE:
//
// El await NO bloquea Node.
//
// Solamente mantiene pendiente esa petición HTTP concreta.
//
export function requestSessionChallenge(
    targetSessionId: string
): Promise<SessionChallengeResult> {

    // --------------------------------------------------------
    // 1. BUSCAR WEBSOCKET DE SESSION A
    // --------------------------------------------------------

    const socket =
        getWebSocketConnection(
            targetSessionId
        );


    // --------------------------------------------------------
    // 2. COMPROBAR DISPONIBILIDAD
    // --------------------------------------------------------

    if (
        !socket ||
        socket.readyState !== socket.OPEN
    ) {

        throw new SessionChallengeUnavailableError();
    }


    // --------------------------------------------------------
    // 3. EVITAR CHALLENGES SIMULTÁNEOS
    // --------------------------------------------------------

    if (
        pendingChallengeBySession.has(
            targetSessionId
        )
    ) {

        throw new SessionChallengeAlreadyPendingError();
    }


    // --------------------------------------------------------
    // 4. CREAR IDENTIFICADOR
    // --------------------------------------------------------

    const challengeId =
        randomUUID();


    // --------------------------------------------------------
    // 5. FECHAS DEL CHALLENGE
    // --------------------------------------------------------

    const requestedAt =
        new Date();


    const expiresAt =
        new Date(
            requestedAt.getTime() +
            SESSION_CHALLENGE_TIMEOUT_MS
        );


    // --------------------------------------------------------
    // 6. CREAR PROMISE
    // --------------------------------------------------------

    return new Promise<SessionChallengeResult>(
        (resolve, reject) => {

            // ------------------------------------------------
            // 7. CREAR TIMEOUT
            // ------------------------------------------------
            //
            // Si pasan 20 segundos y el challenge continúa
            // pendiente:
            //
            // - lo eliminamos de memoria;
            // - resolvemos como "timeout".
            //
            // Session A NO se revoca.
            //

            const timeout =
                setTimeout(
                    () => {

                        const pendingChallenge =
                            cleanPendingChallenge(
                                challengeId
                            );


                        // Podría haberse resuelto justo antes
                        // de ejecutarse el callback.
                        //
                        if (!pendingChallenge) {

                            return;
                        }


                        console.log(
                            `Session challenge ${challengeId} timed out for session ${targetSessionId}.`
                        );


                        pendingChallenge.resolve(
                            "timeout"
                        );
                    },
                    SESSION_CHALLENGE_TIMEOUT_MS
                );


            // ------------------------------------------------
            // 8. REGISTRAR CHALLENGE
            // ------------------------------------------------

            pendingChallenges.set(
                challengeId,
                {
                    challengeId,
                    targetSessionId,
                    resolve,
                    timeout
                }
            );


            pendingChallengeBySession.set(
                targetSessionId,
                challengeId
            );


            // ------------------------------------------------
            // 9. ENVIAR CHALLENGE
            // ------------------------------------------------
            //
            // El cliente recibe también expiresAt.
            //
            // Unity podrá utilizarlo en 8.3 para mostrar,
            // por ejemplo, una cuenta atrás visual.
            //

            try {

                socket.send(
                    JSON.stringify({
                        type:
                            "session_challenge",

                        challengeId,

                        requestedAt:
                            requestedAt.toISOString(),

                        expiresAt:
                            expiresAt.toISOString()
                    })
                );
            }
            catch (error) {

                // --------------------------------------------
                // 10. FALLO JUSTO AL ENVIAR
                // --------------------------------------------
                //
                // Aunque comprobamos socket.OPEN antes,
                // puede cerrarse entre esa comprobación y
                // socket.send().
                //
                // Limpiamos primero el challenge para no dejar
                // estado pendiente en memoria.
                //

                cleanPendingChallenge(
                    challengeId
                );


                reject(
                    new SessionChallengeUnavailableError()
                );
            }
        }
    );
}


// ============================================================
// RESOLVE SESSION CHALLENGE
// ============================================================
//
// Se utiliza cuando Session A responde:
//
// {
//     "type": "session_challenge_response",
//     "challengeId": "...",
//     "decision": "accept"
// }
//
// o:
//
// decision = "deny"
//
// Solo la Session autenticada que recibió el challenge puede
// resolverlo.
//
export function resolveSessionChallenge(
    challengeId: string,
    respondingSessionId: string,
    decision: SessionChallengeDecision
): boolean {

    // --------------------------------------------------------
    // 1. BUSCAR CHALLENGE
    // --------------------------------------------------------

    const pendingChallenge =
        pendingChallenges.get(
            challengeId
        );


    if (!pendingChallenge) {

        return false;
    }


    // --------------------------------------------------------
    // 2. COMPROBAR SESSION QUE RESPONDE
    // --------------------------------------------------------
    //
    // Seguridad:
    //
    // nunca utilizamos un sessionId enviado por el cliente.
    //
    // ws.server.ts proporciona el sessionId obtenido durante
    // la autenticación real del WebSocket.
    //

    if (
        pendingChallenge.targetSessionId !==
        respondingSessionId
    ) {

        return false;
    }


    // --------------------------------------------------------
    // 3. LIMPIAR ESTADO
    // --------------------------------------------------------

    const cleanedChallenge =
        cleanPendingChallenge(
            challengeId
        );


    if (!cleanedChallenge) {

        return false;
    }


    // --------------------------------------------------------
    // 4. RESOLVER PROMISE
    // --------------------------------------------------------

    cleanedChallenge.resolve(
        decision
    );


    return true;
}


// ============================================================
// NOTIFY SESSION DISCONNECTED
// ============================================================
//
// ws.server.ts llamará a esta función cuando una Session
// autenticada cierre o pierda su WebSocket.
//
// Si esa Session tenía un challenge pendiente:
//
// A se desconecta
//      ↓
// challenge pendiente
//      ↓
// resultado = disconnected
//      ↓
// login B continúa
//
// Si no tenía challenge:
//
// no hacemos nada.
//
export function notifySessionDisconnected(
    sessionId: string
): void {

    // --------------------------------------------------------
    // 1. LOCALIZAR CHALLENGE DE ESTA SESSION
    // --------------------------------------------------------

    const challengeId =
        pendingChallengeBySession.get(
            sessionId
        );


    if (!challengeId) {

        return;
    }


    // --------------------------------------------------------
    // 2. LIMPIAR ESTADO
    // --------------------------------------------------------

    const pendingChallenge =
        cleanPendingChallenge(
            challengeId
        );


    if (!pendingChallenge) {

        return;
    }


    // --------------------------------------------------------
    // 3. RESOLVER COMO DESCONECTADO
    // --------------------------------------------------------

    console.log(
        `Session ${sessionId} disconnected while challenge ${challengeId} was pending.`
    );


    pendingChallenge.resolve(
        "disconnected"
    );
}
