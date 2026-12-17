-- «Kunlik Bias» (daily bias, the three-floor model): no schema change. Trade.strategy and StrategyActivation.strategy are
-- plain strings. Only the author "Аноним" and the strategy -> author assignment.
-- Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "Author" ("id", "name", "bio", "color", "sortOrder") VALUES
  ('anon', 'Аноним', 'Автор не раскрыт: стратегия по видеоуроку о дневном направлении (Daily Bias), тени дня и точке входа.', '#8c8c8c', 3)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"KUNLIK_BIAS":"anon"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"KUNLIK_BIAS":"anon"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
