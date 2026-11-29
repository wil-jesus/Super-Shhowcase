-- AlterTable
ALTER TABLE "Musician" ADD COLUMN     "instagramUrl" TEXT,
ADD COLUMN     "youtubeUrl" TEXT;

-- CreateTable
CREATE TABLE "playing_with_neon" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "value" DOUBLE PRECISION,

    CONSTRAINT "playing_with_neon_pkey" PRIMARY KEY ("id")
);
