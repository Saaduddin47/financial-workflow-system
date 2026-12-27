# Financial Workflow System

A web platform for employee expenses, invoice processing, multilevel approvals, department budgets and reimbursements.

**Live demo:** https://financial-workflow-system.vercel.app (see [Live demo on Vercel](#live-demo-on-vercel) for the accounts)

**Full documentation:** [Word](docs/Financial-Workflow-System-Documentation.docx) or [PDF](docs/Financial-Workflow-System-Documentation.pdf)

## What it does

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
- Docker Compose for the test and production environments, with Prometheus, Loki and Grafana for monitoring

## Local setup

Requires Node.js 22 (22.12 or later) and Docker.

1. Copy `.env.example` to `.env`.
2. Run `npm install`.
3. Run `npm run services:up` to start PostgreSQL, Redis, MinIO and Mailpit.
4. Run `npm run build:shared`, then `npm run db:generate -w @finance/api`.
5. Run `npm run db:deploy -w @finance/api` to create the tables, and `npm run db:seed -w @finance/api` to add demo users. The seed command prints the demo password.
6. In separate terminals, run `npm run dev -w @finance/api` and `npm run dev -w @finance/web`. Once the API has started, run `npm run dev:worker -w @finance/api` in a third one. It sends emails and escalates overdue approvals.
7. Open http://localhost:5180 and sign in as `engineer@finance.example`, `eng.manager@finance.example`, `finance.one@finance.example`, `finance.two@finance.example` or `admin@finance.example`.

Emails are not delivered to anyone. Read them at http://localhost:8025.

All demo people are fictional. Their password is public, so never use it for real accounts.

Stored documents are encrypted with `S3_ENCRYPTION_KEY`. They cannot be read again if that key is lost or changed.

## Checks

- `npm run lint`
- `npm run typecheck`
- `npm test` (needs the local services; uses a separate `finance_test` database)
- `npm run test:e2e` runs the whole app in a browser. It needs the test environment below, and once `npx playwright install chromium`.

## Environments

Development runs from the source code. Test and production run the same Docker images and differ only in their settings.

|             | Web app               | Email                 | Data                                        |
| ----------- | --------------------- | --------------------- | ------------------------------------------- |
| Development | http://localhost:5180 | http://localhost:8025 | Demo people                                 |
| Test        | http://localhost:5181 | http://localhost:8026 | Demo people                                 |
| Production  | http://localhost:8080 | http://localhost:8027 | Empty until you add the first administrator |

One command runs both. Call it with `node` directly:

```sh
node infra/manage.mjs create production            # once: writes settings with new random secrets
node infra/manage.mjs deploy production --build    # build this commit and deploy it
node infra/manage.mjs deploy production v1.0.0     # or deploy images that CI published
node infra/manage.mjs admin production --email you@example.com --name "Your Name"
node infra/manage.mjs status production
node infra/manage.mjs stop production              # keeps the data; deploy again to start
```

`admin` prints a one-time password for the first administrator, who adds everyone else in the app. Start with departments, people and expense categories (on the Policies page).

**Keep a copy of `environments/production.env` somewhere safe.** It is not in Git. Without its `S3_ENCRYPTION_KEY`, stored documents and their backups cannot be read.

### Deploy and roll back

A deployment backs up the data, updates the database, starts the new version and checks that it answers. If it does not, the version before is started again. The app is briefly unavailable while it restarts.

`node infra/manage.mjs rollback production` goes back one version. It does not change the data, so every migration has to work with the version before it: add first, and remove in a later release.

### Back up and restore

Each environment backs up its database and documents every 24 hours and keeps the last 14 in `backups/`.

```sh
node infra/manage.mjs backup production
node infra/manage.mjs restore production <backup>  # leave the name out to see the list
```

A restore replaces all current data, after backing it up. Backups stay on this machine, so copy the folder elsewhere to survive a broken disk.

### Monitoring

Production includes Grafana at http://localhost:3030. Sign in as `admin` with `GRAFANA_PASSWORD` from the settings file. The dashboard shows requests, response times, background jobs, the last backup, and warnings from the logs.

`ALERT_EMAIL` gets an email when a service is down, many requests fail or are slow, background jobs stall, emails pile up, or there has been no backup for 26 hours. A failed backup is tried again every five minutes.

### Before real use

This setup is for one machine and only answers on that machine. To open it to others:

- Put a proxy with HTTPS in front of the web app and the document storage, and set `WEB_ORIGIN` and `DOCUMENTS_ORIGIN` to the public addresses.
- Let `apps/web/nginx.conf` trust that proxy for visitor addresses. Otherwise everyone shares one sign-in limit, and the audit trail shows the proxy's address.
- Enter a real mail server in the settings and remove `mailbox` from `COMPOSE_PROFILES`. Until then, Mailpit catches all email. Set `ALERT_REQUIRE_TLS=true` as well.

## Live demo on Vercel

https://financial-workflow-system.vercel.app is open to everyone. Sign in with any demo account from step 7 above, or as `director@finance.example`, with the password `Local-Demo-Only-1`. Anyone can change its data, so never enter real information.

Every push to `main` updates the database tables and then replaces the live version. `vercel.json` describes the setup:

- The website and the API are two services in one project, on one address.
- PostgreSQL is hosted by Neon. The app signs in with an account that cannot change tables or edit the audit trail.
- Documents are kept in a private Vercel Blob store and open through links that last 60 seconds. Vercel limits uploads to 4 MB.
- A schedule calls `/api/jobs/run` every hour to escalate overdue approvals and send waiting emails. There is no Redis.
- Emails are off until `SMTP_HOST` is set. Notifications in the app still work.
- Sign-in limits are counted by each running copy of the API, so they are less strict than in Docker.

| Setting                                      | Purpose                                                     |
| -------------------------------------------- | ----------------------------------------------------------- |
| `NEON_*`, `BLOB_READ_WRITE_TOKEN`            | Added by Vercel when the database and storage are connected |
| `DATABASE_URL`                               | The restricted account that `grant-access.sh` creates       |
| `JWT_ACCESS_SECRET`, `CRON_SECRET`           | Random secrets for sign-in and the schedule                 |
| `WEB_ORIGIN`                                 | The public address                                          |
| `DOCUMENT_STORAGE=vercel-blob`               | Keeps documents in Vercel Blob instead of S3                |
| `TRUSTED_PROXIES=1`                          | Reads visitor addresses from Vercel's proxy                 |
| `MAIL_FROM`, `LOGIN_ATTEMPTS_PER_MINUTE`     | Email sender and sign-in limit                              |
| `NODE_OPTIONS=--experimental-require-module` | Lets Vercel's launcher load NestJS 12                       |

To go back to an earlier version, use **Instant Rollback** on the project's page. It does not change the data.

## Continuous integration

Every push is checked, then deployed to a temporary test environment, scanned for vulnerabilities and tested in a browser. Images that pass on `main` are published under their commit, and version tags such as `v1.0.0` under their name as well.
