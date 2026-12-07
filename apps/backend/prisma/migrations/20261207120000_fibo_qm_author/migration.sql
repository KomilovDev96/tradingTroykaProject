-- «Fibo QM» strategy (from the Brokers Killers video lesson). Trade.strategy and StrategyActivation.strategy are
-- plain strings, so no schema change: only the author "Brokers Killers" and the strategy -> author assignment.
-- Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "Author" ("id", "name", "bio", "color", "sortOrder") VALUES
  ('brokers', 'Brokers Killers', 'Разбор структуры рынка по видеоурокам: QM, Фибоначчи, OB, IMB и ликвидность.', '#e0a62b', 2)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"FIBO_QM":"brokers"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"FIBO_QM":"brokers"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
