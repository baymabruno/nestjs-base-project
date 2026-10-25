-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "bans" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[];

-- CreateTable
CREATE TABLE "hero_ban_stats" (
    "patch_id" SMALLINT NOT NULL,
    "source" "match_source" NOT NULL,
    "rank_bracket" SMALLINT NOT NULL,
    "hero_id" SMALLINT NOT NULL,
    "bans" INTEGER NOT NULL,

    CONSTRAINT "hero_ban_stats_pkey" PRIMARY KEY ("patch_id","source","rank_bracket","hero_id")
);

-- CreateTable
CREATE TABLE "ban_sample_stats" (
    "patch_id" SMALLINT NOT NULL,
    "source" "match_source" NOT NULL,
    "rank_bracket" SMALLINT NOT NULL,
    "matches" INTEGER NOT NULL,

    CONSTRAINT "ban_sample_stats_pkey" PRIMARY KEY ("patch_id","source","rank_bracket")
);

