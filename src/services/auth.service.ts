import {
    createHash,
    randomBytes
} from "node:crypto";

import bcrypt from "bcrypt";

import { prisma } from "../lib/prisma.js";

import type {
    LoginInput,
    RegisterInput
} from "../schemas/auth.schemas.js";

import {
    getUserSessionPresence
} from "./session-presence.service.js";

import {
    revokeSessions
} from "./session.service.js";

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
// Para esta fase utilizaremos 10 rondas.
//
const BCRYPT_ROUNDS = 10;


// ------------------------------------------------------------
// CONFIGURACIÓN DE SESIONES
// ------------------------------------------------------------
//
// 32 bytes aleatorios = 256 bits de entropía.
//
// Al convertirlos a hexadecimal obtenemos un token
// de 64 caracteres.
//
const SESSION_TOKEN_BYTES = 32;


// Duración inicial de una sesión.
//
// Para esta Fase 8.1 utilizaremos 7 días.
//
// Más adelante este valor se podrá mover a configuración
// o a una variable dentro de .env.
//
const SESSION_DURATION_DAYS = 7;


// ------------------------------------------------------------
// ERRORES DE REGISTRO
// ------------------------------------------------------------
//
// Permite distinguir los conflictos posibles durante
// el registro:
//
// - email ya utilizado;
// - displayName ya utilizado.
//
// El controller podrá transformar posteriormente estos
// errores en respuestas HTTP 409 Conflict.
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
// ERRORES DE LOGIN
// ------------------------------------------------------------
//
// No diferenciamos públicamente entre:
//
// - email inexistente;
// - contraseña incorrecta.
//
// Ambos casos producirán:
//
// INVALID_CREDENTIALS
//
// Esto evita revelar si una determinada cuenta existe.
//
export class InvalidCredentialsError extends Error {

    constructor() {
        super("INVALID_CREDENTIALS");

        this.name = "InvalidCredentialsError";
    }
}

// ------------------------------------------------------------
// ERROR DE SESIÓN EXISTENTE
// ------------------------------------------------------------
//
// Se utiliza cuando las credenciales son correctas pero
// todavía existe otra Session que no puede ser sustituida
// automáticamente.
//
// Por ahora tenemos dos casos:
//
// SESSION_ALREADY_ACTIVE
//     Existe una Session con WebSocket activo.
//
// SESSION_CONNECTING
//     Existe una Session recién creada que todavía está dentro
//     del periodo de gracia para conectar su WebSocket.
//
// El caso SESSION_ALREADY_ACTIVE será sustituido en el
// siguiente bloque por el challenge WebSocket.
//
export class ExistingSessionError extends Error {

