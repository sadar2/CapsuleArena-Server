import * as z from "zod";

// ------------------------------------------------------------
// REGISTER
// ------------------------------------------------------------
//
// Define qué datos debe enviar un cliente para registrar
// una nueva cuenta en CapsuleArena.
//
// Este esquema NO guarda nada en PostgreSQL.
// Únicamente comprueba y normaliza los datos recibidos.
//

export const registerSchema = z.object({

    // Email privado utilizado para iniciar sesión.
    //
    // trim():
    // elimina espacios accidentales al principio y al final.
    //
    // toLowerCase():
    // normaliza el email para que:
    // Player@Email.com
    // player@email.com
    //
    // se traten de la misma forma.
    //
    // pipe(z.email()):
    // después de normalizarlo, comprueba que tenga
    // formato válido de email.
    email: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email()),

    // Contraseña original enviada por el usuario.
    //
    // Todavía NO es el passwordHash.
    // Más adelante bcrypt transformará este valor antes
    // de que llegue a PostgreSQL.
    //
    // Exigimos como mínimo 8 caracteres.
    password: z
        .string()
        .min(8, { error: "Password must contain at least 8 characters." })
        .refine(
            (password) => Buffer.byteLength(password, "utf8") <= 72,
            {
                error: "Password must not exceed 72 bytes."
            }
        ),

    // Nombre público del jugador.
    //
    // Ya decidimos que será único en PostgreSQL.
    // Aquí además eliminamos espacios exteriores y
    // limitamos su longitud.
    displayName: z
        .string()
        .trim()
        .min(3, { error: "Display name must contain at least 3 characters." })
        .max(24, { error: "Display name must contain at most 24 characters." })
});


// TypeScript puede deducir automáticamente el tipo de datos
// válido a partir del propio esquema.
//
// Equivalente conceptualmente en C# a tener una clase/DTO:
//
// class RegisterRequest
// {
//     string Email;
//     string Password;
//     string DisplayName;
// }
//
export type RegisterInput = z.infer<typeof registerSchema>;

// ------------------------------------------------------------
// LOGIN
// ------------------------------------------------------------
//
// Define los datos necesarios para iniciar sesión.
//
// A diferencia del registro, aquí no necesitamos displayName.
// El usuario se identifica mediante:
//
// email + password
//
export const loginSchema = z.object({

    // Normalizamos el email exactamente igual que durante
    // el registro para evitar diferencias por mayúsculas
    // o espacios accidentales.
    email: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email()),

    // Contraseña enviada para comprobarla posteriormente
    // mediante bcrypt.compare().
    //
    // Nunca consultaremos PostgreSQL buscando directamente
    // esta contraseña.
    password: z
        .string()
        .min(8, {
            error: "Password must contain at least 8 characters."
        })
        .refine(
            (password) => Buffer.byteLength(password, "utf8") <= 72,
            {
                error: "Password must not exceed 72 bytes."
            }
        )
});


// Tipo TypeScript deducido automáticamente a partir
// del esquema anterior.
//
// Conceptualmente sería nuestro LoginRequest de C#.
export type LoginInput = z.infer<typeof loginSchema>;

// ------------------------------------------------------------
// FORGOT / RESET PASSWORD (Fase 9.3)
//
// Por ahora no hay SMTP: el código de recuperación es un mock
// fijo (1983). El envío por email se añadirá más adelante.
// ------------------------------------------------------------

export const forgotPasswordSchema = z.object({
    email: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email())
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
    email: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email()),
    code: z
        .string()
        .trim()
        .min(1, { error: "Reset code is required." }),
    newPassword: z
        .string()
        .min(8, { error: "Password must contain at least 8 characters." })
        .refine(
            (password) => Buffer.byteLength(password, "utf8") <= 72,
            {
                error: "Password must not exceed 72 bytes."
            }
        )
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
