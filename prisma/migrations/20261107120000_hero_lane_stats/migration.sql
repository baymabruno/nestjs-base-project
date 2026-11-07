-- CreateTable
CREATE TABLE "hero_lane_stats" (
    "hero_id" SMALLINT NOT NULL,
    "position" SMALLINT NOT NULL,
    "matches" INTEGER NOT NULL,
    "stomp_wins" INTEGER NOT NULL,
    "wins" INTEGER NOT NULL,
    "draws" INTEGER NOT NULL,
    "losses" INTEGER NOT NULL,
    "stomp_losses" INTEGER NOT NULL,
    "partners" SMALLINT[],
    "strong_against" SMALLINT[],
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "hero_lane_stats_pkey" PRIMARY KEY ("hero_id","position")
);
