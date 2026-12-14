CREATE TABLE "SignalChannel" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "language" TEXT NOT NULL DEFAULT 'uz',
    "strategies" TEXT[],
    "symbols" TEXT[],
    "events" TEXT[],
    "lastError" TEXT,
    "weeklySent" TEXT,
    "monthlySent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SignalChannel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SignalPost" (
    "channelId" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "messageId" INTEGER NOT NULL,
    "lastStop" DECIMAL(65,30) NOT NULL,
    "lastTargets" INTEGER NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SignalPost_pkey" PRIMARY KEY ("channelId", "signalId")
);

CREATE UNIQUE INDEX "SignalChannel_chatId_key" ON "SignalChannel"("chatId");
CREATE INDEX "SignalPost_closed_idx" ON "SignalPost"("closed");

ALTER TABLE "SignalPost" ADD CONSTRAINT "SignalPost_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SignalChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
