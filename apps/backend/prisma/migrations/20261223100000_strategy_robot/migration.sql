-- The trading robot file attached to a strategy; hidden from users until the super admin switches it on.
CREATE TABLE "StrategyRobot" (
    "strategy" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "size" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyRobot_pkey" PRIMARY KEY ("strategy")
);
