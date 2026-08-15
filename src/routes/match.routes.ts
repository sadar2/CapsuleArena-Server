import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware.js";

import {
    internationalRankingController,
    regionalRankingController,
    reportMatchController
} from "../controllers/match.controller.js";

export const matchRouter = Router();

matchRouter.post("/matches/report", requireAuth, reportMatchController);
matchRouter.get("/rankings/international", requireAuth, internationalRankingController);
matchRouter.get("/rankings/regional", requireAuth, regionalRankingController);
