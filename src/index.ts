// ------------------------------------------------------------
// CapsuleArena Server
// Punto de entrada principal del backend.
// ------------------------------------------------------------

// Importamos la aplicación Express creada en app.ts.
//
// IMPORTANTE:
//
// Aunque el archivo fuente se llama:
//
//     app.ts
//
// escribimos:
//
//     "./app.js"
//
// porque estamos utilizando NodeNext + módulos ES.
// TypeScript entiende que durante el desarrollo corresponde a app.ts,
// pero el JavaScript compilado terminará realmente como:
//
//     dist/app.js
import { app } from "./app.js";


// ------------------------------------------------------------
// CONFIGURACIÓN DEL SERVIDOR
// ------------------------------------------------------------

// Puerto HTTP de CapsuleArena Server.
const port: number = 3000;

// Escuchar en 0.0.0.0 permite recibir conexiones desde
// otras interfaces de red, incluida la IP de la VM:
//
// http://192.168.1.73:3000
const host: string = "0.0.0.0";


// ------------------------------------------------------------
// ARRANQUE
// ------------------------------------------------------------

// index.ts ya no necesita saber cómo se configura Express,
// qué middleware existen ni qué rutas tiene.
//
// Su responsabilidad es únicamente arrancar la aplicación.
app.listen(port, host, () => {

    console.log(
        `CapsuleArena Server is on fire y escuchando en http://${host}:${port}`
    );
});
