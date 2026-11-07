-- CreateEnum
CREATE TYPE "bf6_platform" AS ENUM ('PC', 'PSN', 'XBOX');

-- CreateEnum
CREATE TYPE "bf6_player_source" AS ENUM ('SEED', 'DICTIONARY', 'SERVER_OWNER', 'SEARCH');

-- CreateEnum
CREATE TYPE "bf6_priority_tier" AS ENUM ('NEW', 'DAILY', 'WEEKLY', 'MONTHLY', 'GONE');

-- CreateEnum
CREATE TYPE "bf6_meta_window" AS ENUM ('24h', '7d');

-- CreateEnum
CREATE TYPE "bf6_discovery_kind" AS ENUM ('PREFIX', 'NAME');

-- CreateEnum
CREATE TYPE "bf6_task_status" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "bf6_players" (
    "id" BIGINT NOT NULL,
    "nucleus_id" BIGINT,
    "platform" "bf6_platform" NOT NULL,
    "name" TEXT,
    "source" "bf6_player_source" NOT NULL,
    "priority_tier" "bf6_priority_tier" NOT NULL DEFAULT 'NEW',
    "next_check_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_checked_at" TIMESTAMPTZ,
    "last_active_at" TIMESTAMPTZ,
    "total_kills_snapshot" BIGINT,
    "weapon_totals" JSONB,
    "failures" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bf6_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bf6_player_weapon_snapshots" (
    "player_id" BIGINT NOT NULL,
    "weapon_id" TEXT NOT NULL,
    "taken_at" TIMESTAMPTZ NOT NULL,
    "period_start" TIMESTAMPTZ NOT NULL,
    "kills" INTEGER NOT NULL,
    "headshot_kills" INTEGER NOT NULL,
    "shots_fired" BIGINT NOT NULL,
    "shots_hit" BIGINT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "damage" BIGINT NOT NULL,
    "d_kills" INTEGER NOT NULL,
    "d_headshot_kills" INTEGER NOT NULL,
    "d_shots_fired" INTEGER NOT NULL,
    "d_shots_hit" INTEGER NOT NULL,
    "d_seconds" INTEGER NOT NULL,
    "d_damage" BIGINT NOT NULL,

    CONSTRAINT "bf6_player_weapon_snapshots_pkey" PRIMARY KEY ("player_id","weapon_id","taken_at")
);

-- CreateTable
CREATE TABLE "bf6_weapon_meta_summary" (
    "window" "bf6_meta_window" NOT NULL,
    "weapon_id" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ NOT NULL,
    "window_end" TIMESTAMPTZ NOT NULL,
    "players" INTEGER NOT NULL,
    "sample_players" INTEGER NOT NULL,
    "minutes" DOUBLE PRECISION NOT NULL,
    "kills" INTEGER NOT NULL,
    "headshot_kills" INTEGER NOT NULL,
    "shots_fired" BIGINT NOT NULL,
    "shots_hit" BIGINT NOT NULL,
    "damage" BIGINT NOT NULL,
    "pick_rate" DOUBLE PRECISION NOT NULL,
    "usage_rate" DOUBLE PRECISION NOT NULL,
    "kpm" DOUBLE PRECISION NOT NULL,
    "adjusted_kpm" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "headshot_rate" DOUBLE PRECISION,
    "significant" BOOLEAN NOT NULL,
    "score" SMALLINT,
    "tier" TEXT,
    "computed_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bf6_weapon_meta_summary_pkey" PRIMARY KEY ("window","weapon_id")
);

-- CreateTable
CREATE TABLE "bf6_discovery_tasks" (
    "id" BIGSERIAL NOT NULL,
    "kind" "bf6_discovery_kind" NOT NULL,
    "term" TEXT NOT NULL,
    "platform" "bf6_platform" NOT NULL,
    "source" "bf6_player_source" NOT NULL,
    "status" "bf6_task_status" NOT NULL DEFAULT 'PENDING',
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "found" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "done_at" TIMESTAMPTZ,

    CONSTRAINT "bf6_discovery_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bf6_rate_limits" (
    "name" TEXT NOT NULL,
    "next_slot_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bf6_rate_limits_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "bf6_seasons" (
    "name" TEXT NOT NULL,
    "number" SMALLINT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL,
    "ended_at" TIMESTAMPTZ,

    CONSTRAINT "bf6_seasons_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "bf6_weapons" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "image" TEXT,
    "spec_id" TEXT,

    CONSTRAINT "bf6_weapons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bf6_weapon_specs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "class" TEXT NOT NULL,
    "rpm" DOUBLE PRECISION NOT NULL,
    "damages" DOUBLE PRECISION[],
    "distances" DOUBLE PRECISION[],
    "pellets" SMALLINT NOT NULL,
    "mag_size" SMALLINT NOT NULL,
    "velocity" DOUBLE PRECISION NOT NULL,
    "reload_seconds" DOUBLE PRECISION,
    "reload_empty_seconds" DOUBLE PRECISION,
    "deploy_seconds" DOUBLE PRECISION,
    "ammo" TEXT,
    "version" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bf6_weapon_specs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bf6_players_priority_tier_next_check_at_idx" ON "bf6_players"("priority_tier", "next_check_at");

-- CreateIndex
CREATE INDEX "bf6_player_weapon_snapshots_taken_at_idx" ON "bf6_player_weapon_snapshots"("taken_at");

-- CreateIndex
CREATE INDEX "bf6_discovery_tasks_status_next_attempt_at_idx" ON "bf6_discovery_tasks"("status", "next_attempt_at");

-- CreateIndex
CREATE UNIQUE INDEX "bf6_discovery_tasks_kind_platform_term_key" ON "bf6_discovery_tasks"("kind", "platform", "term");

-- AddForeignKey
ALTER TABLE "bf6_player_weapon_snapshots" ADD CONSTRAINT "bf6_player_weapon_snapshots_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "bf6_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

