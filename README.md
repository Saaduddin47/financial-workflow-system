# Financial Workflow System

A web platform for employee expenses, invoice processing, multilevel approvals, department budgets and reimbursements.

**Status:** in development.

## What works today

- **People:** employees, departments, reporting lines and profiles, with access based on role.
- **Expenses:** drafts, PDF, JPEG and PNG receipts, submission and withdrawal. Drafts are private. Submitted expenses are visible to the employee's managers, finance and administrators.
- **Policies:** limits per expense or per period, required receipts and submission deadlines, by category and role. Each rule either blocks submission or flags the expense for reviewers.
- **Duplicate checks:** a repeated invoice is blocked. A reused document or a matching purchase is flagged.
- **Approvals:** each expense goes to the employee's manager, then a senior manager for larger amounts, then finance. Reviewers can approve, reject or ask a question, and nobody can review their own expense. Administrators set the amounts and deadlines.
- **Escalation:** an overdue approval moves to someone more senior.
- **Vendors and invoices:** finance records each vendor invoice with its document, and a colleague verifies it. The same invoice cannot be entered twice, and similar ones are flagged.
- **Expense matching:** an invoice that an employee already paid is settled with their expense, so it is not paid twice.
- **Payments and reimbursements:** nobody who approved an expense or verified an invoice can also release its payment. Each payment keeps its method, date and transaction reference, and employees can follow their own.
- **Budgets:** finance sets monthly, quarterly and yearly budgets for each department, by calendar year. Approved expenses and verified invoices count from the moment of approval, on the date of the expense or invoice. Paid, approved and in-review amounts are shown separately.
- **Budget alerts:** finance and the department's managers are told when a budget reaches its warning level (80% unless changed) and when it is used up. Reviewers see the effect on the budget before they decide. Going over a budget never blocks an approval.
- **Notifications:** people are told in the app and by email when they need to act, a decision is made, an expense is paid or a budget runs low.
- **Dashboard and reports:** finance and managers see department spending over the last twelve months. There are reports by employee, department, invoice, reimbursement and budget for any period, with PDF and Excel exports. Managers only see their own people and departments.
- **Audit trail:** every change is recorded, and the database rejects edits to past entries. Finance can search the financial history, and only administrators see accounts, sign-ins and IP addresses. The contents of private drafts stay hidden. Every export is recorded too.

The app records payments but does not move money.

## Stack

- React and Vite frontend
- NestJS API with Prisma and PostgreSQL
- Redis and BullMQ for background jobs
- MinIO for S3-compatible document storage

## Local setup

Requires Node.js 22.12 or later and Docker.

1. Copy `.env.example` to `.env`.
2. Run `npm install`.
3. Run `npm run services:up` to start PostgreSQL, Redis, MinIO and Mailpit.
4. Run `npm run build:shared`, then `npm run db:generate -w @finance/api`.
5. Run `npm run db:deploy -w @finance/api` to create the tables, and `npm run db:seed -w @finance/api` to add demo users. The seed command prints the demo password.
6. In separate terminals, run `npm run dev -w @finance/api` and `npm run dev -w @finance/web`. Once the API has started, run `npm run dev:worker -w @finance/api` in a third one. It sends emails and escalates overdue approvals.
7. Open http://localhost:5180 and sign in as `engineer@finance.example`, `eng.manager@finance.example`, `finance.one@finance.example`, `finance.two@finance.example` or `admin@finance.example`.

Emails are not delivered to anyone. Read them at http://localhost:8025.

All demo people are fictional, and their password is for local use only.

Stored documents are encrypted with `S3_ENCRYPTION_KEY`. They cannot be read again if that key is lost or changed.

## Checks

- `npm run lint`
- `npm run typecheck`
- `npm test` (needs the local services; uses a separate `finance_test` database)
