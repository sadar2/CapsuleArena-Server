// ------------------------------------------------------------
// CapsuleArena Server
// Configuración de la aplicación Express.
// ------------------------------------------------------------

import express from "express";

// Importamos las rutas relacionadas con el estado del servidor.
import { healthRouter } from "./routes/health.routes.js";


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
