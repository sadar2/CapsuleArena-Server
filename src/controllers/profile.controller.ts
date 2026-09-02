import type {
    Request,
    Response
} from "express";

import { RegisterConflictError } from "../services/auth.service.js";

import {
    updateUserProfile
} from "../services/profile.service.js";

import {
    updateProfileSchema
} from "../schemas/profile.schemas.js";


// ============================================================
// UPDATE PROFILE CONTROLLER
// ============================================================
//
// PUT /me/profile
//
// Protegido por requireAuth.
//
export async function updateProfileController(
    request: Request,
    response: Response
): Promise<void> {

    const validationResult =
        updateProfileSchema.safeParse(
            request.body
        );

    if (!validationResult.success) {

        const errors =
            validationResult.error.issues.map(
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

    const userId =
        response.locals.auth.user.id as string;

    try {

        const result = await updateUserProfile(
            userId,
            validationResult.data
        );

        response.status(200).json(result);
        return;
    }
    catch (error) {

        if (error instanceof RegisterConflictError) {

            response.status(409).json({
                error: error.code
            });

            return;
        }

        console.error(
            "Unexpected error updating profile:",
            error
        );

        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}
