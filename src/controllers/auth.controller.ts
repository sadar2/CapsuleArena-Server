import type { Request, Response } from "express";

import {
    loginSchema,
    registerSchema
} from "../schemas/auth.schemas.js";

import {
    InvalidCredentialsError,
    loginUser,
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
        // 6. ERROR INESPERADO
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
