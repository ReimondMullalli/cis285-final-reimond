-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'CLOSE_GROUP';
ALTER TYPE "ActivityType" ADD VALUE 'REOPEN_GROUP';

-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "closedAt" TIMESTAMP(3);
