// ------------------------------------------------------------
// CapsuleArena Server
// Rutas relacionadas con el estado del servidor.
// ------------------------------------------------------------

// Router es una herramienta de Express que permite agrupar
// endpoints relacionados.
//
// En lugar de definir todas las rutas directamente en app.ts,
// podemos separarlas por funcionalidad.
import { Router } from "express";


// Creamos un router específico para las rutas de health.
export const healthRouter = Router();


// ------------------------------------------------------------
// GET /health
// ------------------------------------------------------------

// Esta ruta responde a una petición GET.
//
// De momento únicamente sirve para comprobar que la API
// está levantada y puede responder correctamente.
healthRouter.get("/health", (_request, response) => {

    response.status(200).json({
        status: "ok",
        service: "CapsuleArena Server"
    });
});
