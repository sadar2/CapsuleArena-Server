import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware.js";

import {
    createRoomController,
    deleteRoomController,
    heartbeatRoomController,
    joinRoomController,
    leaveRoomController,
    listRoomsController
} from "../controllers/room.controller.js";

export const roomRouter = Router();

roomRouter.get("/rooms", requireAuth, listRoomsController);
roomRouter.post("/rooms", requireAuth, createRoomController);
roomRouter.post("/rooms/:id/join", requireAuth, joinRoomController);
roomRouter.post("/rooms/:id/leave", requireAuth, leaveRoomController);
roomRouter.post("/rooms/:id/heartbeat", requireAuth, heartbeatRoomController);
roomRouter.delete("/rooms/:id", requireAuth, deleteRoomController);
