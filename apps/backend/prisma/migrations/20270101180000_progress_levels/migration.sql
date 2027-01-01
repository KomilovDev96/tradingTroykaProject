-- Levels before the entry (20 / 30 / 50 % and one step left), for chosen strategies.
ALTER TABLE "SignalChannel" ADD COLUMN "progressStrategies" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "SignalChannel" ALTER COLUMN "progressStages" SET DEFAULT ARRAY['early', 'start', 'prepare', 'soon']::TEXT[];

-- The connected group gets SnR Strategy and the levels of every Brokers Killers strategy (the super admin can change it).
UPDATE "SignalChannel" SET "strategies" = array_append("strategies", 'SNR_STRATEGY') WHERE NOT ('SNR_STRATEGY' = ANY("strategies"));
UPDATE "SignalChannel" SET
  "progressOn" = true,
  "progressStages" = ARRAY['early', 'start', 'prepare', 'soon']::TEXT[],
  "progressStrategies" = ARRAY['FIBO_QM', 'FIBO_QM_H1', 'FIBO_QM_H4', 'FIBO_QM_M5', 'SR_ZONE', 'ZONA_SHAM', 'TREND_FIBO', 'SNR_STRATEGY']::TEXT[];
