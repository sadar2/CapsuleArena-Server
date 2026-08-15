import type {
    Request,
    Response
} from "express";

import {
    rankingQuerySchema,
    reportMatchSchema
} from "../schemas/match.schemas.js";

import {
    getStatsForUser,
    listInternationalRanking,
    listRegionalRanking,
    reportMatchResult
} from "../services/match.service.js";

function validationFailed(
    response: Response,
    issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>
): void {
    response.status(400).json({
        error: "VALIDATION_ERROR",
        details: issues.map((issue) => ({
            field: issue.path.map(String).join("."),
            message: issue.message
        }))
    });
}

export async function reportMatchController(
    request: Request,
    response: Response
): Promise<void> {
    const parsed = reportMatchSchema.safeParse(request.body);
    if (!parsed.success) {
        validationFailed(response, parsed.error.issues);
        return;
    }

    try {
        const result = await reportMatchResult(
            response.locals.auth.user.id,
            parsed.data
        );

        response.status(201).json({
            status: result.alreadyReported ? "already_reported" : "ok",
            stats: result.stats
        });
    } catch (error) {
        console.error("Unexpected error reporting match:", error);
        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}

export async function meStatsController(
    _request: Request,
    response: Response
): Promise<void> {
    try {
        const stats = await getStatsForUser(response.locals.auth.user.id);
        response.status(200).json({ stats });
    } catch (error) {
        console.error("Unexpected error loading stats:", error);
        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}

export async function internationalRankingController(
    request: Request,
    response: Response
): Promise<void> {
    const parsed = rankingQuerySchema.safeParse(request.query);
    if (!parsed.success) {
        validationFailed(response, parsed.error.issues);
        return;
    }

    try {
        const entries = await listInternationalRanking(parsed.data.limit);
        response.status(200).json({
            scope: "international",
            entries
        });
    } catch (error) {
        console.error("Unexpected error listing international ranking:", error);
        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}

export async function regionalRankingController(
    request: Request,
    response: Response
): Promise<void> {
    const parsed = rankingQuerySchema.safeParse(request.query);
    if (!parsed.success) {
        validationFailed(response, parsed.error.issues);
        return;
    }

    try {
        const continent =
            parsed.data.continent?.toLowerCase()
            ?? (await getStatsForUser(response.locals.auth.user.id)).continent;

        const entries = await listRegionalRanking(continent, parsed.data.limit);
        response.status(200).json({
            scope: "regional",
            continent,
            entries
        });
    } catch (error) {
        console.error("Unexpected error listing regional ranking:", error);
        response.status(500).json({
            error: "INTERNAL_SERVER_ERROR"
        });
    }
}
