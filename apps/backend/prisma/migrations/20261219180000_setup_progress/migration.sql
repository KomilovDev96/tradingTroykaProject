ALTER TABLE "SignalChannel" ADD COLUMN "progressOn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SignalChannel" ADD COLUMN "progressStages" TEXT[] DEFAULT ARRAY['start', 'prepare', 'soon']::TEXT[];

CREATE TABLE "SignalProgress" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "strategy" TEXT NOT NULL,
  "symbol" TEXT NOT NULL,
  "episode" TEXT NOT NULL,
  "direction" TEXT,
  "stage" TEXT NOT NULL,
  "step" INTEGER NOT NULL,
  "total" INTEGER NOT NULL,
  "messageId" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SignalProgress_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SignalProgress_channelId_strategy_symbol_episode_stage_key" ON "SignalProgress"("channelId", "strategy", "symbol", "episode", "stage");
CREATE INDEX "SignalProgress_strategy_symbol_createdAt_idx" ON "SignalProgress"("strategy", "symbol", "createdAt");
CREATE INDEX "SignalProgress_channelId_createdAt_idx" ON "SignalProgress"("channelId", "createdAt");
ALTER TABLE "SignalProgress" ADD CONSTRAINT "SignalProgress_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SignalChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
