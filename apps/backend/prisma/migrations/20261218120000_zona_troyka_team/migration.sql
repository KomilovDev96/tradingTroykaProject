-- «Zona + Troyka» (ZONA_TROYKA): no schema change (strategy columns are plain strings).
-- Only the strategy -> author assignment (the Troika team, "team" exists already). Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"ZONA_TROYKA":"team"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"ZONA_TROYKA":"team"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
