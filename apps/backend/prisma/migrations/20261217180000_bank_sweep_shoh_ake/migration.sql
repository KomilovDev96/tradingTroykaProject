-- «Bank manipulyatsiyasi» (BANK_SWEEP): no schema change (strategy columns are plain strings). Only the author "Shoh ake" and the
-- strategy -> author assignment. Activation stays OFF for everyone (no StrategyActivation row = OFF).
INSERT INTO "Author" ("id", "name", "bio", "color", "sortOrder") VALUES
  ('shoh', 'Shoh ake', 'Трейдер и блогер (Ake FX): стратегия «Банк манипуляция» — охота банков за ликвидностью и короткий стоп.', '#13c2c2', 4)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"BANK_SWEEP":"shoh"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"BANK_SWEEP":"shoh"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
