import { prisma } from "../lib/prisma.js";

import {
    DEFAULT_CAPSULES,
    normalizeCapsules,
    type PublicCapsules
} from "../lib/capsules.js";

import type { CapsulesInput } from "../schemas/profile.schemas.js";

import { RegisterConflictError } from "./auth.service.js";


export { DEFAULT_CAPSULES, normalizeCapsules };
export type { PublicCapsules };


export async function getCapsulesForUser(
    userId: string
): Promise<PublicCapsules> {

    const profile = await prisma.profile.findUnique({
        where: {
            userId
        },
        select: {
            capsulesJson: true
        }
    });

    if (!profile) {
        return DEFAULT_CAPSULES;
    }

    return normalizeCapsules(profile.capsulesJson);
}


export async function updateUserProfile(
    userId: string,
    input: {
        displayName?: string;
        capsules?: CapsulesInput;
    }
): Promise<{
    user: {
        id: string;
        email: string;
        displayName: string;
        createdAt: Date;
    };
    capsules: PublicCapsules;
}> {

    if (input.displayName !== undefined) {

        const existing = await prisma.profile.findUnique({
            where: {
                displayName: input.displayName
            },
            select: {
                userId: true
            }
        });

        if (existing && existing.userId !== userId) {
            throw new RegisterConflictError(
                "DISPLAY_NAME_ALREADY_EXISTS"
            );
        }
    }

    const data: {
        displayName?: string;
        capsulesJson?: CapsulesInput;
    } = {};

    if (input.displayName !== undefined) {
        data.displayName = input.displayName;
    }

    if (input.capsules !== undefined) {
        data.capsulesJson = JSON.parse(
            JSON.stringify(input.capsules)
        ) as CapsulesInput;
    }

    const [user, profile] = await prisma.$transaction(async (tx) => {
        const updatedProfile = await tx.profile.update({
            where: {
                userId
            },
            data,
            select: {
                displayName: true,
                capsulesJson: true
            }
        });

        const account = await tx.user.findUniqueOrThrow({
            where: {
                id: userId
            },
            select: {
                id: true,
                email: true,
                createdAt: true
            }
        });

        return [account, updatedProfile] as const;
    });

    return {
        user: {
            id: user.id,
            email: user.email,
            displayName: profile.displayName,
            createdAt: user.createdAt
        },
        capsules: normalizeCapsules(profile.capsulesJson)
    };
}
