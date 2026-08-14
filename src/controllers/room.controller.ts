import type {
    Request,
    Response
} from "express";

import {
    createRoomSchema,
    joinRoomSchema
} from "../schemas/room.schemas.js";

import {
    RoomError,
    createRoom,
    deleteRoom,
    heartbeatRoom,
    joinRoom,
    leaveRoom,
    listOpenRooms
} from "../services/room.service.js";

function validationFailed(
    response: Response,
    issues: {
        path: PropertyKey[];
        message: string;
    }[]
): void {

    response.status(400).json({

        error: "VALIDATION_ERROR",

        details: issues.map(
            (issue) => ({

                // Zod 4 define path como PropertyKey[].
                //
                // PropertyKey puede ser:
                // string | number | symbol
                //
                // Convertimos cada elemento explícitamente a texto
                // antes de construir el nombre del campo.
                field:
                    issue.path
                        .map(String)
                        .join("."),

                message:
                    issue.message
            })
        )
    });
}

function handleRoomError(response: Response, error: unknown, context: string): boolean {
    if (error instanceof RoomError) {
        const status =
            error.code === "ROOM_FORBIDDEN" ? 403 :
            error.code === "ROOM_NOT_FOUND" ? 404 :
            409;

        response.status(status).json({
            error: error.code
        });
        return true;
    }

    console.error(`Unexpected error ${context}:`, error);
    response.status(500).json({
        error: "INTERNAL_SERVER_ERROR"
    });
    return false;
}

export async function listRoomsController(
    _request: Request,
    response: Response
): Promise<void> {
    try {
        const rooms = await listOpenRooms();
        response.status(200).json({ rooms });
    } catch (error) {
        handleRoomError(response, error, "listing rooms");
    }
}

export async function createRoomController(
    request: Request,
    response: Response
): Promise<void> {
    const parsed = createRoomSchema.safeParse(request.body);
    if (!parsed.success) {
        validationFailed(response, parsed.error.issues);
        return;
    }

    try {
        const room = await createRoom(
            response.locals.auth.user.id,
            parsed.data
        );
        response.status(201).json({ room });
    } catch (error) {
        handleRoomError(response, error, "creating room");
    }
}

export async function joinRoomController(
    request: Request,
    response: Response
): Promise<void> {
    const parsed = joinRoomSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
        validationFailed(response, parsed.error.issues);
        return;
    }

    try {
        const room = await joinRoom(
            response.locals.auth.user.id,
            request.params.id as string,
            parsed.data
        );
        response.status(200).json({ room });
    } catch (error) {
        handleRoomError(response, error, "joining room");
    }
}

export async function leaveRoomController(
    request: Request,
    response: Response
): Promise<void> {
    try {
        await leaveRoom(
            response.locals.auth.user.id,
            request.params.id as string
        );
        response.status(200).json({ status: "ok" });
    } catch (error) {
        handleRoomError(response, error, "leaving room");
    }
}

export async function deleteRoomController(
    request: Request,
    response: Response
): Promise<void> {
    try {
        await deleteRoom(
            response.locals.auth.user.id,
            request.params.id as string
        );
        response.status(200).json({ status: "ok" });
    } catch (error) {
        handleRoomError(response, error, "deleting room");
    }
}

export async function heartbeatRoomController(
    request: Request,
    response: Response
): Promise<void> {
    try {
        await heartbeatRoom(
            response.locals.auth.user.id,
            request.params.id as string
        );
        response.status(200).json({ status: "ok" });
    } catch (error) {
        handleRoomError(response, error, "room heartbeat");
    }
}
