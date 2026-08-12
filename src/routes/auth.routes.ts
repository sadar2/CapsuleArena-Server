import { Router } from "express";

import {
    loginController,
    registerController
} from "../controllers/auth.controller.js";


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
