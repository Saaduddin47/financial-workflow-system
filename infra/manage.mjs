// Runs the test and production environments. See "Environments" in the README.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';

const ROOT = join(import.meta.dirname, '..');
const SETTINGS_DIR = join(ROOT, 'environments');
const IMAGES = 'ghcr.io/saaduddin47/financial-workflow-system';
const DEFAULTS = {
  test: { web: 5181, documents: 9101, mail: 8026, profiles: 'mailbox', demo: true },
  production: { web: 8080, documents: 9200, mail: 8027, profiles: 'mailbox,monitoring' },
};
const HELP = `Usage: node infra/manage.mjs <command> <test|production>

  create  <env>             Write settings with new random secrets
  deploy  <env> <version>   Deploy published images, such as v1.0.0
  deploy  <env> --build     Build the images here and deploy them
  rollback <env>            Go back to the version before
  backup  <env>             Make a backup now
  restore <env> <backup>    Replace all data with a backup
  admin   <env> --email <email> --name <name>   Create the first administrator
  status  <env>             Show the version, the services and the backups
  stop    <env>             Stop everything and keep the data`;

class Failure extends Error {}

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    build: { type: 'boolean' },
    email: { type: 'string' },
    name: { type: 'string' },
    'skip-backup': { type: 'boolean' },
  },
});
const [command, environment, argument] = positionals;

const COMMANDS = { create, deploy, rollback, backup, restore, admin, status, stop };

try {
  if (!Object.hasOwn(COMMANDS, command ?? '') || !Object.hasOwn(DEFAULTS, environment ?? '')) {
    throw new Failure(HELP);
  }
  await COMMANDS[command]();
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}

function create() {
  const file = settingsFile();
  // Replacing the secrets would make existing data and documents unreadable.
  if (existsSync(file)) throw new Failure(`${file} already exists, so nothing was changed.`);
  const { web, documents, mail, profiles, demo } = DEFAULTS[environment];
  const secret = () => randomBytes(24).toString('hex');
  mkdirSync(SETTINGS_DIR, { recursive: true });
  writeFileSync(
    file,
    `# Settings of the ${environment} environment. Keep this file secret, and keep a copy somewhere safe:
# without S3_ENCRYPTION_KEY, stored documents and their backups cannot be read.
PROJECT=finance-${environment}
IMAGE_PREFIX=${IMAGES}
COMPOSE_PROFILES=${profiles}
DEMO_DATA=${demo ? 'true' : 'false'}

WEB_PORT=${web}
WEB_ORIGIN=http://localhost:${web}
DOCUMENTS_PORT=${documents}
DOCUMENTS_ORIGIN=http://localhost:${documents}
MAILPIT_UI_PORT=${mail}

POSTGRES_USER=finance_owner
POSTGRES_PASSWORD=${secret()}
POSTGRES_DB=finance
APP_DB_PASSWORD=${secret()}

S3_ACCESS_KEY=finance-${environment}
S3_SECRET_KEY=${secret()}
S3_ENCRYPTION_KEY=finance-${environment}:${randomBytes(32).toString('base64')}

JWT_ACCESS_SECRET=${secret()}
LOGIN_ATTEMPTS_PER_MINUTE=${demo ? 100 : 10}

# Mailpit catches all email. For real delivery, enter a mail server here and remove "mailbox" above.
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=no-reply@finance.example

BACKUP_EVERY_HOURS=24
BACKUPS_TO_KEEP=14

GRAFANA_PORT=3030
GRAFANA_PASSWORD=${secret()}
ALERT_EMAIL=operations@finance.example
ALERT_REQUIRE_TLS=false
`,
    { mode: 0o600 },
  );
  console.log(`Created ${file}`);
}

async function deploy() {
  const { current } = readState();
  const version = options.build ? localVersion() : argument;
  if (!version) throw new Failure(HELP);

  step(`Getting version ${version}`);
  if (options.build) compose(version, ['--profile', 'tools', 'build']);
  else compose(version, ['--profile', 'tools', 'pull', 'migrate', 'api', 'web']);

  step('Starting the data services');
  startDataServices(version);
  if (current) {
    step('Backing up before the update');
    databaseTool(version, 'backup.sh');
  }

  // The old version keeps running here, so migrations must always work with it as well.
  step('Updating the database');
  prepareDatabase(version);

  step(`Starting version ${version}`);
  if (await start(version)) {
    writeState({
      current: version,
      previous: current === version ? readState().previous : current,
    });
    console.log(`\nVersion ${version} is running at ${settings().WEB_ORIGIN}`);
    return;
  }
  compose(version, ['logs', '--tail', '30', 'api', 'worker', 'web'], { allowFailure: true });
  if (!current) throw new Failure(`Version ${version} did not start. There is no earlier version.`);
  step(`Version ${version} is not healthy, so version ${current} comes back`);
  const recovered = await start(current);
  throw new Failure(
    recovered
      ? `The deployment failed. Version ${current} is running again.`
      : `The deployment failed, and version ${current} did not start either.`,
  );
}

