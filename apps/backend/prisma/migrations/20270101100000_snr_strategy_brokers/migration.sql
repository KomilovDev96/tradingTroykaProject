-- «SnR Strategy» (SNR_STRATEGY): no schema change. Only the strategy -> author assignment (Brokers Killers). Activation stays OFF.
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"SNR_STRATEGY":"brokers"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"SNR_STRATEGY":"brokers"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
