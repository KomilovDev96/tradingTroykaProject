-- «Fibo QM» on 1-hour, 4-hour and 5-minute candles: three more strategies of the same author (Brokers Killers).
-- No schema change (strategy columns are plain strings). Activation stays OFF for everyone.
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"FIBO_QM_H1":"brokers","FIBO_QM_H4":"brokers","FIBO_QM_M5":"brokers"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE
  SET "value" = (("AppSetting"."value")::jsonb || '{"FIBO_QM_H1":"brokers","FIBO_QM_H4":"brokers","FIBO_QM_M5":"brokers"}'::jsonb)::text,
      "updatedAt" = CURRENT_TIMESTAMP;
