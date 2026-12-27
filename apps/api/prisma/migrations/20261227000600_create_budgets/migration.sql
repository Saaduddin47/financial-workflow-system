-- CreateEnum
CREATE TYPE "BudgetState" AS ENUM ('OK', 'WARNING', 'FULL');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'BUDGET_ALERT';

-- DropIndex
DROP INDEX "Expense_departmentId_idx";

-- DropIndex
DROP INDEX "Invoice_departmentId_idx";

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "link" TEXT;

-- CreateTable
CREATE TABLE "Budget" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "period" "PolicyPeriod" NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "warnAt" INTEGER NOT NULL,
    "announced" "BudgetState" NOT NULL DEFAULT 'OK',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Budget_departmentId_period_startsOn_key" ON "Budget"("departmentId", "period", "startsOn");

-- CreateIndex
CREATE INDEX "Expense_departmentId_expenseDate_idx" ON "Expense"("departmentId", "expenseDate");

-- CreateIndex
CREATE INDEX "Invoice_departmentId_invoiceDate_idx" ON "Invoice"("departmentId", "invoiceDate");

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Budget"
    ADD CONSTRAINT "Budget_amount_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "Budget_warnAt_check" CHECK ("warnAt" BETWEEN 1 AND 99),
    ADD CONSTRAINT "Budget_dates_check" CHECK ("endsOn" > "startsOn");

-- Everything a department has spent or asked to spend, on the date it was spent. Drafts and
-- rejected items are left out. So are matched invoices, because their expense is already here.
CREATE VIEW "DepartmentSpending" AS
SELECT
    e."id",
    'EXPENSE' AS "kind",
    e."departmentId",
    e."categoryId",
    e."expenseDate" AS "spentOn",
    e."amount",
    CASE
        WHEN e."status" <> 'APPROVED' THEN 'REVIEW'
        WHEN p."status" = 'PAID' THEN 'PAID'
        ELSE 'APPROVED'
    END AS "stage"
FROM "Expense" e
LEFT JOIN "Payment" p ON p."expenseId" = e."id"
WHERE e."departmentId" IS NOT NULL
    AND e."status" IN ('SUBMITTED', 'INFO_REQUESTED', 'APPROVED')
UNION ALL
SELECT
    i."id",
    'INVOICE' AS "kind",
    i."departmentId",
    NULL::uuid AS "categoryId",
    i."invoiceDate" AS "spentOn",
    i."amount",
    CASE
        WHEN i."status" = 'RECEIVED' THEN 'REVIEW'
        WHEN p."status" = 'PAID' THEN 'PAID'
        ELSE 'APPROVED'
    END AS "stage"
FROM "Invoice" i
LEFT JOIN "Payment" p ON p."invoiceId" = i."id"
WHERE i."status" IN ('RECEIVED', 'VERIFIED');
