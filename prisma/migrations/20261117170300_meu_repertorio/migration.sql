-- CreateEnum
CREATE TYPE "RepertoireColor" AS ENUM ('ROSE', 'VIOLET', 'BLUE', 'TEAL', 'GREEN', 'AMBER', 'RED', 'SLATE');

-- CreateTable
CREATE TABLE "RepertoireFolder" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" "RepertoireColor" NOT NULL DEFAULT 'VIOLET',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepertoireFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepertoireSong" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "folderId" TEXT,
    "title" TEXT NOT NULL,
    "artist" TEXT,
    "musicalKey" TEXT,
    "content" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepertoireSong_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RepertoireFolder_musicianId_position_idx" ON "RepertoireFolder"("musicianId", "position");

-- CreateIndex
CREATE INDEX "RepertoireSong_musicianId_folderId_position_idx" ON "RepertoireSong"("musicianId", "folderId", "position");

-- CreateIndex
CREATE INDEX "RepertoireSong_musicianId_deletedAt_position_idx" ON "RepertoireSong"("musicianId", "deletedAt", "position");

-- AddForeignKey
ALTER TABLE "RepertoireFolder" ADD CONSTRAINT "RepertoireFolder_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "Musician"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepertoireSong" ADD CONSTRAINT "RepertoireSong_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "Musician"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepertoireSong" ADD CONSTRAINT "RepertoireSong_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "RepertoireFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