    constructor(
        public readonly code:
            | "SESSION_ALREADY_ACTIVE"
            | "SESSION_CONNECTING"
    ) {
        super(code);

        this.name = "ExistingSessionError";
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
    // input.password contiene temporalmente la contraseña
    // original enviada por el usuario.
    //
    // PostgreSQL nunca recibirá ese valor.
    //
    // bcrypt.hash() genera el hash que almacenaremos en:
    //
    // users.password_hash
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

        // No queremos devolver passwordHash fuera
        // del servicio.
        //
        // Por eso seleccionamos únicamente los datos
        // públicos del usuario.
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


// ------------------------------------------------------------
// LOGIN USER
// ------------------------------------------------------------
//
// Comprueba las credenciales del usuario y, si son correctas,
// crea una nueva Session.
//
// Flujo:
//
// 1. Buscar User por email.
// 2. Comprobar contraseña con bcrypt.
// 3. Generar token aleatorio.
// 4. Generar SHA-256 del token.
// 5. Calcular fecha de expiración.
// 6. Crear Session en PostgreSQL.
// 7. Devolver User público + token real + expiración.
//
export async function loginUser(input: LoginInput) {

    // --------------------------------------------------------
    // 1. BUSCAR USUARIO
    // --------------------------------------------------------
    //
    // Aquí necesitamos recuperar passwordHash porque debemos
    // comprobar la contraseña.
    //
    // Este dato no saldrá del servicio.
    //

    const user = await prisma.user.findUnique({
        where: {
            email: input.email
        },
        select: {
            id: true,
            email: true,
            displayName: true,
            createdAt: true,
            passwordHash: true
        }
    });


    // --------------------------------------------------------
    // 2. USUARIO INEXISTENTE
    // --------------------------------------------------------

    if (!user) {
        throw new InvalidCredentialsError();
    }


    // --------------------------------------------------------
    // 3. COMPROBAR CONTRASEÑA
    // --------------------------------------------------------
    //
    // bcrypt.compare() compara:
    //
    // contraseña enviada por el usuario
    //
    //              VS
    //
    // passwordHash almacenado en PostgreSQL
    //
    // Devuelve true si coinciden.
    //

    const passwordMatches = await bcrypt.compare(
        input.password,
        user.passwordHash
    );


    // --------------------------------------------------------
    // 4. CONTRASEÑA INCORRECTA
    // --------------------------------------------------------

    if (!passwordMatches) {
        throw new InvalidCredentialsError();
    }


    // --------------------------------------------------------
    // 5. GENERAR TOKEN DE SESIÓN
    // --------------------------------------------------------
    //
    // Este es el secreto que recibirá el cliente.
    //
    // randomBytes() utiliza un generador criptográficamente
    // seguro.
    //
    // Lo convertimos a hexadecimal para transportarlo
    // fácilmente mediante HTTP.
    //

    // --------------------------------------------------------
// 5. COMPROBAR SESIONES EXISTENTES
// --------------------------------------------------------
//
// Las credenciales ya son correctas.
//
// Antes de crear una nueva Session debemos comprobar si
// este mismo usuario conserva sesiones válidas anteriores.
//
const sessionPresence =
    await getUserSessionPresence(
        user.id
    );


// --------------------------------------------------------
// 6. LIMPIAR SESIONES ZOMBIE
// --------------------------------------------------------
//
// Una Session zombie:
//
// - todavía es válida según PostgreSQL;
// - pero ya no tiene WebSocket conectado;
// - y ha superado el periodo de gracia.
//
// Conservamos la fila como historial, pero la revocamos.
//
const zombieSessionIds =
    sessionPresence.zombieSessions.map(
        (session) => session.id
    );

await revokeSessions(
    zombieSessionIds
);


// --------------------------------------------------------
// 7. ¿EXISTE UNA SESSION REALMENTE CONECTADA?
// --------------------------------------------------------
//
// Todavía NO hacemos el challenge.
//
// En este paso detenemos el login de forma controlada.
// En 8.2.6 sustituiremos este error por:
//
// Login B
//    ↓
// challenge a Session A
//    ↓
// accept / deny / timeout
//
if (
    sessionPresence.liveSessions.length > 0
) {
    throw new ExistingSessionError(
        "SESSION_ALREADY_ACTIVE"
    );
}


// --------------------------------------------------------
// 8. ¿EXISTE UNA SESSION RECIÉN CREADA?
// --------------------------------------------------------
//
// No la consideramos zombie porque todavía puede estar
// esperando a que su cliente abra el WebSocket.
//
if (
    sessionPresence.connectingSessions.length > 0
) {
    throw new ExistingSessionError(
        "SESSION_CONNECTING"
    );
}

    const token = randomBytes(
        SESSION_TOKEN_BYTES
    ).toString("hex");


    // --------------------------------------------------------
    // 9. GENERAR HASH DEL TOKEN
    // --------------------------------------------------------
    //
    // El token REAL nunca se almacena en PostgreSQL.
    //
    // En la BD guardamos únicamente:
    //
    // SHA-256(token)
    //
    // Más adelante, cuando Unity envíe el token:
    //
    // token recibido
    //      ↓
    // SHA-256
    //      ↓
    // buscar tokenHash en sessions
    //

    const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");


    // --------------------------------------------------------
    // 10. CALCULAR CADUCIDAD
    // --------------------------------------------------------

    const expiresAt = new Date();

    expiresAt.setDate(
        expiresAt.getDate() + SESSION_DURATION_DAYS
    );


    // --------------------------------------------------------
    // 11. CREAR SESSION
    // --------------------------------------------------------
    //
    // Esta operación realiza un INSERT real en:
    //
    // sessions
    //
    // Guardamos:
    //
    // userId
    // tokenHash
    // expiresAt
    //
    // createdAt lo genera automáticamente Prisma/PostgreSQL.
    //
    // lastSeenAt y revokedAt empiezan como NULL.
    //

    const session = await prisma.session.create({
        data: {
            userId: user.id,
            tokenHash,
            expiresAt
        },
        select: {
            expiresAt: true
        }
    });


    // --------------------------------------------------------
    // 12. DEVOLVER LOGIN
    // --------------------------------------------------------
    //
    // El cliente recibe:
    //
    // - información pública del usuario;
    // - token REAL;
    // - fecha de expiración.
    //
    // NO recibe:
    //
    // - passwordHash;
    // - tokenHash.
    //

    return {
        user: {
            id: user.id,
            email: user.email,
            displayName: user.displayName,
            createdAt: user.createdAt
        },
        token,
        expiresAt: session.expiresAt
    };
}


// ------------------------------------------------------------
// LOGOUT SESSION
// ------------------------------------------------------------
//
// Revoca una sesión que actualmente es válida.
//
// No eliminamos físicamente la fila de PostgreSQL.
//
// En su lugar establecemos:
//
// revoked_at = fecha/hora actual
//
// De esta forma:
// - el token deja de ser válido;
// - conservamos el historial de la sesión.
//
export async function logoutSession(
    sessionId: string
): Promise<void> {

    // --------------------------------------------------------
    // REVOCAR SESSION
    // --------------------------------------------------------
    //
    // requireAuth ya ha comprobado previamente que:
    //
    // - la sesión existe;
    // - no está revocada;
    // - no está expirada.
    //
    // Por tanto aquí solo necesitamos actualizar revokedAt.
    //

    await prisma.session.update({
        where: {
            id: sessionId
        },
        data: {
            revokedAt: new Date()
        }
    });
}
