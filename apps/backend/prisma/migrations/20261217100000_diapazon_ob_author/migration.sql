-- «Diapazon-OB» strategy: no schema change, only its assignment to the author "Brokers Killers".
-- Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"DIAPAZON_OB":"brokers"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"DIAPAZON_OB":"brokers"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
