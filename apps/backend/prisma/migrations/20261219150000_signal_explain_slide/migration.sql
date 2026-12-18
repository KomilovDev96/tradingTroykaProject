ALTER TABLE "SignalChannel" ALTER COLUMN "fields" SET DEFAULT ARRAY['chart', 'explain', 'stop', 'targets', 'time', 'disclaimer']::TEXT[];
UPDATE "SignalChannel" SET "fields" = array_append("fields", 'explain') WHERE NOT 'explain' = ANY("fields");
