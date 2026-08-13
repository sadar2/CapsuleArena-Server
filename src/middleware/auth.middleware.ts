import type {
    NextFunction,
    Request,
    Response
} from "express";

import {
    validateSessionToken
} from "../services/session.service.js";


// ------------------------------------------------------------
// AUTH MIDDLEWARE
// ------------------------------------------------------------
//
// Protege endpoints HTTP que requieren una Session válida.
//
// El cliente debe enviar:
//
// Authorization: Bearer TOKEN_REAL
//
// Este middleware se encarga únicamente de:
//
// 1. Leer Authorization.
// 2. Extraer el token Bearer.
// 3. Delegar su validación en validateSessionToken().
// 4. Guardar el contexto autenticado en response.locals.
// 5. Continuar con next().
//
// La lógica de seguridad de la Session vive ahora en:
//
// session.service.ts
//
// y podrá reutilizarse también desde WebSocket.
//
export async function requireAuth(
    request: Request,
    response: Response,
    next: NextFunction
): Promise<void> {

    // --------------------------------------------------------
    // 1. LEER AUTHORIZATION
    // --------------------------------------------------------

    const authorizationHeader =
        request.headers.authorization;


    // --------------------------------------------------------
    // 2. CABECERA AUSENTE
    // --------------------------------------------------------

    if (!authorizationHeader) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 3. EXTRAER BEARER TOKEN
    // --------------------------------------------------------
    //
    // Formato esperado:
    //
    // Authorization: Bearer TOKEN
    //

    const parts = authorizationHeader
        .trim()
        .split(/\s+/);


    if (
        parts.length !== 2 ||
        parts[0]?.toLowerCase() !== "bearer"
    ) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    const token = parts[1];


    if (!token) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 4. VALIDAR SESSION
    // --------------------------------------------------------
    //
    // validateSessionToken() se ocupa de:
    //
    // - comprobar formato del token;
    // - calcular SHA-256;
    // - localizar Session;
    // - comprobar revokedAt;
    // - comprobar expiresAt;
    // - actualizar lastSeenAt;
    // - devolver sessionId + User.
    //

    const authContext =
        await validateSessionToken(token);


    // --------------------------------------------------------
    // 5. TOKEN / SESSION INVÁLIDOS
    // --------------------------------------------------------

    if (!authContext) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 6. GUARDAR CONTEXTO
    // --------------------------------------------------------
    //
    // GET /me utiliza:
    //
    // response.locals.auth.user
    //
    // POST /auth/logout utiliza:
    //
    // response.locals.auth.sessionId
    //

    response.locals.auth = authContext;


    // --------------------------------------------------------
    // 7. CONTINUAR
    // --------------------------------------------------------

    next();
}
