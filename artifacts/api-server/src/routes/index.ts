import { Router, type IRouter } from "express";
import healthRouter from "./health";
import territoriesRouter from "./territories";
import rotationRouter from "./rotation";
import prospectsRouter from "./prospects";
import activitiesRouter from "./activities";
import dashboardRouter from "./dashboard";
import messageTemplatesRouter from "./messageTemplates";
import messagesRouter from "./messages";
import syncRouter from "./sync";
import authRouter from "./auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use(territoriesRouter);
router.use(rotationRouter);
router.use(prospectsRouter);
router.use(activitiesRouter);
router.use(dashboardRouter);
router.use(messageTemplatesRouter);
router.use(messagesRouter);
router.use(syncRouter);
router.use(authRouter);

export default router;