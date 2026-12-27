-- CreateEnum
CREATE TYPE "ApprovalLevel" AS ENUM ('MANAGER', 'SENIOR_MANAGER', 'FINANCE');

-- CreateEnum
CREATE TYPE "ApprovalStepStatus" AS ENUM ('WAITING', 'PENDING', 'APPROVED', 'REJECTED', 'INFO_REQUESTED', 'SKIPPED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('APPROVAL_NEEDED', 'INFO_REQUESTED', 'EXPENSE_APPROVED', 'EXPENSE_REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ExpenseStatus" ADD VALUE 'INFO_REQUESTED';
ALTER TYPE "ExpenseStatus" ADD VALUE 'APPROVED';
ALTER TYPE "ExpenseStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "submissionNote" TEXT;

-- CreateTable
CREATE TABLE "ApprovalRule" (
    "level" "ApprovalLevel" NOT NULL,
    "minAmount" DECIMAL(14,2) NOT NULL,
    "dueHours" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalRule_pkey" PRIMARY KEY ("level")
);

-- CreateTable
CREATE TABLE "ApprovalStep" (
    "id" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "level" "ApprovalLevel" NOT NULL,
    "status" "ApprovalStepStatus" NOT NULL DEFAULT 'WAITING',
    "approverId" UUID,
    "poolRole" "Role",
    "dueAt" TIMESTAMPTZ(3),
    "escalatedAt" TIMESTAMPTZ(3),
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "comment" TEXT,
    "superseded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "expenseId" UUID,
    "readAt" TIMESTAMPTZ(3),
    "emailedAt" TIMESTAMPTZ(3),
    "emailAttempts" INTEGER NOT NULL DEFAULT 0,
    "nextEmailAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ApprovalStep_approverId_status_idx" ON "ApprovalStep"("approverId", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_decidedById_idx" ON "ApprovalStep"("decidedById");

-- CreateIndex
CREATE INDEX "ApprovalStep_status_dueAt_idx" ON "ApprovalStep"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_expenseId_round_position_key" ON "ApprovalStep"("expenseId", "round", "position");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_expenseId_idx" ON "Notification"("expenseId");

-- CreateIndex
CREATE INDEX "Notification_emailedAt_nextEmailAt_idx" ON "Notification"("emailedAt", "nextEmailAt");

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A step belongs to one person or to one group, never both.
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_one_assignee"
  CHECK (("approverId" IS NULL) <> ("poolRole" IS NULL));

-- Every level needs a rule. Administrators can change these values in the app.
INSERT INTO "ApprovalRule" ("level", "minAmount", "dueHours") VALUES
  ('MANAGER', 0, 48),
  ('SENIOR_MANAGER', 25000, 48),
  ('FINANCE', 0, 72);

-- Expenses submitted before approvals existed have no reviewers, so their owners submit them again.
DELETE FROM "ExpenseFinding" f USING "Expense" e
  WHERE f."expenseId" = e."id" AND e."status" = 'SUBMITTED';
UPDATE "Expense" SET "status" = 'DRAFT', "submittedAt" = NULL, "departmentId" = NULL
  WHERE "status" = 'SUBMITTED';
