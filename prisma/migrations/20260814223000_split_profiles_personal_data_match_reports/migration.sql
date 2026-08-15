-- Profiles (público / stats / cápsulas)
CREATE TABLE "profiles" (
    "user_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "capsules_json" JSONB NOT NULL DEFAULT '{"activeSlotIndex":0,"slots":[{"slotIndex":0,"modelId":"capsule_default"},{"slotIndex":1,"modelId":"capsule_red"},{"slotIndex":2,"modelId":"capsule_blue"},{"slotIndex":3,"modelId":"capsule_green"}]}',
    "matches_played" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "draws" INTEGER NOT NULL DEFAULT 0,
    "losses" INTEGER NOT NULL DEFAULT 0,
    "disconnects" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("user_id")
);

CREATE UNIQUE INDEX "profiles_display_name_key" ON "profiles"("display_name");

-- Personal data (PII)
CREATE TABLE "personal_data" (
    "user_id" UUID NOT NULL,
    "phone" TEXT,
    "birth_date" DATE,
    "country_code" TEXT,
    "continent" TEXT NOT NULL DEFAULT 'europe',
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "personal_data_pkey" PRIMARY KEY ("user_id")
);

CREATE INDEX "personal_data_continent_idx" ON "personal_data"("continent");

-- Match reports
CREATE TABLE "match_reports" (
    "id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "client_match_id" TEXT NOT NULL,
    "end_reason" TEXT NOT NULL,
    "is_ranked" BOOLEAN NOT NULL,
    "result" TEXT NOT NULL,
    "team_a_score" INTEGER NOT NULL,
    "team_b_score" INTEGER NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'OneVsOne',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "match_reports_reporter_user_id_created_at_idx" ON "match_reports"("reporter_user_id", "created_at");
CREATE UNIQUE INDEX "match_reports_client_match_id_reporter_user_id_key" ON "match_reports"("client_match_id", "reporter_user_id");

-- Copiar datos existentes desde users (8.4/8.5)
INSERT INTO "profiles" ("user_id", "display_name", "capsules_json", "updated_at")
SELECT "id", "display_name", "capsules_json", CURRENT_TIMESTAMP
FROM "users";

INSERT INTO "personal_data" ("user_id", "continent", "updated_at")
SELECT "id", 'europe', CURRENT_TIMESTAMP
FROM "users";

-- FKs
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "personal_data" ADD CONSTRAINT "personal_data_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "match_reports" ADD CONSTRAINT "match_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Quitar columnas movidas de users
DROP INDEX IF EXISTS "users_display_name_key";
ALTER TABLE "users" DROP COLUMN IF EXISTS "display_name";
ALTER TABLE "users" DROP COLUMN IF EXISTS "capsules_json";
ALTER TABLE "users" DROP COLUMN IF EXISTS "region_code";
ALTER TABLE "users" DROP COLUMN IF EXISTS "matches_played";
ALTER TABLE "users" DROP COLUMN IF EXISTS "wins";
ALTER TABLE "users" DROP COLUMN IF EXISTS "draws";
ALTER TABLE "users" DROP COLUMN IF EXISTS "losses";
ALTER TABLE "users" DROP COLUMN IF EXISTS "disconnects";
ALTER TABLE "users" DROP COLUMN IF EXISTS "points";
