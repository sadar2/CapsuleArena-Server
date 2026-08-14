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

    const user = await prisma.user.findUnique({
        where: {
            id: userId
        },
        select: {
            capsulesJson: true
        }
    });

    if (!user) {
        return DEFAULT_CAPSULES;
    }

    return normalizeCapsules(user.capsulesJson);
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

        const existing = await prisma.user.findUnique({
            where: {
                displayName: input.displayName
            },
            select: {
                id: true
            }
        });

        if (existing && existing.id !== userId) {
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

    const user = await prisma.user.update({
        where: {
            id: userId
        },
        data,
        select: {
            id: true,
            email: true,
            displayName: true,
            createdAt: true,
            capsulesJson: true
        }
    });

    return {
        user: {
            id: user.id,
            email: user.email,
            displayName: user.displayName,
            createdAt: user.createdAt
        },
        capsules: normalizeCapsules(user.capsulesJson)
    };
}
