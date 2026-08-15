import * as z from "zod";

export const reportMatchSchema = z.object({
    clientMatchId: z
        .string()
        .trim()
        .min(8)
        .max(64),

    endReason: z.enum([
        "time_expired",
        "abandon",
        "exit"
    ]),

    isRanked: z.boolean(),

    result: z.enum([
        "win",
        "draw",
        "loss",
        "abandon"
    ]),

    teamAScore: z
        .number()
        .int()
        .min(0)
        .max(999),

    teamBScore: z
        .number()
        .int()
        .min(0)
        .max(999),

    mode: z
        .string()
        .trim()
        .min(1)
        .max(32)
        .optional()
        .default("OneVsOne")
});

export type ReportMatchInput = z.infer<typeof reportMatchSchema>;

export const rankingQuerySchema = z.object({
    continent: z
        .enum([
            "europe",
            "asia",
            "america",
            "africa",
            "oceania"
        ])
        .optional(),

    limit: z
        .coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(50)
});
