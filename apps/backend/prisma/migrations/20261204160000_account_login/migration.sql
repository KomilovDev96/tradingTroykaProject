-- Sign in with a login instead of an email; the email becomes optional.
ALTER TABLE "Account" ADD COLUMN "login" TEXT;
UPDATE "Account" SET "login" = "email";
ALTER TABLE "Account" ALTER COLUMN "login" SET NOT NULL;
CREATE UNIQUE INDEX "Account_login_key" ON "Account"("login");
ALTER TABLE "Account" ALTER COLUMN "email" DROP NOT NULL;
-- Values that are not real emails (e.g. the super admin "admin") were logins all along.
UPDATE "Account" SET "email" = NULL WHERE position('@' in "email") = 0;
