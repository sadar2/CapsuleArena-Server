import { Router } from "express";

import { registerController } from "../controllers/auth.controller.js";


// ------------------------------------------------------------
// AUTH ROUTER
// ------------------------------------------------------------
//
// Agrupa las rutas relacionadas con autenticación.
//
// Más adelante aquí tendremos también:
//
// POST /auth/login
// POST /auth/logout
//
export const authRouter = Router();


// ------------------------------------------------------------
// REGISTER
// ------------------------------------------------------------
//
// POST /auth/register
//
// La ruta NO contiene la lógica del registro.
// Simplemente indica qué controller debe ejecutarse.
//
authRouter.post(
    "/auth/register",
    registerController
);
