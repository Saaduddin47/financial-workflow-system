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
