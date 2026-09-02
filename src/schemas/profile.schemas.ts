import * as z from "zod";

// ------------------------------------------------------------
// UPDATE PROFILE
// ------------------------------------------------------------
//
// PUT /me/profile
//
// El jugador puede enviar:
//
// - displayName (único, 3–24, igual que el registro);
// - capsules (slot activo + 4 modelId del catálogo starter).
//
// Hace falta al menos uno de los dos.
//

export const ALLOWED_MODEL_IDS = [
    "capsule_default",
    "capsule_red",
    "capsule_blue",
    "capsule_green"
] as const;

const capsuleSlotSchema = z.object({
    slotIndex: z
        .number()
        .int()
        .min(0)
        .max(3),

    modelId: z.enum(ALLOWED_MODEL_IDS)
});

export const capsulesSchema = z.object({
    activeSlotIndex: z
        .number()
        .int()
        .min(0)
        .max(3),

    slots: z
        .array(capsuleSlotSchema)
        .length(4)
}).superRefine((value, ctx) => {
    const indexes = value.slots.map((slot) => slot.slotIndex);
    const unique = new Set(indexes);

    if (unique.size !== 4) {
        ctx.addIssue({
            code: "custom",
            message: "Capsule slots must cover indexes 0, 1, 2 and 3.",
            path: ["slots"]
        });
    }
});

export const updateProfileSchema = z.object({
    displayName: z
        .string()
        .trim()
        .min(3, { error: "Display name must contain at least 3 characters." })
        .max(24, { error: "Display name must contain at most 24 characters." })
        .optional(),

    capsules: capsulesSchema.optional()
}).refine(
    (value) =>
        value.displayName !== undefined ||
        value.capsules !== undefined,
    {
        error: "Nothing to update."
    }
);

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CapsulesInput = z.infer<typeof capsulesSchema>;
