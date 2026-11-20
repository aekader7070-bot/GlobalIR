import type { Config } from "./config.js";
import { AppError } from "./errors.js";
import type { Store, UserRecord } from "./store.js";

/** Fail closed before an outbound provider call if a configured USD cap would be exceeded. */
export function assertSpendCap(
  store: Store,
  config: Pick<Config, "budgets">,
  user: UserRecord,
  estimatedCostUsd: number,
): void {
  const snapshot = store.costSnapshot(user.id);
  const userCap = user.plan === "pro" ? config.budgets.proUserSpendCapUsd : config.budgets.freeUserSpendCapUsd;
  if (snapshot.userSpendUsd + estimatedCostUsd > userCap + 1e-9) {
    throw new AppError(402, "USER_SPEND_CAP", "Your monthly usage budget has been reached.", {
      spentUsd: snapshot.userSpendUsd,
      capUsd: userCap,
    });
  }
  if (snapshot.globalSpendUsd + estimatedCostUsd > config.budgets.monthlySpendCapUsd + 1e-9) {
    throw new AppError(503, "GLOBAL_SPEND_CAP", "The server monthly budget has been reached. Try again later.");
  }
}
