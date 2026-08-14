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

import {
    requestSessionChallenge,
    SessionChallengeAlreadyPendingError,
    SessionChallengeUnavailableError
} from "./session-challenge.service.js";

import {
    disconnectReplacedSession
} from "../websocket/ws.registry.js";

import {
    normalizeCapsules
} from "../lib/capsules.js";


// ============================================================
// CONFIGURACIÓN DE BCRYPT
// ============================================================
//
// bcrypt utiliza un "cost factor" o número de rondas.
//
// Cuantas más rondas:
// - más costoso resulta generar el hash;
// - más costoso resulta probar contraseñas por fuerza bruta.
//
// Para CapsuleArena utilizamos 10 rondas.
//
const BCRYPT_ROUNDS = 10;


// ============================================================
// CONFIGURACIÓN DE SESIONES
// ============================================================
//
// 32 bytes aleatorios = 256 bits de entropía.
//
// Al convertirlos a hexadecimal obtenemos un token
// de 64 caracteres.
//
const SESSION_TOKEN_BYTES = 32;


// ------------------------------------------------------------
// DURACIÓN DE LA SESSION
// ------------------------------------------------------------
//
// Una Session válida puede reutilizarse durante 7 días.
//
// Esto permite que el jugador pueda volver a abrir
// CapsuleArena sin introducir email y contraseña cada vez.
//
// IMPORTANTE:
//
// Esta duración NO determina cuándo una Session se considera
// zombie.
//
// La detección de sesiones zombie depende de:
//
// - presencia del WebSocket;
// - periodo de gracia CONNECTING;
// - heartbeat ping/pong.
//
// Por tanto:
//
// expiresAt = 7 días
//
// NO significa:
//
// "esperar 7 días para detectar un zombie".
//
// Las sesiones zombie se detectan mucho antes mediante
// session-presence.service.ts.
//
const SESSION_DURATION_DAYS = 7;


// ============================================================
// ERRORES DE REGISTRO
// ============================================================
//
// Permite distinguir los conflictos posibles:
//
// EMAIL_ALREADY_EXISTS
//
// DISPLAY_NAME_ALREADY_EXISTS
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


// ============================================================
// ERROR DE CREDENCIALES
// ============================================================
//
// No diferenciamos públicamente entre:
//
// - email inexistente;
// - contraseña incorrecta.
//
// Ambos producen:
//
// INVALID_CREDENTIALS
//
// Esto evita revelar si una cuenta concreta existe.
//
export class InvalidCredentialsError extends Error {

    constructor() {

        super(
            "INVALID_CREDENTIALS"
        );

        this.name =
            "InvalidCredentialsError";
    }
}


// ============================================================
// ERROR DE SESSION CONNECTING
// ============================================================
//
// Después de crear una Session existe un pequeño periodo
// de gracia para que el cliente pueda abrir y autenticar
// su WebSocket.
//
// Durante ese intervalo otro login no debe considerar
// todavía esa Session como zombie.
//
export class ExistingSessionError extends Error {

    constructor(
        public readonly code:
            | "SESSION_CONNECTING"
    ) {

        super(code);

        this.name =
            "ExistingSessionError";
    }
}


// ============================================================
// ERRORES DE SUSTITUCIÓN DE SESIÓN
// ============================================================
//
// Se producen cuando ya existe una Session LIVE y otro
// cliente intenta iniciar sesión con la misma cuenta.
//
// Casos:
//
// SESSION_REPLACEMENT_DENIED
//     El cliente A rechaza el nuevo login.
//
// SESSION_REPLACEMENT_TIMEOUT
//     A sigue conectado pero no responde al challenge
//     dentro de los 20 segundos.
//
// SESSION_REPLACEMENT_IN_PROGRESS
//     Ya existe otro login esperando una respuesta de A.
//
export class SessionReplacementError extends Error {

    constructor(
        public readonly code:
            | "SESSION_REPLACEMENT_DENIED"
            | "SESSION_REPLACEMENT_TIMEOUT"
            | "SESSION_REPLACEMENT_IN_PROGRESS"
    ) {

        super(code);

        this.name =
            "SessionReplacementError";
    }
}


