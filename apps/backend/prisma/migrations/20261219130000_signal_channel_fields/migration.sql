-- What the entry post of a channel shows.
ALTER TABLE "SignalChannel" ADD COLUMN "fields" TEXT[] DEFAULT ARRAY['chart', 'stop', 'targets', 'time', 'disclaimer']::TEXT[];
