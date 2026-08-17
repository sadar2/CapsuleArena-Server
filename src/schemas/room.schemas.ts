import * as z from "zod";

export const createRoomSchema = z.object({
    name: z
        .string()
        .trim()
        .min(3)
        .max(24)
        .regex(/^[A-Za-z0-9 ]+$/),

    maxPlayers: z
        .number()
        .int()
        .refine((value) => value === 2 || value === 4),

    password: z
        .string()
        .max(64)
        .optional()
        .default(""),

    address: z
        .string()
        .trim()
        .min(3)
        .max(64),

    port: z
        .number()
        .int()
        .min(1)
        .max(65535)
});

export const joinRoomSchema = z.object({
    password: z
        .string()
        .max(64)
        .optional()
        .default("")
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
