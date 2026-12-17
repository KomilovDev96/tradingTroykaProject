-- «Diapazon-OB» strategy removed from the app. No schema change: its per-account switches and its author assignment go away.
-- Trade rows that may exist are kept (history).
DELETE FROM "StrategyActivation" WHERE "strategy" = 'DIAPAZON_OB';

UPDATE "AppSetting"
  SET "value" = (("value")::jsonb - 'DIAPAZON_OB')::text, "updatedAt" = CURRENT_TIMESTAMP
  WHERE "key" = 'strategy.authors';
