ALTER TABLE "SignalChannel" ADD COLUMN "dailySent" TEXT, ADD COLUMN "reportHour" INTEGER NOT NULL DEFAULT 6;
-- Channels that already get the weekly report get the daily one too.
UPDATE "SignalChannel" SET "events" = array_append("events", 'daily') WHERE 'weekly' = ANY("events") AND NOT 'daily' = ANY("events");
