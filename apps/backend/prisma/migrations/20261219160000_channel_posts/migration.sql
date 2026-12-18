CREATE TABLE "ChannelPost" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "image" BYTEA,
  "sendAt" TIMESTAMP(3) NOT NULL,
  "sentAt" TIMESTAMP(3),
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChannelPost_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChannelPost_sentAt_sendAt_idx" ON "ChannelPost"("sentAt", "sendAt");
ALTER TABLE "ChannelPost" ADD CONSTRAINT "ChannelPost_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SignalChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
