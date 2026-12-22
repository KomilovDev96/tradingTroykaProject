-- «30мин Тройка» (TROYKA_30): no schema change. Only the strategy -> author assignment (Команда «Тройка»). Activation stays OFF.
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"TROYKA_30":"team"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"TROYKA_30":"team"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
