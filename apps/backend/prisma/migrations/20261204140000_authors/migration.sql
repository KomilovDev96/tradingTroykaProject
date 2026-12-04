CREATE TABLE "Author" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bio" TEXT NOT NULL DEFAULT '',
    "avatar" TEXT,
    "color" TEXT NOT NULL DEFAULT '#1677ff',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Author_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Author" ("id", "name", "bio", "color", "sortOrder") VALUES
  ('team', 'Команда «Тройка»', 'Классические правила по свечам: понятные условия входа, стоп и сопровождение позиции.', '#1677ff', 0),
  ('ai', 'ИИ-аналитик', 'Языковая модель читает свечи, уровни, новости и календарь, объясняет решение словами.', '#d4a017', 1);

INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('strategy.authors', '{"TROYKA":"team","TROYKA_H1":"team","AI":"ai","AI_LONG":"ai"}', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
