import { Router } from "express";

import {
    forgotPasswordController,
    loginController,
    logoutController,
    meController,
    registerController,
    resetPasswordController
} from "../controllers/auth.controller.js";

import {
    updateProfileController
} from "../controllers/profile.controller.js";

import { requireAuth } from "../middleware/auth.middleware.js";

// ------------------------------------------------------------
// AUTH ROUTER
// ------------------------------------------------------------
//
// Agrupa todas las rutas relacionadas con autenticación.
//
// Actualmente:
//
// POST /auth/register
// POST /auth/login
//
// Más adelante:
//
// POST /auth/logout
//
export const authRouter = Router();


// ------------------------------------------------------------
// REGISTER
// ------------------------------------------------------------
//
// POST /auth/register
//
authRouter.post(
    "/auth/register",
    registerController
);


// ------------------------------------------------------------
// LOGIN
// ------------------------------------------------------------
//
// POST /auth/login
//
authRouter.post(
    "/auth/login",
    loginController
);

authRouter.post(
    "/auth/forgot-password",
    forgotPasswordController
);

authRouter.post(
    "/auth/reset-password",
    resetPasswordController
);

// ------------------------------------------------------------
// ME
// ------------------------------------------------------------
//
// GET /me
//
// requireAuth se ejecuta ANTES que meController.
//
// Si la autenticación falla:
// requireAuth devuelve 401 y meController no se ejecuta.
//
// Si la autenticación es correcta:
// requireAuth llama a next() y Express continúa.
//
authRouter.get(
    "/me",
    requireAuth,
    meController
);

// ------------------------------------------------------------
// PROFILE
// ------------------------------------------------------------
//
// PUT /me/profile
//
// Actualiza displayName y/o el armario (4 cápsulas + slot activo).
//
authRouter.put(
    "/me/profile",
    requireAuth,
    updateProfileController
);

// ------------------------------------------------------------
// LOGOUT
// ------------------------------------------------------------
//
// POST /auth/logout
//
// Igual que GET /me, esta ruta necesita autenticación.
//
// requireAuth:
// 1. valida el token;
// 2. localiza la Session;
// 3. coloca sessionId en response.locals.auth;
//
// después se ejecuta logoutController.
//
authRouter.post(
    "/auth/logout",
    requireAuth,
    logoutController
);
