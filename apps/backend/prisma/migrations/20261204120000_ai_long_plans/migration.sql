-- AlterTable
ALTER TABLE "AiAnalysis" ADD COLUMN     "strategy" TEXT NOT NULL DEFAULT 'AI';

-- CreateTable
CREATE TABLE "AiLongPlan" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "symbol" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "setup" TEXT,
    "confidence" INTEGER,
    "holding" TEXT,
    "thesis" TEXT NOT NULL,
    "risks" TEXT,
    "entry" DECIMAL(65,30) NOT NULL,
    "stopLoss" DECIMAL(65,30) NOT NULL,
    "currentStop" DECIMAL(65,30) NOT NULL,
    "takeProfit1" DECIMAL(65,30) NOT NULL,
    "takeProfit2" DECIMAL(65,30) NOT NULL,
    "takeProfit3" DECIMAL(65,30) NOT NULL,
    "invalidation" DECIMAL(65,30),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "stage" INTEGER NOT NULL DEFAULT 0,
    "targetsHit" INTEGER NOT NULL DEFAULT 0,
    "filledAt" TIMESTAMP(3),
    "filledPrice" DECIMAL(65,30),
    "closedAt" TIMESTAMP(3),
    "exitPrice" DECIMAL(65,30),
    "pnlPoints" DECIMAL(65,30),
    "outcome" TEXT,
    "signalId" TEXT,
    "postmortem" TEXT,
    "events" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "AiLongPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiLongPlan_status_idx" ON "AiLongPlan"("status");

-- CreateIndex
CREATE INDEX "AiLongPlan_createdAt_idx" ON "AiLongPlan"("createdAt");

-- CreateIndex
CREATE INDEX "AiAnalysis_strategy_createdAt_idx" ON "AiAnalysis"("strategy", "createdAt");

