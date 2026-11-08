-- AlterEnum
ALTER TYPE "bf6_meta_window" ADD VALUE 'total';

-- AlterTable
ALTER TABLE "bf6_player_weapon_snapshots" ADD COLUMN     "d_hipfire_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "d_multi_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "d_scoped_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "d_spawns" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "hipfire_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "multi_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "scoped_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "spawns" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "bf6_weapon_meta_summary" ADD COLUMN     "hipfire_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "multi_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "scoped_kills" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "spawns" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "bf6_weapon_specs" ADD COLUMN     "ads_spread" DOUBLE PRECISION,
ADD COLUMN     "ads_spread_per_shot" DOUBLE PRECISION,
ADD COLUMN     "hip_spread" DOUBLE PRECISION,
ADD COLUMN     "hip_spread_per_shot" DOUBLE PRECISION,
ADD COLUMN     "recoil" DOUBLE PRECISION,
ADD COLUMN     "recoil_variation" DOUBLE PRECISION;

