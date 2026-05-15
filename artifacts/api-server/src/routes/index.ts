import { Router, type IRouter } from "express";
import healthRouter from "./health";
import prospectsRouter from "./prospects";
import contactsRouter from "./contacts";
import activitiesRouter from "./activities";
import dashboardRouter from "./dashboard";

const router: IRouter = Router();

router.use(healthRouter);
router.use(prospectsRouter);
router.use(contactsRouter);
router.use(activitiesRouter);
router.use(dashboardRouter);

export default router;
