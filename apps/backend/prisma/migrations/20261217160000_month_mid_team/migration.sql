-- «Month Mid» strategy of the Troika team: no schema change (strategy columns are plain strings), only its assignment to the author "team".
-- Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"MONTH_MID":"team"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"MONTH_MID":"team"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
