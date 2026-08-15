// ------------------------------------------------------------
// CapsuleArena Server
// Configuración de la aplicación Express.
// ------------------------------------------------------------

import express from "express";

// Importamos las rutas relacionadas con el estado del servidor.
import { healthRouter } from "./routes/health.routes.js";

// Importamos las rutas relacionadas con autenticación.
import { authRouter } from "./routes/auth.routes.js";
import { roomRouter } from "./routes/room.routes.js";
import { matchRouter } from "./routes/match.routes.js";

// ------------------------------------------------------------
// APLICACIÓN EXPRESS
// ------------------------------------------------------------

export const app = express();


// ------------------------------------------------------------
// MIDDLEWARE
// ------------------------------------------------------------

// Permite recibir cuerpos de peticiones en formato JSON.
app.use(express.json());


// ------------------------------------------------------------
// ROUTES
// ------------------------------------------------------------

// Registramos en Express las rutas definidas en healthRouter.
//
// El router contiene actualmente:
//
// GET /health
app.use(healthRouter);

// Registramos las rutas de autenticación.
//
// Actualmente contiene:
//
// POST /auth/register
app.use(authRouter);
app.use(roomRouter);
app.use(matchRouter);