async function rollback() {
  const { current, previous } = readState();
  if (!previous) throw new Failure('There is no earlier version to go back to.');
  step(`Going back from version ${current} to ${previous}`);
  if (!(await start(previous))) {
    await start(current);
    throw new Failure(
      `Version ${previous} is not healthy, so version ${current} was started again.`,
    );
  }
  writeState({ current: previous, previous: current });
  console.log(`\nVersion ${previous} is running. The data was not changed.`);
}

function backup() {
  databaseTool(deployedVersion(), 'backup.sh');
}

async function restore() {
  const version = deployedVersion();
  if (!argument || !backups().includes(argument)) {
    throw new Failure(`Choose one of these backups:\n  ${backups().join('\n  ') || 'none yet'}`);
  }
  if (!options['skip-backup']) {
    step('Backing up the current data first (use --skip-backup if it is damaged)');
    databaseTool(version, 'backup.sh');
  }
  step(`Restoring ${argument}`);
  compose(version, ['stop', 'web', 'api', 'worker', 'backup', 'minio']);
  databaseTool(version, 'restore.sh', argument);
  startDataServices(version);
  // An older backup may need newer migrations.
  prepareDatabase(version);
  if (!(await start(version)))
    throw new Failure('The data was restored, but the app is not healthy.');
  console.log(`\nBackup ${argument} is restored and the app is running.`);
}

function admin() {
  const { email, name } = options;
  if (!email || !name) throw new Failure(HELP);
  const script = ['node', 'apps/api/dist/create-admin.js', '--email', email, '--name', name];
  compose(deployedVersion(), ['exec', '-T', 'api', ...script]);
}

function status() {
  const { current, previous } = readState();
  console.log(`Version:  ${current ?? 'not deployed'}`);
  console.log(`Previous: ${previous ?? 'none'}`);
  console.log(`Backups:  ${backups().join(', ') || 'none'}\n`);
  if (current) compose(current, ['ps', '--format', 'table {{.Service}}\t{{.Status}}\t{{.Image}}']);
}

function stop() {
  compose(deployedVersion(), ['down']);
}

function startDataServices(version) {
  compose(version, ['up', '-d', '--wait', 'postgres', 'redis', 'minio']);
}

function prepareDatabase(version) {
  compose(version, ['run', '--rm', 'migrate']);
  if (settings().DEMO_DATA === 'true') {
    compose(version, ['run', '--rm', 'migrate', 'npm', 'run', 'db:seed', '-w', '@finance/api']);
  }
  databaseTool(version, 'grant-access.sh');
}

function databaseTool(version, script, ...args) {
  compose(version, ['run', '--rm', 'database-tools', 'sh', `/scripts/${script}`, ...args]);
}

/** Starts a version and says whether it answers through the same address that people use. */
async function start(version) {
  const up = ['up', '-d', '--wait', '--wait-timeout', '180', '--remove-orphans'];
  if (compose(version, up, { allowFailure: true }) !== 0) return false;
  const url = `http://127.0.0.1:${settings().WEB_PORT}/api/health/ready`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(url).catch(() => null);
    if (response?.ok) return true;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return false;
}

function compose(version, args, { allowFailure = false } = {}) {
  const files = ['compose.app.yml', 'compose.monitoring.yml'].flatMap((name) => [
    '-f',
    join(ROOT, 'infra', name),
  ]);
  settings();
  const { status: code, error } = spawnSync(
    'docker',
    ['compose', '--env-file', settingsFile(), ...files, ...args],
    { stdio: 'inherit', env: { ...process.env, IMAGE_TAG: version } },
  );
  if (error) throw new Failure(`Docker could not be started: ${error.message}`);
  if (code !== 0 && !allowFailure) throw new Failure(`"docker compose ${args.join(' ')}" failed.`);
  return code;
}

/** Names a local build after its commit, and marks work that is not committed yet. */
function localVersion() {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  const commit = git('rev-parse', '--short=12', 'HEAD');
  return git('status', '--porcelain') ? `${commit}-${Date.now()}` : commit;
}

function settingsFile() {
  return join(SETTINGS_DIR, `${environment}.env`);
}

function settings() {
  if (!existsSync(settingsFile())) {
    throw new Failure(`Run "node infra/manage.mjs create ${environment}" first.`);
  }
  return parseEnv(readFileSync(settingsFile(), 'utf8'));
}

function deployedVersion() {
  const { current } = readState();
  if (!current) throw new Failure(`Nothing is deployed to ${environment} yet.`);
  return current;
}

function readState() {
  const file = join(SETTINGS_DIR, `${environment}.state.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

function writeState(state) {
  const file = join(SETTINGS_DIR, `${environment}.state.json`);
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

function backups() {
  const folder = join(ROOT, 'backups', settings().PROJECT);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => /^\d{8}T\d{6}Z$/.test(name))
    .sort()
    .reverse();
}

function step(text) {
  console.log(`\n> ${text}`);
}
