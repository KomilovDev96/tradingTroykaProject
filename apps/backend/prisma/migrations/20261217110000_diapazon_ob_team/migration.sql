-- «Diapazon-OB» strategy: moved from the author "Brokers Killers" to the Troika team ("team"). No schema change.
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"DIAPAZON_OB":"team"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"DIAPAZON_OB":"team"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
