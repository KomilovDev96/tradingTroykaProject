-- Consent to the user terms and privacy policy: which version an account accepted and when.
ALTER TABLE "Account" ADD COLUMN "termsVersion" TEXT;
ALTER TABLE "Account" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
