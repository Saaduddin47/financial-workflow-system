# Financial Workflow System

A web platform for employee expenses, invoice processing, multilevel approvals, department budgets and reimbursements.

**Status:** in development.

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
6. In separate terminals, run `npm run dev -w @finance/api` and `npm run dev -w @finance/web`.
7. Open http://localhost:5180 and sign in as `engineer@finance.example`, `eng.manager@finance.example`, `finance.one@finance.example` or `admin@finance.example`.

All demo people are fictional, and their password is for local use only.

## Checks

- `npm run lint`
- `npm run typecheck`
- `npm test` (needs the local services; uses a separate `finance_test` database)
