import { prisma } from "../lib/prisma.js";

import type { ReportMatchInput } from "../schemas/match.schemas.js";

const POINTS_WIN = 10;
const POINTS_DRAW = 3;

export class MatchReportError extends Error {
    constructor(
        public readonly code: "MATCH_ALREADY_REPORTED"
    ) {
        super(code);
        this.name = "MatchReportError";
    }
}

export type PublicStats = {
    matchesPlayed: number;
    wins: number;
    draws: number;
    losses: number;
    disconnects: number;
    points: number;
    continent: string;
};

export type RankingEntry = {
    rank: number;
    userId: string;
    displayName: string;
    continent: string;
    points: number;
    wins: number;
    draws: number;
    losses: number;
    matchesPlayed: number;
};

export async function getStatsForUser(userId: string): Promise<PublicStats> {
    const profile = await prisma.profile.findUnique({
        where: { userId },
        select: {
            matchesPlayed: true,
            wins: true,
            draws: true,
            losses: true,
            disconnects: true,
            points: true,
            user: {
                select: {
                    personalData: {
                        select: {
                            continent: true
                        }
                    }
                }
            }
        }
    });

    if (!profile) {
        return {
            matchesPlayed: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            disconnects: 0,
            points: 0,
            continent: "europe"
        };
    }

    return {
        matchesPlayed: profile.matchesPlayed,
        wins: profile.wins,
        draws: profile.draws,
        losses: profile.losses,
        disconnects: profile.disconnects,
        points: profile.points,
        continent: profile.user.personalData?.continent ?? "europe"
    };
}

export async function reportMatchResult(
    reporterUserId: string,
    input: ReportMatchInput
): Promise<{ stats: PublicStats; alreadyReported: boolean }> {
    const existing = await prisma.matchReport.findUnique({
        where: {
            clientMatchId_reporterUserId: {
                clientMatchId: input.clientMatchId,
                reporterUserId
            }
        }
    });

    if (existing) {
        const stats = await getStatsForUser(reporterUserId);
        return { stats, alreadyReported: true };
    }

    const statsDelta = computeStatsDelta(input);

    await prisma.$transaction(async (tx) => {
        await tx.matchReport.create({
            data: {
                reporterUserId,
                clientMatchId: input.clientMatchId,
                endReason: input.endReason,
                isRanked: input.isRanked,
                result: input.result,
                teamAScore: input.teamAScore,
                teamBScore: input.teamBScore,
                mode: input.mode
            }
        });

        if (statsDelta.matchesPlayed === 0) {
            return;
        }

        await tx.profile.update({
            where: { userId: reporterUserId },
            data: {
                matchesPlayed: { increment: statsDelta.matchesPlayed },
                wins: { increment: statsDelta.wins },
                draws: { increment: statsDelta.draws },
                losses: { increment: statsDelta.losses },
                disconnects: { increment: statsDelta.disconnects },
                points: { increment: statsDelta.points }
            }
        });
    });

    const stats = await getStatsForUser(reporterUserId);
    return { stats, alreadyReported: false };
}

function computeStatsDelta(input: ReportMatchInput): {
    matchesPlayed: number;
    wins: number;
    draws: number;
    losses: number;
    disconnects: number;
    points: number;
} {
    // Abandono: derrota + disconnect para quien se va; el rival no reporta victoria.
    if (input.result === "abandon" || input.endReason === "abandon") {
        return {
            matchesPlayed: 1,
            wins: 0,
            draws: 0,
            losses: 1,
            disconnects: 1,
            points: 0
        };
    }

    if (!input.isRanked) {
        return {
            matchesPlayed: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            disconnects: 0,
            points: 0
        };
    }

    switch (input.result) {
        case "win":
            return {
                matchesPlayed: 1,
                wins: 1,
                draws: 0,
                losses: 0,
                disconnects: 0,
                points: POINTS_WIN
            };
        case "draw":
            return {
                matchesPlayed: 1,
                wins: 0,
                draws: 1,
                losses: 0,
                disconnects: 0,
                points: POINTS_DRAW
            };
        case "loss":
            return {
                matchesPlayed: 1,
                wins: 0,
                draws: 0,
                losses: 1,
                disconnects: 0,
                points: 0
            };
        default:
            return {
                matchesPlayed: 0,
                wins: 0,
                draws: 0,
                losses: 0,
                disconnects: 0,
                points: 0
            };
    }
}

export async function listInternationalRanking(limit: number): Promise<RankingEntry[]> {
    const rows = await prisma.profile.findMany({
        orderBy: [
            { points: "desc" },
            { wins: "desc" },
            { displayName: "asc" }
        ],
        take: limit,
        select: {
            userId: true,
            displayName: true,
            points: true,
            wins: true,
            draws: true,
            losses: true,
            matchesPlayed: true,
            user: {
                select: {
                    personalData: {
                        select: {
                            continent: true
                        }
                    }
                }
            }
        }
    });

    return rows.map((row, index) => ({
        rank: index + 1,
        userId: row.userId,
        displayName: row.displayName,
        continent: row.user.personalData?.continent ?? "europe",
        points: row.points,
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        matchesPlayed: row.matchesPlayed
    }));
}

export async function listRegionalRanking(
    continent: string,
    limit: number
): Promise<RankingEntry[]> {
    const normalized = continent.trim().toLowerCase();

    const rows = await prisma.profile.findMany({
        where: {
            user: {
                personalData: {
                    continent: normalized
                }
            }
        },
        orderBy: [
            { points: "desc" },
            { wins: "desc" },
            { displayName: "asc" }
        ],
        take: limit,
        select: {
            userId: true,
            displayName: true,
            points: true,
            wins: true,
            draws: true,
            losses: true,
            matchesPlayed: true,
            user: {
                select: {
                    personalData: {
                        select: {
                            continent: true
                        }
                    }
                }
            }
        }
    });

    return rows.map((row, index) => ({
        rank: index + 1,
        userId: row.userId,
        displayName: row.displayName,
        continent: row.user.personalData?.continent ?? normalized,
        points: row.points,
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        matchesPlayed: row.matchesPlayed
    }));
}
