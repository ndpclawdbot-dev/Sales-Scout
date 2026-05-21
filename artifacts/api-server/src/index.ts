import app from "./app";
import { logger } from "./lib/logger";
import { evaluateCycles, evaluateDecisionMakers } from "./lib/cycleEvaluation";

const port = Number(process.env["PORT"] ?? "3001");

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${process.env["PORT"]}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Run evaluations once at startup (catches any missed overnight runs)
  runAllEvaluations("Startup");

  // Schedule nightly evaluations at 2am
  scheduleDailyAt(2, 0, () => runAllEvaluations("Nightly"));
});

function runAllEvaluations(label: string) {
  evaluateCycles()
    .then(({ evaluated, advanced, deactivated }) => {
      if (evaluated > 0 || label === "Nightly") {
        logger.info({ evaluated, advanced, deactivated }, `${label} cycle evaluation complete`);
      }
    })
    .catch((err: Error) => logger.error({ err }, `${label} cycle evaluation failed`));

  evaluateDecisionMakers()
    .then(({ evaluated, advanced, droppedUnresponsive }) => {
      if (evaluated > 0 || label === "Nightly") {
        logger.info(
          { evaluated, advanced, droppedUnresponsive },
          `${label} decision-maker evaluation complete`
        );
      }
    })
    .catch((err: Error) =>
      logger.error({ err }, `${label} decision-maker evaluation failed`)
    );
}

function scheduleDailyAt(hour: number, minute: number, task: () => void) {
  function getNextRun(): number {
    const now = new Date();
    const next = new Date();
    next.setHours(hour, minute, 0, 0);
    if (next <= now) {
      next.setDate(next.getDate() + 1);
    }
    return next.getTime() - now.getTime();
  }

  function scheduleNext() {
    setTimeout(() => {
      task();
      scheduleNext();
    }, getNextRun());
  }

  scheduleNext();
}