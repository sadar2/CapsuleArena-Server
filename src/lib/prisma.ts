// Carga las variables definidas en el archivo .env.
//
// Esto hace que podamos acceder, por ejemplo, a:
//
// process.env.DATABASE_URL
//
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";


// ------------------------------------------------------------
// DATABASE_URL
// ------------------------------------------------------------
//
// Obtenemos la cadena de conexión a PostgreSQL.
//
// En nuestro entorno actual será:
//
// postgresql://capsulearena:1234@127.0.0.1:5432/capsulearena
//
// No escribimos esa URL directamente en el código.
// Siempre se obtiene desde .env.
//
const connectionString = process.env.DATABASE_URL;


// Si la variable no existe, detenemos inmediatamente la
// aplicación con un error claro.
//
// Esto es preferible a dejar que Prisma falle más adelante
// con un mensaje menos evidente.
//
if (!connectionString) {
    throw new Error(
        "DATABASE_URL is not defined. Check the .env configuration."
    );
}


// ------------------------------------------------------------
// POSTGRESQL ADAPTER
// ------------------------------------------------------------
//
// Prisma 7 utiliza un driver adapter para conectarse
// realmente a PostgreSQL.
//
// PrismaPg actúa como puente:
//
// Prisma Client
//      ↓
// PrismaPg
//      ↓
// pg (driver PostgreSQL)
//      ↓
// PostgreSQL
//
const adapter = new PrismaPg({
    connectionString
});


// ------------------------------------------------------------
// PRISMA CLIENT
// ------------------------------------------------------------
//
// Creamos UNA instancia compartida para toda la aplicación.
//
// Conceptualmente puedes pensar en esto como un servicio
// singleton en C#:
//
// DatabaseService.Instance
//
// Los controllers y services importarán este mismo objeto
// en lugar de crear una conexión nueva cada vez.
//
export const prisma = new PrismaClient({
    adapter
});
