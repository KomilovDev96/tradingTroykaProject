-- «SNR-Kvazimodo» and «Bias-SNR» strategies of the anonymous author: no schema change (strategy columns are plain strings).
-- Only the strategy -> author assignment ("anon" exists since the previous migration). Activation stays OFF for everyone.
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"SNR_KVAZIMODO":"anon","BIAS_SNR":"anon"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"SNR_KVAZIMODO":"anon","BIAS_SNR":"anon"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
