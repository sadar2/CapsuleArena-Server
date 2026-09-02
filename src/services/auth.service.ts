import {
    createHash,
    randomBytes
} from "node:crypto";

import bcrypt from "bcrypt";

import { prisma } from "../lib/prisma.js";

import type {
    ForgotPasswordInput,
    LoginInput,
    RegisterInput,
    ResetPasswordInput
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


// Duración de una Session: 7 días.
//
const SESSION_DURATION_MINUTES = 7 * 24 * 60;

// Código mock de recuperación (Fase 9.3). SMTP queda fuera de esta fase.
const MOCK_PASSWORD_RESET_CODE =
    process.env.MOCK_PASSWORD_RESET_CODE ?? "1983";


// ============================================================
// ERRORES DE REGISTRO
// ============================================================

// ------------------------------------------------------------
// REGISTER CONFLICT ERROR
// ------------------------------------------------------------
//
// Permite distinguir:
//
// - email ya utilizado;
// - displayName ya utilizado.
//
// El controller traducirá estos errores a:
//
// HTTP 409 Conflict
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
// ERRORES DE LOGIN
// ============================================================

// ------------------------------------------------------------
// INVALID CREDENTIALS ERROR
// ------------------------------------------------------------
//
// No diferenciamos públicamente entre:
//
// - email inexistente;
// - contraseña incorrecta.
//
// Ambos casos producen:
//
// INVALID_CREDENTIALS
//
// Esto evita revelar si una cuenta concreta existe.
//
export class InvalidCredentialsError extends Error {

    constructor() {
        super("INVALID_CREDENTIALS");

        this.name = "InvalidCredentialsError";
    }
}


// ------------------------------------------------------------
// EXISTING SESSION ERROR
// ------------------------------------------------------------
//
// Se utiliza cuando existe una Session recién creada que
// todavía está dentro del periodo de gracia para abrir su
// WebSocket.
//
// No podemos tratarla todavía como zombie.
//
// Tampoco lanzamos todavía un challenge porque esa Session
// todavía podría estar completando su proceso normal:
//
// POST /auth/login
//        ↓
// Session creada
//        ↓
// cliente recibe token
//        ↓
// cliente abre WebSocket
//
export class ExistingSessionError extends Error {

    constructor(
        public readonly code:
            "SESSION_CONNECTING"
    ) {
        super(code);

        this.name = "ExistingSessionError";
    }
}


// ------------------------------------------------------------
// SESSION REPLACEMENT ERROR
// ------------------------------------------------------------
//
// Las credenciales del nuevo login B son correctas,
// pero no se puede completar la sustitución de Session A.
//
// Casos:
//
// SESSION_REPLACEMENT_DENIED
//
//     Session A ha rechazado expresamente que B la sustituya.
//
// SESSION_REPLACEMENT_IN_PROGRESS
//
//     Ya existe otro challenge pendiente contra Session A.
//
// ------------------------------------------------------------
// SESSION REPLACEMENT ERROR
// ------------------------------------------------------------
//
// Las credenciales del nuevo login B son correctas,
// pero no se puede completar la sustitución de Session A.
//
// Casos:
//
// SESSION_REPLACEMENT_DENIED
//     A ha rechazado expresamente la sustitución.
//
// SESSION_REPLACEMENT_TIMEOUT
//     A continúa conectada pero no ha respondido
//     dentro de los 20 segundos disponibles.
//
// SESSION_REPLACEMENT_IN_PROGRESS
//     Ya existe otro challenge pendiente contra A.
//
export class InvalidResetCodeError extends Error {

    constructor() {
        super("INVALID_RESET_CODE");

        this.name = "InvalidResetCodeError";
    }
}


export class SessionReplacementError extends Error {

    constructor(
        public readonly code:
            | "SESSION_REPLACEMENT_DENIED"
            | "SESSION_REPLACEMENT_TIMEOUT"
            | "SESSION_REPLACEMENT_IN_PROGRESS"
    ) {
        super(code);

        this.name = "SessionReplacementError";
    }
}


// ============================================================
// REGISTER USER
// ============================================================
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
        await prisma.profile.findUnique({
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
    // La contraseña original nunca se almacena.
    //
    // PostgreSQL recibirá solamente el hash generado por
    // bcrypt.
    //

    const passwordHash =
        await bcrypt.hash(
            input.password,
            BCRYPT_ROUNDS
        );


    // --------------------------------------------------------
    // 4. CREAR USER + PROFILE + PERSONAL DATA
    // --------------------------------------------------------

    const user =
        await prisma.user.create({

            data: {
                email: input.email,
                passwordHash,
                profile: {
                    create: {
                        displayName: input.displayName
                    }
                },
                personalData: {
                    create: {
                        phone: input.phone,
                        birthDate: new Date(`${input.birthDate}T00:00:00.000Z`),
                        countryCode: input.countryCode,
                        continent: input.continent
                    }
                }
            },

            // No permitimos que passwordHash salga del
            // servicio.
            select: {
                id: true,
                email: true,
                createdAt: true,
                profile: {
                    select: {
                        displayName: true
                    }
                }
            }
        });


    // --------------------------------------------------------
    // 5. DEVOLVER USER PÚBLICO
    // --------------------------------------------------------

    return {
        id: user.id,
        email: user.email,
        displayName: user.profile!.displayName,
        createdAt: user.createdAt
    };
}


// ============================================================
// LOGIN USER
// ============================================================
//
// Flujo completo actual:
//
// 1. Buscar User.
// 2. Comprobar contraseña.
// 3. Consultar Sessions válidas.
// 4. Clasificar LIVE / CONNECTING / ZOMBIE.
// 5. Revocar zombies.
// 6. Proteger Sessions CONNECTING.
// 7. Si existe Session LIVE:
//      - enviar challenge;
//      - esperar ACCEPT / DENY.
// 8. Si ACCEPT:
//      - revocar A;
//      - enviar session_replaced;
//      - cerrar WebSocket A.
// 9. Si DENY:
//      - rechazar login B.
// 10. Crear token de B.
// 11. Guardar SHA-256(token).
// 12. Crear Session B.
// 13. Devolver login.
//
// El timeout del challenge se añadirá en 8.2.7.
//
export async function loginUser(
    input: LoginInput
) {

    // --------------------------------------------------------
    // 1. BUSCAR USUARIO
    // --------------------------------------------------------
    //
    // Recuperamos passwordHash porque necesitamos validar
    // la contraseña.
    //
    // passwordHash nunca saldrá de este servicio.
    //

    const user =
        await prisma.user.findUnique({

            where: {
                email: input.email
            },

            select: {
                id: true,
                email: true,
                createdAt: true,
                passwordHash: true,
                profile: {
                    select: {
                        displayName: true,
                        capsulesJson: true
                    }
                }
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


    // --------------------------------------------------------
    // 4. CONTRASEÑA INCORRECTA
    // --------------------------------------------------------

    if (!passwordMatches) {

        throw new InvalidCredentialsError();
    }


    // ========================================================
    // CONTROL DE SESIÓN ÚNICA
    // ========================================================

    // --------------------------------------------------------
    // 5. ANALIZAR SESIONES EXISTENTES
    // --------------------------------------------------------
    //
    // Obtenemos tres grupos:
    //
    // liveSessions
    //     Session válida + WebSocket OPEN.
    //
    // connectingSessions
    //     Session válida recién creada, todavía dentro del
    //     periodo de gracia para conectar WebSocket.
    //
    // zombieSessions
    //     Session válida en PostgreSQL pero sin WebSocket
    //     después del periodo de gracia.
    //

    const sessionPresence =
        await getUserSessionPresence(
            user.id
        );


    // --------------------------------------------------------
    // 6. REVOCAR SESIONES ZOMBIE
    // --------------------------------------------------------
    //
    // No eliminamos sus filas.
    //
    // Simplemente:
    //
    // revokedAt = ahora
    //
    // conservando así el historial.
    //

    const zombieSessionIds =
        sessionPresence.zombieSessions.map(
            (session) => session.id
        );


    await revokeSessions(
        zombieSessionIds
    );


    // --------------------------------------------------------
    // 7. SESSION CONNECTING
    // --------------------------------------------------------
    //
    // Una Session recién creada todavía puede encontrarse
    // completando:
    //
    // login HTTP
    //    ↓
    // recibir token
    //    ↓
    // abrir WebSocket
    //
    // No debemos revocarla ni sustituirla todavía.
    //

    if (
        sessionPresence.connectingSessions.length > 0
    ) {

        throw new ExistingSessionError(
            "SESSION_CONNECTING"
        );
    }


    // --------------------------------------------------------
    // 8. SESSION LIVE EXISTENTE
    // --------------------------------------------------------
    //
    // Si existe una Session realmente conectada, dejamos de
    // utilizar el antiguo:
    //
    // SESSION_ALREADY_ACTIVE
    //
    // y comenzamos el protocolo real de challenge.
    //

    if (
        sessionPresence.liveSessions.length > 0
    ) {

        // Las Sessions se recuperan ordenadas por createdAt
        // descendente.
        //
        // En el funcionamiento normal de sesión única debe
        // existir una única Session LIVE.
        //
        const liveSession =
            sessionPresence.liveSessions[0];


        // Protección adicional para TypeScript y frente a
        // estados inesperados.
        //
        if (!liveSession) {

            throw new Error(
                "LIVE_SESSION_NOT_FOUND"
            );
        }


        try {

            // ------------------------------------------------
            // 9. ENVIAR CHALLENGE A SESSION A
            // ------------------------------------------------
            //
            // requestSessionChallenge() devuelve una Promise.
            //
            // Este await mantiene esperando únicamente esta
            // petición HTTP de login B.
            //
            // El proceso Node NO se bloquea y puede continuar
            // atendiendo otras peticiones.
            //

           // ------------------------------------------------
// 9. ENVIAR CHALLENGE A SESSION A
// ------------------------------------------------
//
// Este await puede devolver:
//
// accept
// deny
// timeout
// disconnected
//
const result =
    await requestSessionChallenge(
        liveSession.id
    );


// ------------------------------------------------
// 10. A DENIEGA LA SUSTITUCIÓN
// ------------------------------------------------
//
// A permanece completamente válida.
//
// Session B NO se crea.
//
if (
    result === "deny"
) {

    throw new SessionReplacementError(
        "SESSION_REPLACEMENT_DENIED"
    );
}


// ------------------------------------------------
// 11. A NO RESPONDE EN 20 SEGUNDOS
// ------------------------------------------------
//
// A sigue teniendo un WebSocket conectado.
//
// Nuestra política es:
//
// - conservar A;
// - no crear B;
// - devolver HTTP 409.
//
if (
    result === "timeout"
) {

    throw new SessionReplacementError(
        "SESSION_REPLACEMENT_TIMEOUT"
    );
}


// ------------------------------------------------
// 12. A SE DESCONECTA DURANTE EL CHALLENGE
// ------------------------------------------------
//
// Si A pierde/cierra su WebSocket mientras B está
// esperando:
//
// - consideramos A zombie;
// - revocamos su Session;
// - permitimos continuar el login B.
//
// No llamamos a disconnectReplacedSession()
// porque su WebSocket ya está cerrado.
//
if (
    result === "disconnected"
) {

    await revokeSessions([
        liveSession.id
    ]);
}


// ------------------------------------------------
// 13. A ACEPTA LA SUSTITUCIÓN
// ------------------------------------------------
//
// Aquí sí hacemos sustitución explícita:
//
// - revocar Session A;
// - enviar session_replaced;
// - cerrar WebSocket A.
//
if (
    result === "accept"
) {

    await revokeSessions([
        liveSession.id
    ]);


    disconnectReplacedSession(
        liveSession.id
    );
}


// Después de "accept" o "disconnected" NO hacemos return.
//
// El método continúa y crea la nueva Session B.
        }
        catch (error) {

            // ------------------------------------------------
            // 13. SOCKET DESAPARECE ANTES DEL CHALLENGE
            // ------------------------------------------------
            //
            // Carrera posible:
            //
            // Session A aparece LIVE
            //        ↓
            // A desconecta
            //        ↓
            // intentamos enviar challenge
            //
            // Nuestra política acordada es:
            //
            // sin WebSocket vivo
            //      ↓
            // Session zombie
            //      ↓
            // revocar A
            //      ↓
            // permitir login B
            //

            if (
                error instanceof
                SessionChallengeUnavailableError
            ) {

                await revokeSessions([
                    liveSession.id
                ]);
            }


            // ------------------------------------------------
            // 14. YA EXISTE OTRO CHALLENGE
            // ------------------------------------------------
            //
            // Ejemplo:
            //
            // B intenta entrar
            //      ↓
            // challenge pendiente
            //
            // C intenta entrar antes de que A responda
            //      ↓
            // no generamos un segundo challenge.
            //

            else if (
                error instanceof
                SessionChallengeAlreadyPendingError
            ) {

                throw new SessionReplacementError(
                    "SESSION_REPLACEMENT_IN_PROGRESS"
                );
            }


            // ------------------------------------------------
            // 15. OTROS ERRORES
            // ------------------------------------------------
            //
            // Aquí llegará también:
            //
            // SESSION_REPLACEMENT_DENIED
            //
            // Debe subir hasta auth.controller.ts para ser
            // traducido a HTTP 409.
            //

            else {

                throw error;
            }
        }
    }


    // ========================================================
    // CREAR NUEVA SESSION
    // ========================================================
    //
    // Llegamos aquí cuando:
    //
    // - no existía otra Session;
    //
    // o:
    //
    // - solamente había zombies y se han revocado;
    //
    // o:
    //
    // - A aceptó ser sustituida;
    //
    // o:
    //
    // - A desapareció justo antes del challenge y fue
    //   considerada zombie.
    //


    // --------------------------------------------------------
    // 16. GENERAR TOKEN REAL
    // --------------------------------------------------------
    //
    // randomBytes(32):
    //
    // 256 bits de entropía.
    //
    // .toString("hex"):
    //
    // 64 caracteres hexadecimales.
    //
    // Este es el secreto que recibirá el cliente.
    //

    const token =
        randomBytes(
            SESSION_TOKEN_BYTES
        ).toString("hex");


    // --------------------------------------------------------
    // 17. GENERAR SHA-256 DEL TOKEN
    // --------------------------------------------------------
    //
    // El token REAL nunca se guarda en PostgreSQL.
    //
    // Guardamos únicamente:
    //
    // SHA-256(token)
    //

    const tokenHash =
        createHash("sha256")
            .update(token)
            .digest("hex");


    // --------------------------------------------------------
    // 18. CALCULAR CADUCIDAD
    // --------------------------------------------------------

    const expiresAt =
        new Date();


    expiresAt.setMinutes(
        expiresAt.getMinutes() +
        SESSION_DURATION_MINUTES
    );


    // --------------------------------------------------------
    // 19. CREAR SESSION B
    // --------------------------------------------------------

    const session =
        await prisma.session.create({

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
    // 20. DEVOLVER LOGIN
    // --------------------------------------------------------
    //
    // El cliente recibe:
    //
    // - datos públicos del User;
    // - token REAL;
    // - expiresAt.
    //
    // Nunca recibe:
    //
    // - passwordHash;
    // - tokenHash.
    //

    return {

        user: {
            id: user.id,
            email: user.email,
            displayName: user.profile?.displayName ?? "",
            createdAt: user.createdAt
        },

        token,

        expiresAt:
            session.expiresAt,

        capsules: normalizeCapsules(
            user.profile?.capsulesJson
        )
    };
}


// ============================================================
// LOGOUT SESSION
// ============================================================
//
// Revoca una Session válida.
//
// No eliminamos físicamente la fila.
//
// Simplemente:
//
// revokedAt = ahora
//
// De esta forma:
//
// - el token deja de funcionar;
// - conservamos el historial.
//
export async function logoutSession(
    sessionId: string
): Promise<void> {

    // --------------------------------------------------------
    // REVOCAR SESSION
    // --------------------------------------------------------
    //
    // requireAuth ya ha comprobado previamente:
    //
    // - Session existente;
// - no revocada;
// - no expirada.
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


// ============================================================
// PASSWORD RESET (mock 1983)
// ============================================================

export async function requestPasswordReset(
    input: ForgotPasswordInput
): Promise<void> {

    // No revelamos si el email existe. SMTP no está integrado.
    await prisma.user.findUnique({
        where: {
            email: input.email
        },
        select: {
            id: true
        }
    });
}


export async function resetPasswordWithCode(
    input: ResetPasswordInput
): Promise<void> {

    const user =
        await prisma.user.findUnique({
            where: {
                email: input.email
            },
            select: {
                id: true
            }
        });

    if (!user || input.code !== MOCK_PASSWORD_RESET_CODE) {
        throw new InvalidResetCodeError();
    }

    const passwordHash =
        await bcrypt.hash(
            input.newPassword,
            BCRYPT_ROUNDS
        );

    await prisma.user.update({
        where: {
            id: user.id
        },
        data: {
            passwordHash
        }
    });

    const activeSessions =
        await prisma.session.findMany({
            where: {
                userId: user.id,
                revokedAt: null
            },
            select: {
                id: true
            }
        });

    await revokeSessions(
        activeSessions.map((session) => session.id)
    );
}