// ============================================================
// REGISTER USER
// ============================================================
//
// Recibe unos datos que ya han sido validados mediante Zod.
//
// Flujo:
//
// 1. Comprobar email.
// 2. Comprobar displayName.
// 3. Generar hash bcrypt.
// 4. Crear User.
// 5. Devolver únicamente datos públicos.
//
// El armario de cápsulas NO necesita inicializarse aquí
// explícitamente porque Prisma/PostgreSQL tiene definido
// el valor por defecto de capsulesJson.
//
export async function registerUser(
    input: RegisterInput
) {

    // --------------------------------------------------------
    // 1. COMPROBAR EMAIL
    // --------------------------------------------------------

    const existingEmail =
        await prisma.user.findUnique({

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

    const existingDisplayName =
        await prisma.user.findUnique({

            where: {
                displayName:
                    input.displayName
            }
        });


    if (existingDisplayName) {

        throw new RegisterConflictError(
            "DISPLAY_NAME_ALREADY_EXISTS"
        );
    }


    // --------------------------------------------------------
    // 3. HASH DE CONTRASEÑA
    // --------------------------------------------------------
    //
    // PostgreSQL nunca recibe la contraseña original.
    //
    // bcrypt genera el hash que almacenamos en:
    //
    // users.password_hash
    //

    const passwordHash =
        await bcrypt.hash(
            input.password,
            BCRYPT_ROUNDS
        );


    // --------------------------------------------------------
    // 4. CREAR USUARIO
    // --------------------------------------------------------

    const user =
        await prisma.user.create({

            data: {

                email:
                    input.email,

                passwordHash,

                displayName:
                    input.displayName
            },

            select: {

                id: true,

                email: true,

                displayName: true,

                createdAt: true
            }
        });


    // --------------------------------------------------------
    // 5. RESULTADO
    // --------------------------------------------------------

    return user;
}


// ============================================================
// LOGIN USER
// ============================================================
//
// Flujo completo:
//
// credenciales
//      ↓
// comprobar User + bcrypt
//      ↓
// consultar presencia de sesiones
//      ↓
// revocar zombies
//      ↓
// CONNECTING → bloquear
//      ↓
// LIVE → session challenge
//      ↓
// accept / deny / timeout / disconnected
//      ↓
// crear nueva Session
//      ↓
// devolver:
// User + token + expiresAt + capsules
//
export async function loginUser(
    input: LoginInput
) {

    // --------------------------------------------------------
    // 1. BUSCAR USUARIO
    // --------------------------------------------------------
    //
    // passwordHash solamente se recupera internamente
    // para comprobar la contraseña.
    //
    // capsulesJson se recupera porque Unity necesita recibir
    // también el armario asociado a la cuenta.
    //

    const user =
        await prisma.user.findUnique({

            where: {
                email:
                    input.email
            },

            select: {

                id: true,

                email: true,

                displayName: true,

                createdAt: true,

                passwordHash: true,

                capsulesJson: true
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

    const passwordMatches =
        await bcrypt.compare(
            input.password,
            user.passwordHash
        );


    if (!passwordMatches) {

        throw new InvalidCredentialsError();
    }


    // --------------------------------------------------------
    // 4. CONSULTAR SESIONES DEL USUARIO
    // --------------------------------------------------------
    //
    // A partir de las Sessions válidas almacenadas en BD
    // y de los WebSockets registrados en memoria obtenemos:
    //
    // liveSessions
    //
    // connectingSessions
    //
    // zombieSessions
    //

    const sessionPresence =
        await getUserSessionPresence(
            user.id
        );


    // --------------------------------------------------------
    // 5. REVOCAR ZOMBIES
    // --------------------------------------------------------
    //
    // Una zombie todavía puede estar dentro de expiresAt,
    // pero ya no tiene WebSocket y ha superado la gracia
    // CONNECTING.
    //
    // Conservamos la fila como historial y establecemos
    // revokedAt.
    //

    const zombieSessionIds =
        sessionPresence
            .zombieSessions
            .map(
                (session) =>
                    session.id
            );


    if (
        zombieSessionIds.length > 0
    ) {

        await revokeSessions(
            zombieSessionIds
        );
    }


    // --------------------------------------------------------
    // 6. SESSION CONNECTING
    // --------------------------------------------------------
    //
    // Una Session recién creada todavía dispone de unos
    // segundos para abrir su WebSocket.
    //
    // No podemos sustituirla automáticamente porque podría
    // tratarse simplemente de la carrera normal:
    //
    // POST /auth/login
    //       ↓
    // HTTP 200
    //       ↓
    // Unity abre WebSocket
    //

    if (
        sessionPresence
            .connectingSessions
            .length > 0
    ) {

        throw new ExistingSessionError(
            "SESSION_CONNECTING"
        );
    }


    // --------------------------------------------------------
    // 7. SESSION LIVE
    // --------------------------------------------------------
    //
    // Si existe una Session realmente conectada por
    // WebSocket debemos preguntarle si permite el nuevo login.
    //
    // Actualmente CapsuleArena mantiene una única sesión
    // efectiva por usuario, por lo que utilizamos la primera
    // Session LIVE.
    //

    const liveSession =
        sessionPresence
            .liveSessions[0];


    if (liveSession) {

        try {

            // ------------------------------------------------
            // ENVIAR CHALLENGE
            // ------------------------------------------------
            //
            // Esta Promise queda esperando hasta recibir:
            //
            // accept
            // deny
            // timeout
            // disconnected
            //

            const challengeResult =
                await requestSessionChallenge(
                    liveSession.id
                );


            // ------------------------------------------------
            // DENY
            // ------------------------------------------------
            //
            // A conserva su Session.
            //
            // El nuevo login B recibe HTTP 409.
            //

            if (
                challengeResult ===
                "deny"
            ) {

                throw new SessionReplacementError(
                    "SESSION_REPLACEMENT_DENIED"
                );
            }


            // ------------------------------------------------
            // TIMEOUT
            // ------------------------------------------------
            //
            // A sigue teniendo WebSocket activo pero no ha
            // contestado dentro del tiempo permitido.
            //
            // Conservamos A.
            //

            if (
                challengeResult ===
                "timeout"
            ) {

                throw new SessionReplacementError(
                    "SESSION_REPLACEMENT_TIMEOUT"
                );
            }


            // ------------------------------------------------
            // DISCONNECTED
            // ------------------------------------------------
            //
            // A ha desaparecido mientras B estaba esperando.
            //
            // La Session antigua deja de ser válida y B
            // puede continuar.
            //

            if (
                challengeResult ===
                "disconnected"
            ) {

                await revokeSessions([
                    liveSession.id
                ]);
            }


            // ------------------------------------------------
            // ACCEPT
            // ------------------------------------------------
            //
            // A permite expresamente que B entre.
            //
            // Orden:
            //
            // 1. revocar Session A;
            // 2. avisar mediante session_replaced;
            // 3. cerrar WebSocket A;
            // 4. continuar creando Session B.
            //

            if (
                challengeResult ===
                "accept"
            ) {

                await revokeSessions([
                    liveSession.id
                ]);


                disconnectReplacedSession(
                    liveSession.id
                );
            }
        }
        catch (error) {

            // ------------------------------------------------
            // ERROR DE NEGOCIO YA RESUELTO
            // ------------------------------------------------
            //
            // Si nosotros mismos hemos generado DENIED o
            // TIMEOUT debemos propagarlo al controller.
            //

            if (
                error instanceof
                SessionReplacementError
            ) {

                throw error;
            }


            // ------------------------------------------------
            // YA EXISTE UN CHALLENGE
            // ------------------------------------------------
            //
            // Ejemplo:
            //
            // B ya espera respuesta de A.
            //
            // C intenta iniciar sesión.
            //
            // C recibe:
            //
            // SESSION_REPLACEMENT_IN_PROGRESS
            //

            if (
                error instanceof
                SessionChallengeAlreadyPendingError
            ) {

                throw new SessionReplacementError(
                    "SESSION_REPLACEMENT_IN_PROGRESS"
                );
            }


            // ------------------------------------------------
            // WEBSOCKET YA NO DISPONIBLE
            // ------------------------------------------------
            //
            // Existe una pequeña carrera posible:
            //
            // getUserSessionPresence()
            //      ↓
            // A parece LIVE
            //      ↓
            // A se desconecta
            //      ↓
            // intentamos enviar challenge
            //
            // En ese caso la Session A se trata como zombie:
            //
            // revocar A
            //      ↓
            // permitir B
            //

            if (
                error instanceof
                SessionChallengeUnavailableError
            ) {

                await revokeSessions([
                    liveSession.id
                ]);
            }
            else {

                // Cualquier error desconocido debe propagarse.
                //
                // No debemos convertir errores inesperados
                // automáticamente en una sustitución válida.

                throw error;
            }
        }
    }


    // --------------------------------------------------------
    // 8. GENERAR TOKEN
    // --------------------------------------------------------
    //
    // 32 bytes aleatorios.
    //
    // El cliente recibe el token REAL.
    //
    // PostgreSQL nunca lo almacena directamente.
    //

    const token =
        randomBytes(
            SESSION_TOKEN_BYTES
        ).toString(
            "hex"
        );


    // --------------------------------------------------------
    // 9. HASH DEL TOKEN
    // --------------------------------------------------------

    const tokenHash =
        createHash(
            "sha256"
        )
            .update(token)
            .digest("hex");


    // --------------------------------------------------------
    // 10. CALCULAR CADUCIDAD
    // --------------------------------------------------------
    //
    // IMPORTANTE:
    //
    // Volvemos a nuestra política original:
    //
    // 7 días.
    //

    const expiresAt =
        new Date();


    expiresAt.setDate(
        expiresAt.getDate() +
        SESSION_DURATION_DAYS
    );


    // --------------------------------------------------------
    // 11. CREAR SESSION
    // --------------------------------------------------------

    const session =
        await prisma.session.create({

            data: {

                userId:
                    user.id,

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
    // Unity recibe:
    //
    // user
    // token
    // expiresAt
    // capsules
    //
    // normalizeCapsules() garantiza que el JSON almacenado
    // se transforme al formato esperado por CapsuleArena.
    //

    return {

        user: {

            id:
                user.id,

            email:
                user.email,

            displayName:
                user.displayName,

            createdAt:
                user.createdAt
        },


        token,


        expiresAt:
            session.expiresAt,


        capsules:
            normalizeCapsules(
                user.capsulesJson
            )
    };
}


// ============================================================
// LOGOUT SESSION
// ============================================================
//
// Logout NO elimina físicamente la fila.
//
// Establece:
//
// revokedAt = fecha actual
//
// Esto conserva el historial y hace que el token deje
// inmediatamente de ser válido.
//
export async function logoutSession(
    sessionId: string
): Promise<void> {

    await prisma.session.update({

        where: {

            id:
                sessionId
        },

        data: {

            revokedAt:
                new Date()
        }
    });
}
