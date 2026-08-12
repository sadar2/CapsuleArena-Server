import type { Request, Response } from "express";

import { registerSchema } from "../schemas/auth.schemas.js";
import {
    RegisterConflictError,
    registerUser
} from "../services/auth.service.js";


// ------------------------------------------------------------
// REGISTER CONTROLLER
// ------------------------------------------------------------
//
// Este controller gestionará:
//
// POST /auth/register
//
// Su responsabilidad es trabajar con HTTP:
//
// 1. Leer request.body.
// 2. Validarlo.
// 3. Llamar al servicio.
// 4. Convertir el resultado en una respuesta HTTP.
//
// NO contiene SQL.
// NO utiliza Prisma directamente.
// NO genera hashes directamente.
//
export async function registerController(
    request: Request,
    response: Response
): Promise<void> {

    // --------------------------------------------------------
    // 1. VALIDAR EL BODY
    // --------------------------------------------------------
    //
    // request.body contiene el JSON enviado por el cliente.
    //
    // Ejemplo:
    //
    // {
    //     "email": "player@example.com",
    //     "password": "Capsule123!",
    //     "displayName": "PlayerOne"
    // }
    //
    const validationResult = registerSchema.safeParse(
        request.body
    );


    // --------------------------------------------------------
    // 2. DATOS INVÁLIDOS
    // --------------------------------------------------------

    if (!validationResult.success) {

        // Transformamos los errores internos de Zod en una
        // respuesta sencilla que luego podrá entender Unity.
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
    // 3. REGISTRO
    // --------------------------------------------------------

    try {

        // validationResult.data ya contiene los datos:
        //
        // - validados;
        // - email normalizado;
        // - displayName con trim aplicado.
        //
        const user = await registerUser(
            validationResult.data
        );


        // ----------------------------------------------------
        // 4. REGISTRO CORRECTO
        // ----------------------------------------------------
        //
        // HTTP 201 = recurso creado correctamente.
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
        //
        // El servicio ya sabe distinguir:
        //
        // EMAIL_ALREADY_EXISTS
        // DISPLAY_NAME_ALREADY_EXISTS
        //
        // HTTP 409 representa un conflicto con el estado
        // actual del recurso.
        //
        if (error instanceof RegisterConflictError) {

            response.status(409).json({
                error: error.code
            });

            return;
        }


        // ----------------------------------------------------
        // 6. ERROR INESPERADO
        // ----------------------------------------------------
        //
        // No enviamos detalles internos al cliente.
        // Sí los mostramos en el terminal del servidor para
        // poder diagnosticar el problema.
        //
        console.error(
            "Unexpected error registering user:",
            error
        );

        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}
