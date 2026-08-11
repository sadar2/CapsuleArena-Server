// ------------------------------------------------------------
// CapsuleArena Server
// Punto de entrada principal del backend.
// ------------------------------------------------------------

// Importamos Express.
//
// "import" cumple una función parecida a "using" en C#:
// nos permite utilizar código definido en otra librería.
//
// En este caso, "express" es la librería que instalamos con npm.
import express from "express";


// ------------------------------------------------------------
// CONFIGURACIÓN GENERAL
// ------------------------------------------------------------

// Creamos la aplicación Express.
//
// express() devuelve un objeto que representa nuestro servidor web.
// A través de "app" configuraremos rutas HTTP, middleware, etc.
//
// Conceptualmente:
// app = aplicación/backend HTTP de CapsuleArena.
const app = express();


// Puerto en el que escuchará nuestra API.
//
// Más adelante podremos obtenerlo desde variables de entorno,
// pero para esta primera prueba utilizaremos el puerto 3000.
const port: number = 3000;


// Dirección en la que escuchará el servidor.
//
// "0.0.0.0" significa que Node aceptará conexiones procedentes
// de cualquiera de las interfaces de red de la máquina.
//
// Esto será importante porque Unity se ejecutará en Windows
// y accederá a esta VM mediante:
//
// http://192.168.1.73:3000
const host: string = "0.0.0.0";


// ------------------------------------------------------------
// MIDDLEWARE
// ------------------------------------------------------------

// Express puede recibir cuerpos de peticiones en formato JSON.
//
// Este middleware analiza automáticamente ese JSON y lo transforma
// en un objeto que podremos utilizar desde TypeScript.
//
// Será necesario cuando implementemos, por ejemplo:
//
// POST /auth/login
// POST /auth/register
app.use(express.json());


// ------------------------------------------------------------
// ENDPOINTS
// ------------------------------------------------------------

// Creamos nuestro primer endpoint:
//
// GET /health
//
// "GET" es un método HTTP utilizado normalmente para consultar datos.
//
// Cuando alguien solicite:
//
// http://servidor:3000/health
//
// Express ejecutará la función que aparece a continuación.
//
// La sintaxis:
//
// (_request, response) => { ... }
//
// define una "arrow function" o función flecha.
// Es otra forma de escribir una función en JavaScript/TypeScript.
//
// "_request" representa la petición recibida.
// No la utilizamos todavía; el guion bajo indica precisamente
// que sabemos que existe pero no necesitamos usarla.
//
// "response" representa la respuesta que enviaremos al cliente.
app.get("/health", (_request, response) => {

    // Enviamos una respuesta HTTP 200.
    //
    // 200 significa que la petición se ha procesado correctamente.
    //
    // json(...) convierte automáticamente este objeto TypeScript/
    // JavaScript en una respuesta JSON.
    response.status(200).json({
        status: "ok",
        service: "CapsuleArena Server"
    });
});


// ------------------------------------------------------------
// ARRANQUE DEL SERVIDOR
// ------------------------------------------------------------

// app.listen(...) pone realmente en marcha el servidor HTTP.
//
// Hasta ahora nuestro programa anterior solo escribía un mensaje.
// A partir de esta línea Node quedará esperando peticiones HTTP.
//
// Parámetros:
//   port -> puerto 3000
//   host -> 0.0.0.0
//   () => { ... } -> función que se ejecutará cuando el servidor
//                    haya arrancado correctamente.
app.listen(port, host, () => {

    console.log(
        `[DEV] CapsuleArena Server is on fire y escuchando en http://${host}:${port}`
    );
});
