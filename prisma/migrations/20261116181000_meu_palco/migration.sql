-- CreateEnum
CREATE TYPE "AgendaEventStatus" AS ENUM ('PLANNED', 'DONE', 'CANCELED');

-- CreateEnum
CREATE TYPE "AgendaExpenseCategory" AS ENUM ('TRANSPORT', 'FOOD', 'LODGING', 'EQUIPMENT', 'MAINTENANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "MusicianCardFileType" AS ENUM ('PNG', 'JPG', 'PDF');

-- CreateTable
CREATE TABLE "AgendaEvent" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT,
    "venueName" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "status" "AgendaEventStatus" NOT NULL DEFAULT 'PLANNED',
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "fee" DECIMAL(12,2),
    "feeReceivedAt" TIMESTAMP(3),
    "notes" TEXT,
    "bookingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgendaEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaExpense" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "category" "AgendaExpenseCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "date" DATE NOT NULL,

    CONSTRAINT "AgendaExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaShare" (
    "musicianId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaShare_pkey" PRIMARY KEY ("musicianId")
);

-- CreateTable
CREATE TABLE "MusicianCard" (
    "musicianId" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileType" "MusicianCardFileType" NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MusicianCard_pkey" PRIMARY KEY ("musicianId")
);

-- CreateTable
CREATE TABLE "MonthlyNotice" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlyNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgendaEvent_bookingId_key" ON "AgendaEvent"("bookingId");

-- CreateIndex
CREATE INDEX "AgendaEvent_musicianId_date_idx" ON "AgendaEvent"("musicianId", "date");

-- CreateIndex
CREATE INDEX "AgendaExpense_eventId_date_idx" ON "AgendaExpense"("eventId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AgendaShare_slug_key" ON "AgendaShare"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyNotice_musicianId_monthKey_key" ON "MonthlyNotice"("musicianId", "monthKey");

-- AddForeignKey
ALTER TABLE "AgendaEvent" ADD CONSTRAINT "AgendaEvent_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "Musician"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaEvent" ADD CONSTRAINT "AgendaEvent_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaExpense" ADD CONSTRAINT "AgendaExpense_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "AgendaEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaShare" ADD CONSTRAINT "AgendaShare_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "Musician"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusicianCard" ADD CONSTRAINT "MusicianCard_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "Musician"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyNotice" ADD CONSTRAINT "MonthlyNotice_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "Musician"("id") ON DELETE CASCADE ON UPDATE CASCADE;
