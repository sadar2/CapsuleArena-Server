import type {
    Request,
    Response
} from "express";

import {
    loginSchema,
    registerSchema,
    forgotPasswordSchema,
    resetPasswordSchema
} from "../schemas/auth.schemas.js";

import {
    ExistingSessionError,
    InvalidCredentialsError,
    InvalidResetCodeError,
    loginUser,
    logoutSession,
    RegisterConflictError,
    registerUser,
    requestPasswordReset,
    resetPasswordWithCode,
    SessionReplacementError
} from "../services/auth.service.js";

import {
    getCapsulesForUser
} from "../services/profile.service.js";

import {
    getStatsForUser
} from "../services/match.service.js";


// ============================================================
// REGISTER CONTROLLER
// ============================================================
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
// 4. Traducir el resultado del servicio a HTTP.
//
export async function registerController(
    request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. VALIDAR BODY
    // --------------------------------------------------------

    const validationResult =
        registerSchema.safeParse(
            request.body
        );


    // --------------------------------------------------------
    // 2. DATOS INVÁLIDOS
    // --------------------------------------------------------

    if (!validationResult.success) {

        const errors =
            validationResult.error.issues.map(
                (issue) => ({
                    field:
                        issue.path.join("."),
                    message:
                        issue.message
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

        const user =
            await registerUser(
                validationResult.data
            );


        // ----------------------------------------------------
        // 4. REGISTRO CORRECTO
        // ----------------------------------------------------
        //
        // HTTP 201 Created:
        //
        // se ha creado un nuevo recurso User.
        //

        response.status(201).json({
            user
        });

        return;
    }
    catch (error) {

        // ----------------------------------------------------
        // 5. CONFLICTO DE REGISTRO
        // ----------------------------------------------------
        //
        // Casos:
        //
        // EMAIL_ALREADY_EXISTS
        //
        // DISPLAY_NAME_ALREADY_EXISTS
        //

        if (
            error instanceof
            RegisterConflictError
        ) {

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


// ============================================================
// LOGIN CONTROLLER
// ============================================================
//
// Gestiona:
//
// POST /auth/login
//
// Responsabilidades:
//
// 1. Leer request.body.
// 2. Validar mediante loginSchema.
// 3. Ejecutar loginUser().
// 4. Traducir sus posibles resultados a HTTP.
//
// IMPORTANTE:
//
// loginUser() puede permanecer esperando mientras una
// Session A responde por WebSocket a un challenge.
//
// Express/Node puede seguir atendiendo otras peticiones
// mientras este await permanece pendiente.
//
export async function loginController(
    request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. VALIDAR BODY
    // --------------------------------------------------------

    const validationResult =
        loginSchema.safeParse(
            request.body
        );


    // --------------------------------------------------------
    // 2. DATOS INVÁLIDOS
    // --------------------------------------------------------

    if (!validationResult.success) {

        const errors =
            validationResult.error.issues.map(
                (issue) => ({
                    field:
                        issue.path.join("."),
                    message:
                        issue.message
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

        const loginResult =
            await loginUser(
                validationResult.data
            );


        // ----------------------------------------------------
        // 4. LOGIN CORRECTO
        // ----------------------------------------------------
        //
        // HTTP 200 OK.
        //
        // Puede haberse producido porque:
        //
        // - no existía otra Session;
        //
        // - había solamente Sessions zombie;
        //
        // - Session A aceptó ser sustituida;
        //
        // - Session A desapareció antes del challenge
        //   y fue tratada como zombie.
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
        // No distinguimos entre:
        //
        // - usuario inexistente;
        // - contraseña incorrecta.
        //
        // Ambos producen:
        //
        // HTTP 401
        // INVALID_CREDENTIALS
        //

        if (
            error instanceof
            InvalidCredentialsError
        ) {

            response.status(401).json({
                error:
                    "INVALID_CREDENTIALS"
            });

            return;
        }


        // ----------------------------------------------------
        // 6. SESSION RECIÉN CREADA
        // ----------------------------------------------------
        //
        // Una Session acaba de ser creada y todavía se
        // encuentra dentro del periodo de gracia para abrir
        // su WebSocket.
        //
        // No la sustituimos todavía.
        //

        if (
            error instanceof
            ExistingSessionError
        ) {

            response.status(409).json({
                error: error.code
            });

            return;
        }


        // ----------------------------------------------------
        // 7. SUSTITUCIÓN DE SESIÓN
        // ----------------------------------------------------
        //
        // Posibles respuestas:
        //
        // SESSION_REPLACEMENT_DENIED
        //
        //     Session A ha pulsado DENY.
        //
        // SESSION_REPLACEMENT_IN_PROGRESS
        //
        //     ya existe otro login esperando una respuesta
        //     de Session A.
        //
        // Ambos son conflictos con el estado actual de la
        // cuenta, por lo que devolvemos HTTP 409.
        //

        if (
            error instanceof
            SessionReplacementError
        ) {

            response.status(409).json({
                error: error.code
            });

            return;
        }


        // ----------------------------------------------------
        // 8. ERROR INESPERADO
        // ----------------------------------------------------

        console.error(
            "Unexpected error logging in user:",
            error
        );


        response.status(500).json({
            error:
                "INTERNAL_SERVER_ERROR"
        });
    }
}


// ============================================================
// ME CONTROLLER
// ============================================================
//
// Gestiona:
//
// GET /me
//
// Esta ruta está protegida por requireAuth.
//
// Cuando llegamos aquí, el middleware ya ha comprobado:
//
// - que existe Authorization Bearer;
// - que el token tiene formato válido;
// - que existe la Session;
// - que no está revocada;
// - que no está expirada.
//
// El middleware deja el contexto autenticado en:
//
// response.locals.auth
//
export async function meController(
    _request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. OBTENER USER AUTENTICADO
    // --------------------------------------------------------

    const user =
        response.locals.auth.user;


    // --------------------------------------------------------
    // 2. ARMARIO
    // --------------------------------------------------------
    //
    // El middleware no carga capsulesJson (el WebSocket
    // no lo necesita). GET /me sí lo añade para Unity.
    //

    const capsules =
        await getCapsulesForUser(
            user.id
        );

    const stats =
        await getStatsForUser(
            user.id
        );


    // --------------------------------------------------------
    // 3. RESPUESTA
    // --------------------------------------------------------

    response.status(200).json({
        user,
        capsules,
        stats
    });
}


// ============================================================
// LOGOUT CONTROLLER
// ============================================================
//
// Gestiona:
//
// POST /auth/logout
//
// Esta ruta también está protegida mediante requireAuth.
//
// El middleware ya ha dejado:
//
// response.locals.auth.sessionId
//
// con la Session concreta correspondiente al Bearer token.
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
        // No eliminamos el User.
        //
        // Únicamente revocamos esta Session concreta.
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
            error:
                "INTERNAL_SERVER_ERROR"
        });
    }
}


export async function forgotPasswordController(
    request: Request,
    response: Response
): Promise<void> {

    const validationResult =
        forgotPasswordSchema.safeParse(
            request.body
        );

    if (!validationResult.success) {

        const errors =
            validationResult.error.issues.map(
                (issue) => ({
                    field:
                        issue.path.join("."),
                    message:
                        issue.message
                })
            );

        response.status(400).json({
            error: "VALIDATION_ERROR",
            details: errors
        });

        return;
    }

    try {

        await requestPasswordReset(
            validationResult.data
        );

        response.status(200).json({
            status: "ok"
        });
    }
    catch (error: unknown) {

        console.error(
            "Unexpected error requesting password reset:",
            error
        );

        response.status(500).json({
            error:
                "INTERNAL_SERVER_ERROR"
        });
    }
}


export async function resetPasswordController(
    request: Request,
    response: Response
): Promise<void> {

    const validationResult =
        resetPasswordSchema.safeParse(
            request.body
        );

    if (!validationResult.success) {

        const errors =
            validationResult.error.issues.map(
                (issue) => ({
                    field:
                        issue.path.join("."),
                    message:
                        issue.message
                })
            );

        response.status(400).json({
            error: "VALIDATION_ERROR",
            details: errors
        });

        return;
    }

    try {

        await resetPasswordWithCode(
            validationResult.data
        );

        response.status(200).json({
            status: "ok"
        });
    }
    catch (error: unknown) {

        if (error instanceof InvalidResetCodeError) {

            response.status(400).json({
                error: "INVALID_RESET_CODE"
            });

            return;
        }

        console.error(
            "Unexpected error resetting password:",
            error
        );

        response.status(500).json({
            error:
                "INTERNAL_SERVER_ERROR"
        });
    }
}
