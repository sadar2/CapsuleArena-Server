import bcrypt from "bcrypt";

import { prisma } from "../lib/prisma.js";

import type {
    CreateRoomInput,
    JoinRoomInput
} from "../schemas/room.schemas.js";

const BCRYPT_ROUNDS = 10;
const STALE_MS = 60_000;

export class RoomError extends Error {
    constructor(
        public readonly code:
            | "ROOM_NOT_FOUND"
            | "ROOM_FULL"
            | "ROOM_CLOSED"
            | "ROOM_PASSWORD_REQUIRED"
            | "ROOM_PASSWORD_INVALID"
            | "ROOM_FORBIDDEN"
    ) {
        super(code);
        this.name = "RoomError";
    }
}

export type PublicRoom = {
    id: string;
    name: string;
    maxPlayers: number;
    currentPlayers: number;
    requiresPassword: boolean;
    inProgress: boolean;
    address: string;
    port: number;
    status: string;
};

function toPublic(room: {
    id: string;
    name: string;
    maxPlayers: number;
    currentPlayers: number;
    passwordHash: string | null;
    hostAddress: string;
    hostPort: number;
    status: string;
}): PublicRoom {
    return {
        id: room.id,
        name: room.name,
        maxPlayers: room.maxPlayers,
        currentPlayers: room.currentPlayers,
        requiresPassword: Boolean(room.passwordHash),
        inProgress: room.status === "in_progress",
        address: room.hostAddress,
        port: room.hostPort,
        status: room.status
    };
}

async function deleteStaleRooms(): Promise<void> {
    const cutoff = new Date(Date.now() - STALE_MS);

    await prisma.room.deleteMany({
        where: {
            lastHeartbeatAt: {
                lt: cutoff
            }
        }
    });
}

export async function listOpenRooms(): Promise<PublicRoom[]> {
    await deleteStaleRooms();

    const rooms = await prisma.room.findMany({
        where: {
            status: "waiting"
        },
        orderBy: {
            createdAt: "desc"
        }
    });

    return rooms
        .filter((room) => room.currentPlayers < room.maxPlayers)
        .map(toPublic);
}

export async function createRoom(
    hostUserId: string,
    input: CreateRoomInput
): Promise<PublicRoom> {
    await deleteStaleRooms();

    await prisma.room.deleteMany({
        where: {
            OR: [
                { hostUserId },
                {
                    hostAddress: input.address,
                    hostPort: input.port
                }
            ]
        }
    });

    const trimmedPassword = (input.password ?? "").trim();
    const passwordHash = trimmedPassword.length > 0
        ? await bcrypt.hash(trimmedPassword, BCRYPT_ROUNDS)
        : null;

    const room = await prisma.room.create({
        data: {
            hostUserId,
            name: input.name,
            maxPlayers: input.maxPlayers,
            currentPlayers: 1,
            passwordHash,
            hostAddress: input.address,
            hostPort: input.port,
            status: "waiting",
            lastHeartbeatAt: new Date()
        }
    });

    return toPublic(room);
}

export async function joinRoom(
    userId: string,
    roomId: string,
    input: JoinRoomInput
): Promise<PublicRoom> {
    await deleteStaleRooms();

    const room = await prisma.room.findUnique({
        where: { id: roomId }
    });

    if (!room) {
        throw new RoomError("ROOM_NOT_FOUND");
    }

    if (room.status !== "waiting") {
        throw new RoomError("ROOM_CLOSED");
    }

    if (room.currentPlayers >= room.maxPlayers) {
        throw new RoomError("ROOM_FULL");
    }

    if (room.hostUserId === userId) {
        return toPublic(room);
    }

    if (room.passwordHash) {
        const offered = (input.password ?? "").trim();
        if (!offered) {
            throw new RoomError("ROOM_PASSWORD_REQUIRED");
        }

        const matches = await bcrypt.compare(offered, room.passwordHash);
        if (!matches) {
            throw new RoomError("ROOM_PASSWORD_INVALID");
        }
    }

    const updated = await prisma.room.update({
        where: { id: roomId },
        data: {
            currentPlayers: room.currentPlayers + 1,
            lastHeartbeatAt: new Date()
        }
    });

    return toPublic(updated);
}

export async function leaveRoom(
    userId: string,
    roomId: string
): Promise<void> {
    const room = await prisma.room.findUnique({
        where: { id: roomId }
    });

    if (!room) {
        return;
    }

    if (room.hostUserId === userId) {
        await prisma.room.delete({
            where: { id: roomId }
        });
        return;
    }

    const next = Math.max(0, room.currentPlayers - 1);
    if (next <= 0) {
        await prisma.room.delete({
            where: { id: roomId }
        });
        return;
    }

    await prisma.room.update({
        where: { id: roomId },
        data: {
            currentPlayers: next
        }
    });
}

export async function deleteRoom(
    userId: string,
    roomId: string
): Promise<void> {
    const room = await prisma.room.findUnique({
        where: { id: roomId },
        select: {
            hostUserId: true
        }
    });

    if (!room) {
        return;
    }

    if (room.hostUserId !== userId) {
        throw new RoomError("ROOM_FORBIDDEN");
    }

    await prisma.room.delete({
        where: { id: roomId }
    });
}

export async function heartbeatRoom(
    userId: string,
    roomId: string
): Promise<void> {
    const room = await prisma.room.findUnique({
        where: { id: roomId },
        select: {
            hostUserId: true
        }
    });

    if (!room) {
        throw new RoomError("ROOM_NOT_FOUND");
    }

    if (room.hostUserId !== userId) {
        throw new RoomError("ROOM_FORBIDDEN");
    }

    await prisma.room.update({
        where: { id: roomId },
        data: {
            lastHeartbeatAt: new Date()
        }
    });
}
