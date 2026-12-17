-- «TR Trend Fibo» (TR_FIBO) of the anonymous author: no schema change (strategy columns are plain strings).
-- Only the strategy -> author assignment ("anon" exists already). Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"TR_FIBO":"anon"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"TR_FIBO":"anon"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
