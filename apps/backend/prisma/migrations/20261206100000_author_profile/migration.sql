-- Author profile: longer "about" text and social links (JSON object with whitelisted keys, validated by the API).
ALTER TABLE "Author" ADD COLUMN "about" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Author" ADD COLUMN "socials" JSONB NOT NULL DEFAULT '{}';
