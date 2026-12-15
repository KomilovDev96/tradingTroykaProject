-- «Zona + Sham» strategy: no schema change, only its assignment to the author "Brokers Killers".
-- Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"ZONA_SHAM":"brokers"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"ZONA_SHAM":"brokers"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
