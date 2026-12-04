-- Telegram Mini App sign-in: the Telegram user id an account is linked to (never grants a role).
ALTER TABLE "Account" ADD COLUMN "telegramId" TEXT;
ALTER TABLE "Account" ADD COLUMN "telegramUsername" TEXT;
CREATE UNIQUE INDEX "Account_telegramId_key" ON "Account"("telegramId");
