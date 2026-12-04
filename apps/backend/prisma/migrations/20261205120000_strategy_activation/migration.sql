-- Per-account on/off switch per strategy. No row = OFF, so every existing and every new account
-- starts with all strategies switched off.
CREATE TABLE "StrategyActivation" (
    "accountId" TEXT NOT NULL,
    "strategy" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyActivation_pkey" PRIMARY KEY ("accountId","strategy")
);

CREATE INDEX "StrategyActivation_strategy_enabled_idx" ON "StrategyActivation"("strategy", "enabled");

ALTER TABLE "StrategyActivation" ADD CONSTRAINT "StrategyActivation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
