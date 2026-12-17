-- The candle cheat sheet page is opened per account by the super admin; nobody has it by default.
ALTER TABLE "Account" ADD COLUMN "cheatSheet" BOOLEAN NOT NULL DEFAULT false;
