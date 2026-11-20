import type { Config } from "./config.js";
import { AppError } from "./errors.js";
import type { Store, UserRecord } from "./store.js";

export interface SpendDenial {
  code: "USER_SPEND_CAP" | "GLOBAL_SPEND_CAP";
  capUsd: number;
  spentUsd: number;
  estimatedCostUsd: number;
}

/** Fail closed before an outbound provider call if a configured USD cap would be exceeded. */
export function assertSpendCap(
  store: Store,
  config: Pick<Config, "budgets">,
  user: UserRecord,
  estimatedCostUsd: number,
  onDenied?: (denial: SpendDenial) => void,
): void {
  const snapshot = store.costSnapshot(user.id);
  const userCap = user.plan === "pro" ? config.budgets.proUserSpendCapUsd : config.budgets.freeUserSpendCapUsd;
  if (snapshot.userSpendUsd + estimatedCostUsd > userCap + 1e-9) {
    onDenied?.({
      code: "USER_SPEND_CAP",
      capUsd: userCap,
      spentUsd: snapshot.userSpendUsd,
      estimatedCostUsd,
    });
    throw new AppError(402, "USER_SPEND_CAP", "Your monthly usage budget has been reached.", {
      spentUsd: snapshot.userSpendUsd,
      capUsd: userCap,
    });
  }
  if (snapshot.globalSpendUsd + estimatedCostUsd > config.budgets.monthlySpendCapUsd + 1e-9) {
    onDenied?.({
      code: "GLOBAL_SPEND_CAP",
      capUsd: config.budgets.monthlySpendCapUsd,
      spentUsd: snapshot.globalSpendUsd,
      estimatedCostUsd,
    });
    throw new AppError(503, "GLOBAL_SPEND_CAP", "The server monthly budget has been reached. Try again later.");
  }
}

/** Spend-cap guard with an auditable denial event; external alerting is deployed by the operator. */
export function assertSpendCapAudited(
  store: Store,
  config: Pick<Config, "budgets">,
  user: UserRecord,
  estimatedCostUsd: number,
  context: { resourceType: string; resourceId: string; scope: "third_party_tts" | "third_party_llm" },
): void {
  assertSpendCap(store, config, user, estimatedCostUsd, (denial) => {
    store.audit({
      userId: user.id,
      action: "billing.spend_denied",
      resourceType: context.resourceType,
      resourceId: context.resourceId,
      metadata: { ...denial, scope: context.scope },
    });
  });
}
