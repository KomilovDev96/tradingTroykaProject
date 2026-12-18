CREATE TABLE "BotMessage" (
  "id" TEXT NOT NULL,
  "chatId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "hasImage" BOOLEAN NOT NULL DEFAULT false,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BotMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BotMessage_createdAt_idx" ON "BotMessage"("createdAt");
CREATE INDEX "BotMessage_chatId_createdAt_idx" ON "BotMessage"("chatId", "createdAt");
