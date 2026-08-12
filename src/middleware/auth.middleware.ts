import {
    createHash
} from "node:crypto";

import type {
    NextFunction,
    Request,
    Response
} from "express";

import { prisma } from "../lib/prisma.js";


// ------------------------------------------------------------
// AUTH MIDDLEWARE
// ------------------------------------------------------------
//
// Protege endpoints que solo pueden utilizar usuarios
// autenticados.
//
// El cliente deberá enviar:
//
// Authorization: Bearer TOKEN_REAL
//
// Flujo:
//
// 1. Leer cabecera Authorization.
// 2. Extraer token.
// 3. Calcular SHA-256(token).
// 4. Buscar Session por tokenHash.
// 5. Comprobar expiración.
// 6. Comprobar que no esté revocada.
// 7. Guardar usuario y sessionId en response.locals.
// 8. Permitir continuar con next().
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
    // 3. EXTRAER TOKEN
    // --------------------------------------------------------
    //
    // Esperamos exactamente:
    //
    // Bearer 0123456789abcdef...
    //
    // split(/\s+/) separa el texto utilizando uno o
    // varios espacios.
    //

    const parts = authorizationHeader
        .trim()
        .split(/\s+/);


    // Deben existir exactamente dos partes:
    //
    // parts[0] = Bearer
    // parts[1] = token
    //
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


    // --------------------------------------------------------
    // 4. VALIDAR FORMATO DEL TOKEN
    // --------------------------------------------------------
    //
    // Nosotros generamos:
    //
    // randomBytes(32).toString("hex")
    //
    // Por tanto, nuestros tokens tienen:
    //
    // 64 caracteres hexadecimales.
    //

    if (
        !token ||
        !/^[a-f0-9]{64}$/i.test(token)
    ) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 5. CALCULAR HASH DEL TOKEN
    // --------------------------------------------------------
    //
    // PostgreSQL NO contiene el token real.
    //
    // Por eso repetimos exactamente la misma operación
    // utilizada durante login:
    //
    // SHA-256(token recibido)
    //

    const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");


    // --------------------------------------------------------
    // 6. BUSCAR SESSION
    // --------------------------------------------------------
    //
    // tokenHash es UNIQUE en PostgreSQL.
    //
    // Además recuperamos directamente el User relacionado,
    // pero solamente los campos públicos necesarios.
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
                    displayName: true,
                    createdAt: true
                }
            }
        }
    });


    // --------------------------------------------------------
    // 7. SESSION INEXISTENTE
    // --------------------------------------------------------

    if (!session) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 8. SESSION REVOCADA
    // --------------------------------------------------------
    //
    // revokedAt != null significa que la sesión ya fue
    // invalidada, por ejemplo mediante logout.
    //

    if (session.revokedAt !== null) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 9. SESSION EXPIRADA
    // --------------------------------------------------------

    const now = new Date();

    if (session.expiresAt <= now) {

        response.status(401).json({
            error: "UNAUTHORIZED"
        });

        return;
    }


    // --------------------------------------------------------
    // 10. ACTUALIZAR ÚLTIMA ACTIVIDAD
    // --------------------------------------------------------
    //
    // Como la sesión ha demostrado ser válida, actualizamos:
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
    // 11. GUARDAR CONTEXTO DE AUTENTICACIÓN
    // --------------------------------------------------------
    //
    // response.locals permite compartir información entre
    // middleware y el controller que se ejecutará después.
    //
    // GET /me necesitará user.
    //
    // POST /auth/logout necesitará sessionId.
    //

    response.locals.auth = {
        sessionId: session.id,
        user: session.user
    };


    // --------------------------------------------------------
    // 12. CONTINUAR
    // --------------------------------------------------------
    //
    // Todo es correcto.
    //
    // Permitimos que Express ejecute el siguiente elemento
    // de la cadena, normalmente el controller.
    //

    next();
}
