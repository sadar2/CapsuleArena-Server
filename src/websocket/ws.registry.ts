import type {
    WebSocket
} from "ws";


// ------------------------------------------------------------
// ACTIVE WEBSOCKET CONNECTIONS
// ------------------------------------------------------------
//
// Mantiene en memoria la relación:
//
// sessionId → WebSocket
//
// Ejemplo:
//
// "session-uuid-A" → socket del jugador A
//
// Esto permitirá que otras partes del backend puedan localizar
// la conexión WebSocket asociada a una Session concreta.
//
// IMPORTANTE:
//
// Este registro vive únicamente en memoria del proceso Node.
//
// Para nuestro backend monolítico de TFG es suficiente.
// No necesitamos Redis ni almacenamiento distribuido.
//
const activeConnections =
    new Map<string, WebSocket>();


// ------------------------------------------------------------
// REGISTER CONNECTION
// ------------------------------------------------------------
//
// Registra un WebSocket autenticado.
//
// Si ya existiera una conexión para esa misma Session,
// la nueva sustituirá a la referencia anterior.
//
export function registerWebSocketConnection(
    sessionId: string,
    socket: WebSocket
): void {

    activeConnections.set(
        sessionId,
        socket
    );
}


// ------------------------------------------------------------
// REMOVE CONNECTION
// ------------------------------------------------------------
//
// Elimina una conexión únicamente si el socket almacenado
// sigue siendo exactamente el mismo que se está cerrando.
//
// Esto evita que una conexión antigua pueda borrar
// accidentalmente una conexión más reciente de la misma Session.
//
export function removeWebSocketConnection(
    sessionId: string,
    socket: WebSocket
): void {

    const registeredSocket =
        activeConnections.get(sessionId);


    if (registeredSocket === socket) {

        activeConnections.delete(
            sessionId
        );
    }
}


// ------------------------------------------------------------
// GET CONNECTION
// ------------------------------------------------------------
//
// Permite recuperar el WebSocket asociado a una Session.
//
// Si no existe una conexión registrada:
//
// undefined
//
export function getWebSocketConnection(
    sessionId: string
): WebSocket | undefined {

    return activeConnections.get(
        sessionId
    );
}

// ------------------------------------------------------------
// IS CONNECTION ACTIVE
// ------------------------------------------------------------
//
// Comprueba si una Session tiene actualmente un WebSocket
// registrado y si ese socket sigue abierto.
//
// Esto será fundamental cuando aparezca un segundo login:
//
// Session A existe en PostgreSQL
//          ↓
// ¿su WebSocket sigue vivo?
//
// true:
//   A está conectada y podremos enviarle un challenge.
//
// false:
//   A no tiene conexión WebSocket activa y podremos tratarla
//   como una sesión zombie.
//
export function isWebSocketConnectionActive(
    sessionId: string
): boolean {

    const socket =
        activeConnections.get(sessionId);


    // Si no existe ninguna conexión registrada,
    // la Session no está conectada por WebSocket.
    if (!socket) {
        return false;
    }


    // WebSocket.OPEN indica que el socket está actualmente
    // abierto y puede recibir mensajes.
    return socket.readyState === socket.OPEN;
}

// ------------------------------------------------------------
// DISCONNECT REPLACED SESSION
// ------------------------------------------------------------
//
// Desconecta el WebSocket asociado a una Session que acaba
// de ser sustituida por otro login.
//
// Flujo previsto:
//
// Session A acepta challenge
//          ↓
// PostgreSQL revoca Session A
//          ↓
// enviamos "session_replaced"
//          ↓
// cerramos WebSocket A
//
// El evento "close" de ws.server.ts eliminará después
// automáticamente la conexión del registry.
//
export function disconnectReplacedSession(
    sessionId: string
): void {

    const socket =
        activeConnections.get(
            sessionId
        );


    // Puede haberse desconectado justo antes de llegar aquí.
    if (!socket) {
        return;
    }


    // Si todavía está abierto, avisamos al cliente antes
    // de cerrar la conexión.
    if (
        socket.readyState === socket.OPEN
    ) {

        socket.send(
            JSON.stringify({
                type: "session_replaced"
            })
        );


        // 4001 es un código privado de aplicación.
        //
        // Los códigos 4000-4999 pueden utilizarse para
        // protocolos propios de una aplicación WebSocket.
        //
        // Unity podrá distinguir posteriormente este cierre
        // de una pérdida de red normal.
        socket.close(
            4001,
            "SESSION_REPLACED"
        );
    }
}
