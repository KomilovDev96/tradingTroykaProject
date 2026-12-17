-- «Часовая тройка» (HOURLY_TROIKA): no schema change (strategy columns are plain strings).
-- Only the strategy -> author assignment (the Troika team, "team" exists already). Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"HOURLY_TROIKA":"team"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"HOURLY_TROIKA":"team"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
