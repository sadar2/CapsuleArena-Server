import type { Request, Response } from "express";

import {
    loginSchema,
    registerSchema
} from "../schemas/auth.schemas.js";

import {
    ExistingSessionError,
    InvalidCredentialsError,
    loginUser,
    logoutSession,
    RegisterConflictError,
    registerUser
} from "../services/auth.service.js";


// ------------------------------------------------------------
// REGISTER CONTROLLER
// ------------------------------------------------------------
//
// Gestiona:
//
// POST /auth/register
//
// Responsabilidades:
//
// 1. Leer request.body.
// 2. Validar los datos con Zod.
// 3. Llamar a registerUser().
// 4. Traducir el resultado a HTTP.
//
export async function registerController(
    request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. VALIDAR BODY
    // --------------------------------------------------------

    const validationResult = registerSchema.safeParse(
        request.body
    );


    // --------------------------------------------------------
    // 2. DATOS INVÁLIDOS
    // --------------------------------------------------------

    if (!validationResult.success) {

        const errors = validationResult.error.issues.map(
            (issue) => ({
                field: issue.path.join("."),
                message: issue.message
            })
        );

        response.status(400).json({
            error: "VALIDATION_ERROR",
            details: errors
        });

        return;
    }


    // --------------------------------------------------------
    // 3. REGISTRAR USUARIO
    // --------------------------------------------------------

    try {

        const user = await registerUser(
            validationResult.data
        );


        // ----------------------------------------------------
        // 4. REGISTRO CORRECTO
        // ----------------------------------------------------
        //
        // 201 Created:
        // se ha creado un nuevo recurso.
        //

        response.status(201).json({
            user
        });

        return;
    }
    catch (error) {

        // ----------------------------------------------------
        // 5. CONFLICTOS
        // ----------------------------------------------------

        if (error instanceof RegisterConflictError) {

            response.status(409).json({
                error: error.code
            });

            return;
        }


        // ----------------------------------------------------
        // 6. ERROR INESPERADO
        // ----------------------------------------------------

        console.error(
            "Unexpected error registering user:",
            error
        );

        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}


// ------------------------------------------------------------
// LOGIN CONTROLLER
// ------------------------------------------------------------
//
// Gestiona:
//
// POST /auth/login
//
// Responsabilidades:
//
// 1. Leer request.body.
// 2. Validarlo con loginSchema.
// 3. Llamar a loginUser().
// 4. Devolver usuario + token + expiración.
//
export async function loginController(
    request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. VALIDAR BODY
    // --------------------------------------------------------

    const validationResult = loginSchema.safeParse(
        request.body
    );


    // --------------------------------------------------------
    // 2. DATOS INVÁLIDOS
    // --------------------------------------------------------

    if (!validationResult.success) {

        const errors = validationResult.error.issues.map(
            (issue) => ({
                field: issue.path.join("."),
                message: issue.message
            })
        );

        response.status(400).json({
            error: "VALIDATION_ERROR",
            details: errors
        });

        return;
    }


    // --------------------------------------------------------
    // 3. LOGIN
    // --------------------------------------------------------

    try {

        const loginResult = await loginUser(
            validationResult.data
        );


        // ----------------------------------------------------
        // 4. LOGIN CORRECTO
        // ----------------------------------------------------
        //
        // 200 OK:
        // las credenciales son correctas y la sesión
        // ha sido creada.
        //

        response.status(200).json(
            loginResult
        );

        return;
    }
    catch (error) {

        // ----------------------------------------------------
        // 5. CREDENCIALES INCORRECTAS
        // ----------------------------------------------------
        //
        // Tanto:
        //
        // - usuario inexistente
        // - contraseña incorrecta
        //
        // devuelven exactamente la misma respuesta.
        //

        if (error instanceof InvalidCredentialsError) {

            response.status(401).json({
                error: "INVALID_CREDENTIALS"
            });

            return;
        }

        // ----------------------------------------------------
        // 6. SESIÓN EXISTENTE
        // ----------------------------------------------------
        //
        // Las credenciales son correctas, pero existe otra
        // Session que todavía no debemos sustituir.
        //
        // 409 Conflict:
        // la petición es válida, pero entra en conflicto con
        // el estado actual de la cuenta.
        //
        if (error instanceof ExistingSessionError) {

            response.status(409).json({
            error: error.code
            });

            return;
        }

        // ----------------------------------------------------
        // 7. ERROR INESPERADO
        // ----------------------------------------------------

        console.error(
            "Unexpected error logging in user:",
            error
        );

        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}
// ------------------------------------------------------------
// ME CONTROLLER
// ------------------------------------------------------------
//
// Gestiona:
//
// GET /me
//
// Esta ruta estará protegida por requireAuth.
//
// Por tanto, cuando este controller se ejecuta,
// el middleware ya ha comprobado:
//
// - que existe token;
// - que el token tiene formato válido;
// - que existe la Session;
// - que no está revocada;
// - que no está expirada.
//
// requireAuth también ha guardado el usuario en:
//
// response.locals.auth.user
//
export async function meController(
    _request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // USUARIO AUTENTICADO
    // --------------------------------------------------------
    //
    // response.locals sirve para compartir información entre
    // middleware y controllers durante ESTA petición.
    //
    const user = response.locals.auth.user;


    // --------------------------------------------------------
    // RESPUESTA
    // --------------------------------------------------------

    response.status(200).json({
        user
    });
}

// ------------------------------------------------------------
// LOGOUT CONTROLLER
// ------------------------------------------------------------
//
// Gestiona:
//
// POST /auth/logout
//
// Esta ruta estará protegida por requireAuth.
//
// Cuando llegamos aquí, el middleware ya ha comprobado
// que el token corresponde a una Session válida.
//
// requireAuth ha dejado el identificador de esa sesión en:
//
// response.locals.auth.sessionId
//
export async function logoutController(
    _request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. OBTENER SESSION ACTUAL
    // --------------------------------------------------------

    const sessionId =
        response.locals.auth.sessionId;


    // --------------------------------------------------------
    // 2. REVOCAR SESSION
    // --------------------------------------------------------

    try {

        await logoutSession(
            sessionId
        );


        // ----------------------------------------------------
        // 3. LOGOUT CORRECTO
        // ----------------------------------------------------
        //
        // La cuenta User sigue existiendo.
        //
        // Solamente hemos marcado esta Session concreta
        // como revocada.
        //

        response.status(200).json({
            status: "ok"
        });

        return;
    }
    catch (error) {

        // ----------------------------------------------------
        // 4. ERROR INESPERADO
        // ----------------------------------------------------

        console.error(
            "Unexpected error logging out session:",
            error
        );

        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}
