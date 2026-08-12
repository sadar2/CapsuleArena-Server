import bcrypt from "bcrypt";

import { prisma } from "../lib/prisma.js";
import type { RegisterInput } from "../schemas/auth.schemas.js";


// ------------------------------------------------------------
// CONFIGURACIÓN DE BCRYPT
// ------------------------------------------------------------
//
// bcrypt utiliza un "cost factor" o número de rondas.
//
// Cuantas más rondas:
// - más costoso resulta generar el hash;
// - más costoso resulta probar contraseñas por fuerza bruta.
//
// Para empezar utilizaremos 10, que además coincide con el
// valor habitual utilizado en los ejemplos de bcrypt.
//
const BCRYPT_ROUNDS = 10;


// ------------------------------------------------------------
// ERRORES DE REGISTRO
// ------------------------------------------------------------
//
// Creamos errores específicos de nuestra aplicación.
//
// Esto permitirá que más adelante el controller pueda distinguir:
//
// EMAIL_ALREADY_EXISTS
// DISPLAY_NAME_ALREADY_EXISTS
//
// y devolver al cliente HTTP un error adecuado, por ejemplo 409.
//
export class RegisterConflictError extends Error {

    constructor(
        public readonly code:
            | "EMAIL_ALREADY_EXISTS"
            | "DISPLAY_NAME_ALREADY_EXISTS"
    ) {
        super(code);

        this.name = "RegisterConflictError";
    }
}


// ------------------------------------------------------------
// REGISTER USER
// ------------------------------------------------------------
//
// Recibe datos que YA han sido validados por registerSchema.
//
// Flujo:
//
// 1. Comprobar email.
// 2. Comprobar displayName.
// 3. Generar hash bcrypt.
// 4. Crear User mediante Prisma.
// 5. Devolver únicamente datos públicos.
//
export async function registerUser(input: RegisterInput) {

    // --------------------------------------------------------
    // 1. COMPROBAR EMAIL
    // --------------------------------------------------------

    const existingEmail = await prisma.user.findUnique({
        where: {
            email: input.email
        }
    });

    if (existingEmail) {
        throw new RegisterConflictError(
            "EMAIL_ALREADY_EXISTS"
        );
    }


    // --------------------------------------------------------
    // 2. COMPROBAR DISPLAY NAME
    // --------------------------------------------------------

    const existingDisplayName = await prisma.user.findUnique({
        where: {
            displayName: input.displayName
        }
    });

    if (existingDisplayName) {
        throw new RegisterConflictError(
            "DISPLAY_NAME_ALREADY_EXISTS"
        );
    }


    // --------------------------------------------------------
    // 3. HASH DE LA CONTRASEÑA
    // --------------------------------------------------------
    //
    // input.password contiene temporalmente la contraseña real.
    //
    // PostgreSQL NO recibirá nunca ese valor.
    //
    // bcrypt.hash() devuelve algo parecido a:
    //
    // $2b$10$...
    //
    // Ese valor será lo que almacenaremos en password_hash.
    //

    const passwordHash = await bcrypt.hash(
        input.password,
        BCRYPT_ROUNDS
    );


    // --------------------------------------------------------
    // 4. CREAR EL USUARIO
    // --------------------------------------------------------

    const user = await prisma.user.create({
        data: {
            email: input.email,
            passwordHash,
            displayName: input.displayName
        },

        // No queremos devolver passwordHash fuera del servicio.
        //
        // Con select elegimos únicamente los campos públicos
        // que necesitamos.
        select: {
            id: true,
            email: true,
            displayName: true,
            createdAt: true
        }
    });


    // --------------------------------------------------------
    // 5. DEVOLVER RESULTADO
    // --------------------------------------------------------

    return user;
}
