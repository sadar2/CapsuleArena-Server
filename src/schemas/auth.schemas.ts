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
        )
        .refine(
            (password) =>
                /[A-Za-z]/.test(password) &&
                /\d/.test(password) &&
                /[^A-Za-z0-9]/.test(password),
            {
                error: "Password must contain letters, numbers and symbols."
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
        .max(24, { error: "Display name must contain at most 24 characters." }),

    // Teléfono de personal_data. En UI se admite + y dígitos.
    phone: z
        .string()
        .trim()
        .min(8, { error: "Phone must contain at least 8 digits." })
        .max(20, { error: "Phone is too long." })
        .regex(/^\+?[0-9][0-9\s-]{6,18}[0-9]$/, {
            error: "Phone format is invalid."
        }),

    // API/Postgres: yyyy-MM-dd. La UI convierte desde dd/mm/yyyy.
    birthDate: z
        .string()
        .trim()
        .regex(/^\d{4}-\d{2}-\d{2}$/, {
            error: "Birth date must be yyyy-MM-dd."
        }),

    // ISO 3166-1 alpha-2 (ES, FR, GB, US...). Lista ampliable en el cliente.
    countryCode: z
        .string()
        .trim()
        .toUpperCase()
        .min(2, { error: "Country code is required." })
        .max(3, { error: "Country code is invalid." }),

    // Filtro de ranking regional. Independiente del país.
    continent: z.enum([
        "america",
        "europe",
        "africa",
        "asia",
        "oceania"
    ])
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
// FORGOT / RESET PASSWORD (código mock 1983, sin SMTP)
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
