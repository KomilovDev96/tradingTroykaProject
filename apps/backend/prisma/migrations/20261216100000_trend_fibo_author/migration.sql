-- «Trend + Fibo» strategy: no schema change, only its assignment to the author "Brokers Killers".
-- Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"TREND_FIBO":"brokers"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"TREND_FIBO":"brokers"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
