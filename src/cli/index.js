import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  addStreak,
  addStreakFreeze,
  claimGems,
  claimMonthlyBadge,
  cookiesToNetscape,
  createLandingAccount,
  createRegisteredAccount,
  expandTemplate,
  farmXp,
  getUser,
  maximizeAchievements,
  patchProfile,
  randomPassword,
  setCredentials,
} from './generator.js';

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  white: '\x1b[37m',
};

const hr = '─'.repeat(44);

function ts() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}
function line(msg = '') { output.write(msg + '\n'); }
function blank() { line(''); }
function sep() { line(`  ${C.dim}${hr}${C.reset}`); }
function clear() {
  if (output.isTTY) output.write('\x1b[2J\x1b[H');
}
function dim(msg) { line(`  ${C.dim}${msg}${C.reset}`); }
function ok(msg) { line(`  ${C.green}${msg}${C.reset}`); }
function warn(msg) { line(`  ${C.yellow}${msg}${C.reset}`); }
function fail(msg) { line(`  ${C.red}${msg}${C.reset}`); }

async function ask(rl, label, def = undefined) {
  const hasDef = def !== undefined && def !== '';
  const prompt = hasDef
    ? `  ${label} ${C.dim}[${def}]${C.reset}: `
    : `  ${label}: `;
  const answer = (await rl.question(prompt)).trim();
  return answer === '' && hasDef ? String(def) : answer;
}

async function askMenu(rl, def = '1') {
  const answer = (await rl.question(`  ${C.dim}›${C.reset} ${def ? `${C.dim}${def}${C.reset}\b\b\b\b\b\b\b\b\b\b` : ''}`)).trim();
  // simple: if empty return def
  return answer === '' ? def : answer;
}

function parseIntOr(def, v) {
  const n = Number(String(v).trim());
  if (!Number.isFinite(n) || n < 0) return def;
  return Math.floor(n);
}

function progressBar(pct, width = 40) {
  const p = Math.max(0, Math.min(100, pct));
  const filled = Math.round((p / 100) * width);
  return '━'.repeat(filled) + (filled < width ? '╸' : '') + '─'.repeat(Math.max(0, width - filled - (filled < width ? 1 : 0)));
}

function defaultConfig() {
  return {
    amount: 1,
    mode: 'landing', // landing | registered
    email: '*',
    password: '*',
    name: '',
    age: 18,
    distinctId: '',
    signal: null,
    fromLanguage: 'pt',
    learningLanguage: 'en',
    timezone: 'America/Sao_Paulo',
    streak: 365,
    xp: 0,
    gems: 'default',
    claimRewards: true,
    achievements: 'max',
    maxAchievements: true,
    monthlyBadge: 'current month',
    monthlyBadgeEnabled: true,
    freezeCount: 0,
    outDir: path.resolve('output/accounts'),
  };
}

function showBoot() {
  blank();
  line(`  ${C.cyan}${C.bold}duolingo · account generator${C.reset}`);
  blank();
}

async function showMenu(rl) {
  clear();
  showBoot();
  sep();
  dim(`${ts()} · 1 · create accounts`);
  dim(`${ts()} · 2 · check & export accounts`);
  dim(`${ts()} · 3 · settings`);
  dim(`${ts()} · 4 · exit`);
  sep();
  const choice = (await rl.question(`  ${C.dim}›${C.reset} `)).trim() || '1';
  return choice;
}

async function showCreate(rl, cfg) {
  clear();
  showBoot();
  blank();
  dim(`${ts()} · create account`);
  cfg.amount = parseIntOr(1, await ask(rl, 'how many acc?', String(cfg.amount)));
  cfg.email = await ask(rl, 'email [*]', cfg.email);
  cfg.password = await ask(rl, 'password [*]', cfg.password);
  blank();
  line(`  ${C.dim}@tip:${C.reset}`);
  line(`  ${C.dim}   the "*" in email means that it will create the account without an email${C.reset}`);
  line(`  ${C.dim}    address, and you will need to log in using JWT.${C.reset}`);
  line(`  ${C.dim}   but now the "*" in password means that it will generate a random 16-char${C.reset}`);
  line(`  ${C.dim}    password (saved as local metadata only).${C.reset}`);
  line(`  ${C.dim}   creationDate is server-set and recorded as-is (not forgeable).${C.reset}`);
  blank();
  return cfg;
}

async function showPreConfig(rl, cfg) {
  for (;;) {
    clear();
    showBoot();
    blank();
    dim(`${ts()} · account configuration`);
    blank();
    line(`  ${C.bold}[profile]${C.reset}`);
    line(`  name               ${C.dim}[${cfg.name || 'auto'}]${C.reset}`);
    line(`  streak             ${C.dim}[${cfg.streak}]${C.reset}`);
    line(`  xp                 ${C.dim}[${cfg.xp}]${C.reset}`);
    line(`  gems               ${C.dim}[${cfg.gems}]${C.reset}`);
    line(`  claimed rewards    ${C.dim}[${cfg.claimRewards ? 'yes' : 'no'}]${C.reset}`);
    blank();
    line(`  ${C.bold}[achievements]${C.reset}`);
    line(`  achievements       ${C.dim}[${cfg.maxAchievements ? 'max (best-effort)' : 'default'}]${C.reset}`);
    line(`  monthly badge      ${C.dim}[${cfg.monthlyBadge}]${C.reset}`);
    blank();
    line(`  ${C.bold}[options]${C.reset}`);
    line(`  fromLanguage       ${C.dim}[${cfg.fromLanguage}]${C.reset}`);
    line(`  learningLanguage   ${C.dim}[${cfg.learningLanguage}]${C.reset}`);
    line(`  timezone           ${C.dim}[${cfg.timezone}]${C.reset}`);
    line(`  streak freezes     ${C.dim}[${cfg.freezeCount}]${C.reset}`);
    line(`  output dir         ${C.dim}[${cfg.outDir}]${C.reset}`);
    blank();
    sep();
    line(`  1 · continue`);
    line(`  2 · edit configuration`);
    line(`  3 · reset configuration`);
    line(`  4 · back`);
    sep();
    blank();
    const choice = (await rl.question(`  ${C.dim}›${C.reset} `)).trim() || '1';
    if (choice === '1') return { action: 'continue', cfg };
    if (choice === '3') { Object.assign(cfg, defaultConfig(), { amount: cfg.amount, email: cfg.email, password: cfg.password }); continue; }
    if (choice === '4') return { action: 'back', cfg };
    if (choice === '2') {
      blank();
      cfg.name = await ask(rl, 'name (blank = auto)', cfg.name);
      cfg.streak = parseIntOr(cfg.streak, await ask(rl, 'streak', String(cfg.streak)));
      cfg.xp = parseIntOr(cfg.xp, await ask(rl, 'xp', String(cfg.xp)));
      cfg.claimRewards = (await ask(rl, 'claimed rewards (yes/no)', cfg.claimRewards ? 'yes' : 'no')).toLowerCase().startsWith('y');
      cfg.maxAchievements = (await ask(rl, 'achievements (max/default)', cfg.maxAchievements ? 'max' : 'default')).toLowerCase().startsWith('m');
      const mb = await ask(rl, 'monthly badge (current month/no)', cfg.monthlyBadgeEnabled ? 'current month' : 'no');
      cfg.monthlyBadgeEnabled = !mb.toLowerCase().startsWith('n');
      cfg.monthlyBadge = cfg.monthlyBadgeEnabled ? 'current month' : 'no';
      cfg.fromLanguage = await ask(rl, 'fromLanguage', cfg.fromLanguage);
      cfg.learningLanguage = await ask(rl, 'learningLanguage', cfg.learningLanguage);
      cfg.timezone = await ask(rl, 'timezone', cfg.timezone);
      cfg.freezeCount = parseIntOr(cfg.freezeCount, await ask(rl, 'streak freezes', String(cfg.freezeCount)));
      cfg.outDir = path.resolve(await ask(rl, 'output dir', cfg.outDir));
      continue;
    }
    if (choice === '4') return { action: 'back', cfg };
    return { action: 'back', cfg };
  }
}

async function showReview(rl, cfg) {
  clear();
  showBoot();
  blank();
  dim(`${ts()} · review & create`);
  blank();
  line(`  ${C.bold}[account]${C.reset}`);
  line(`  amount             ${cfg.amount}`);
  line(`  email              ${cfg.email}`);
  line(`  password           ${cfg.password === '*' ? '(random 16 chars)' : '***************'}`);
  line(`  name               ${cfg.name || '(auto)'}`);
  blank();
  line(`  ${C.bold}[pre-configuration]${C.reset}`);
  line(`  streak             ${cfg.streak}`);
  line(`  xp                 ${cfg.xp}`);
  line(`  gems               ${cfg.gems}`);
  line(`  claimed rewards    ${cfg.claimRewards ? 'yes' : 'no'}`);
  line(`  achievements       ${cfg.maxAchievements ? 'max (best-effort)' : 'default'}`);
  line(`  monthly badge      ${cfg.monthlyBadge}`);
  line(`  streak freezes     ${cfg.freezeCount}`);
  line(`  from/learning      ${cfg.fromLanguage} -> ${cfg.learningLanguage}`);
  line(`  timezone           ${cfg.timezone}`);
  line(`  output dir         ${cfg.outDir}`);
  blank();
  sep();
  line(`  1 · start creation`);
  line(`  2 · edit configuration`);
  line(`  3 · cancel`);
  sep();
  blank();
  const choice = (await rl.question(`  ${C.dim}›${C.reset} `)).trim() || '1';
  return choice;
}

function ensureDir(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

function saveAccount(outDir, record) {
  ensureDir(path.join(outDir, 'accounts.jsonl'));
  const base = path.join(outDir, String(record.id));
  const jsonPath = `${base}.json`;
  const txtPath = `${base}.txt`;
  const cookiePath = `${base}.cookies.txt`;
  const headersPath = `${base}.headers.json`;

  fs.writeFileSync(jsonPath, JSON.stringify(record, null, 2) + '\n');
  fs.writeFileSync(cookiePath, cookiesToNetscape(record.cookies || []));
  fs.writeFileSync(headersPath, JSON.stringify({ status: record.createStatus, headers: record.headers || {}, jwt: record.jwt || null }, null, 2) + '\n');

  const txt = [
    `id: ${record.id}`,
    `username: ${record.username || ''}`,
    `name: ${record.name || ''}`,
    `email: ${record.email || ''}`,
    `password: ${record.password || ''}`,
    `creationDate: ${record.creationDate || ''}`,
    `fromLanguage: ${record.fromLanguage || ''}`,
    `learningLanguage: ${record.learningLanguage || ''}`,
    `timezone: ${record.timezone || ''}`,
    `streak: ${record.streak ?? ''}`,
    `totalXp: ${record.totalXp ?? ''}`,
    `gems: ${record.gems ?? ''}`,
    `inviteURL: ${record.inviteURL || ''}`,
    `jwt: ${record.jwt || ''}`,
    `createdAt: ${record.createdAt || ''}`,
    `status: ${record.status || ''}`,
    '',
    '=== login (recomendado) ===',
    'Login confiável: JWT/cookie (landing account).',
    '1) Instale o userscript: https://raw.githubusercontent.com/kartell58/duopro/main/userscript/duopro-login-jwt.user.js',
    '2) Abra https://www.duolingo.com/ , clique "ENTRAR COM JWT" e cole o jwt acima.',
    'Alternativa manual: no console do navegador em duolingo.com, defina cookie jwt_token=<jwt> e recarregue.',
    '',
    '=== notes ===',
    record.mode === 'registered'
      ? 'Conta criada em modo registered (signup com email/senha + signal).'
      : 'email/password são metadados locais e também enviados ao perfil por PATCH (best-effort).',
    record.mode === 'registered'
      ? 'Se o signup foi aceito pelo Duolingo, o login por email/senha deve funcionar; JWT também foi salvo.'
      : 'Login por senha/email NÃO é garantido nesse fluxo (endpoint de signup credenciado protegido).',
    'creationDate é retornado pelo Duolingo e gravado como veio; não é forjável por essa superfície.',
    '',
    '=== files ===',
    `json: ${jsonPath}`,
    `headers: ${headersPath}`,
    `cookies: ${cookiePath}`,
    '',
  ].join('\n');
  fs.writeFileSync(txtPath, txt);
  fs.appendFileSync(path.join(outDir, 'accounts.jsonl'), JSON.stringify(record) + '\n');
  return { jsonPath, txtPath, cookiePath, headersPath };
}

async function createOne(cfg, index, state) {
  const email = cfg.email === '*' ? '' : expandTemplate(cfg.email, index);
  const password = cfg.password === '*' ? randomPassword(16) : expandTemplate(cfg.password, index);
  const name = cfg.name ? expandTemplate(cfg.name, index) : '';

  clear();
  showBoot();
  blank();
  dim(`${ts()} · account creation`);
  blank();
  line(`  [${index}/${cfg.amount}] ${email || '(no email / jwt login)'}`);
  blank();
  line(`  status · creating`);
  line(`  ${progressBar(5)} 5%`);
  blank();
  sep();
  line(`  completed       ${state.ok}`);
  line(`  failed          ${state.fail}`);
  line(`  pending         ${cfg.amount - index + 1}`);
  sep();
  blank();
  dim('please wait...');
  blank();

  let created;
  if (cfg.mode === 'registered') {
    if (!email) throw new Error('registered mode requires --email (real email)');
    if (!cfg.signal?.token || !cfg.signal?.siteKey) throw new Error('registered mode requires --signalJson (with signal.token/siteKey) or --signalToken + --siteKey');
    created = await createRegisteredAccount({
      email,
      password,
      name,
      age: cfg.age,
      fromLanguage: cfg.fromLanguage,
      timezone: cfg.timezone,
      distinctId: cfg.distinctId,
      signal: cfg.signal,
    });
    ok(`created (registered)  id=${created.id}  user=${created.username}  email=${created.email || email}  creationDate=${created.creationDate || '?'}`);
  } else {
    created = await createLandingAccount({ fromLanguage: cfg.fromLanguage, timezone: cfg.timezone });
    ok(`created  id=${created.id}  user=${created.username}  creationDate=${created.creationDate || '?'}`);
  }

  const patch = { fromLanguage: cfg.fromLanguage, learningLanguage: cfg.learningLanguage, timezone: cfg.timezone };
  if (name) patch.name = name;
  await patchProfile(created.jwt, created.id, patch);
  ok(`profile patched${name ? ` (name=${name})` : ''}`);

  const steps = [];
  const runStep = async (label, fn) => {
    try {
      const r = await fn();
      steps.push({ label, ok: true, result: r });
      return r;
    } catch (err) {
      steps.push({ label, ok: false, error: err.message });
      warn(`${label}: ${err.message}`);
      return null;
    }
  };

  // Best-effort: set username/password on profile (metadata/consistency).
  // JWT/cookie remains the reliable login method; password login is not guaranteed on landing accounts.
  const credUser = (created.username || `duo${String(created.id).slice(-8)}`).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 20) || `duo${Date.now() % 100000}`;
  const credPass = password || randomPassword(16);
  const credResult = await runStep('set_credentials', async () => {
    const r = await setCredentials(created.jwt, created.id, { username: credUser, password: credPass, name: name || undefined });
    ok(`credentials set on profile (username=${credUser})`);
    return r;
  });
  const finalUsername = credResult?.username || created.username || credUser;
  const finalPassword = credPass;

  if (cfg.freezeCount > 0) {
    await runStep('streak_freeze', async () => {
      const r = await addStreakFreeze(created.jwt, created.id, cfg.freezeCount, cfg);
      ok(`streak_freeze +${r.added}`);
      return r;
    });
  }
  if (cfg.streak > 0) {
    await runStep('streak', async () => {
      dim(`adding streak ${cfg.streak} day(s)...`);
      const r = await addStreak(created.jwt, created.id, cfg.streak, {
        fromLanguage: cfg.fromLanguage,
        learningLanguage: cfg.learningLanguage,
        onProgress: ({ completed, total }) => {
          if (completed === total || completed % 25 === 0) output.write(`\r  ${C.dim}streak ${completed}/${total}${C.reset}      `);
        },
      });
      output.write('\n');
      ok(`streak +${r.added}`);
      return r;
    });
  }
  if (cfg.xp > 0) {
    await runStep('xp', async () => {
      dim(`farming xp ${cfg.xp}...`);
      const r = await farmXp(created.jwt, created.id, cfg.xp, {
        fromLanguage: cfg.fromLanguage,
        learningLanguage: cfg.learningLanguage,
        onProgress: ({ xp, target }) => {
          if (xp >= target || xp % 100 < 30) output.write(`\r  ${C.dim}xp ${xp}/${target}${C.reset}      `);
        },
      });
      output.write('\n');
      ok(`xp +${r.xp} (${r.lessons} lessons)`);
      return r;
    });
  }
  if (cfg.claimRewards) {
    await runStep('claim_rewards', async () => {
      const r = await claimGems(created.jwt, created.id, cfg);
      ok(`gems claimed +${r.total} (${r.count} pending)`);
      return r;
    });
  }
  if (cfg.monthlyBadgeEnabled) {
    await runStep('monthly_badge', async () => {
      const r = await claimMonthlyBadge(created.jwt, created.id);
      ok(`monthly badge ${r.ok ? r.goal : `skipped (${r.reason})`}`);
      return r;
    });
  }
  if (cfg.maxAchievements) {
    await runStep('maximize_achievements', async () => {
      const r = await maximizeAchievements(created.jwt, created.id, {
        fromLanguage: cfg.fromLanguage,
        learningLanguage: cfg.learningLanguage,
      });
      ok(`achievements claimed ${r.claimed}`);
      return r;
    });
  }

  const profile = await getUser(created.jwt, created.id).catch(() => null);
  const record = {
    id: created.id,
    username: profile?.username || finalUsername || created.username || null,
    name: profile?.name || name || null,
    email: email || null,
    password: finalPassword || null,
    jwt: created.jwt || null,
    cookies: created.cookies || [],
    headers: created.headers || {},
    createStatus: created.status,
    creationDate: profile?.creationDate || created.creationDate || null,
    fromLanguage: profile?.fromLanguage || cfg.fromLanguage,
    learningLanguage: profile?.learningLanguage || cfg.learningLanguage,
    timezone: profile?.timezone || cfg.timezone,
    streak: profile?.streak ?? null,
    totalXp: profile?.totalXp ?? null,
    gems: profile?.gems ?? null,
    inviteURL: profile?.inviteURL || created.data?.inviteURL || null,
    mode: cfg.mode || 'landing',
    loginMethod: cfg.mode === 'registered' ? 'email_password_or_jwt' : 'jwt_cookie',
    loginJwtScript: 'https://raw.githubusercontent.com/kartell58/duopro/main/userscript/duopro-login-jwt.user.js',
    createdAt: new Date().toISOString(),
    status: steps.some((s) => !s.ok) ? 'partial' : 'ok',
    steps,
  };
  const files = saveAccount(cfg.outDir, record);
  ok(`saved ${files.txtPath}`);
  return record;
}

async function showSettings(rl, cfg) {
  clear();
  showBoot();
  blank();
  dim(`${ts()} · settings`);
  blank();
  line(`  output dir         ${C.dim}[${cfg.outDir}]${C.reset}`);
  line(`  fromLanguage       ${C.dim}[${cfg.fromLanguage}]${C.reset}`);
  line(`  learningLanguage   ${C.dim}[${cfg.learningLanguage}]${C.reset}`);
  line(`  timezone           ${C.dim}[${cfg.timezone}]${C.reset}`);
  blank();
  sep();
  line(`  1 · edit`);
  line(`  2 · back`);
  sep();
  blank();
  const choice = (await rl.question(`  ${C.dim}›${C.reset} `)).trim() || '2';
  if (choice === '1') {
    cfg.outDir = path.resolve(await ask(rl, 'output dir', cfg.outDir));
    cfg.fromLanguage = await ask(rl, 'fromLanguage', cfg.fromLanguage);
    cfg.learningLanguage = await ask(rl, 'learningLanguage', cfg.learningLanguage);
    cfg.timezone = await ask(rl, 'timezone', cfg.timezone);
    ok('saved');
  }
  return cfg;
}

function loadAccounts(outDir) {
  const jsonl = path.join(outDir, 'accounts.jsonl');
  const rows = [];
  if (fs.existsSync(jsonl)) {
    for (const raw of fs.readFileSync(jsonl, 'utf8').split('\n')) {
      const s = raw.trim();
      if (!s) continue;
      try { rows.push(JSON.parse(s)); } catch {}
    }
  }
  // prefer per-account json (richer) when present
  return rows.map((r) => {
    const jf = path.join(outDir, `${r.id}.json`);
    if (fs.existsSync(jf)) {
      try { return { ...r, ...JSON.parse(fs.readFileSync(jf, 'utf8')) }; } catch { return r; }
    }
    return r;
  });
}

function treeValue(v) {
  if (v === null || v === undefined || v === '') return '(empty)';
  return String(v);
}

function printAccountTree(outDir, rows) {
  const root = path.basename(outDir) || outDir;
  line(`  ${C.bold}${root}/${C.reset}`);
  rows.forEach((r, i) => {
    const lastAcc = i === rows.length - 1;
    const branch = lastAcc ? '└── ' : '├── ';
    const pipe = lastAcc ? '    ' : '│   ';
    line(`  ${branch}${C.cyan}${r.id || '(no-id)'}${C.reset}`);
    const fields = [
      ['id', r.id],
      ['username', r.username],
      ['name', r.name],
      ['email', r.email],
      ['password', r.password],
      ['creationDate', r.creationDate],
      ['streak', r.streak],
      ['totalXp', r.totalXp],
      ['gems', r.gems],
      ['fromLanguage', r.fromLanguage],
      ['learningLanguage', r.learningLanguage],
      ['timezone', r.timezone],
      ['inviteURL', r.inviteURL],
      ['jwt', r.jwt],
      ['status', r.status],
      ['createdAt', r.createdAt],
    ];
    fields.forEach(([k, v], j) => {
      const last = j === fields.length - 1;
      const leaf = last ? '└── ' : '├── ';
      line(`  ${pipe}${leaf}${C.dim}${k}:${C.reset} ${treeValue(v)}`);
    });
  });
}

async function checkFlow(rl, cfg) {
  clear();
  showBoot();
  blank();
  dim(`${ts()} · check & export accounts`);
  blank();
  const outDir = path.resolve(await ask(rl, 'accounts dir', cfg.outDir));
  const rows = loadAccounts(outDir);
  if (rows.length === 0) {
    fail(`no accounts found in: ${outDir}`);
    blank();
    await ask(rl, 'press enter to go back', '');
    return;
  }
  blank();
  dim(`${rows.length} account(s)`);
  blank();
  printAccountTree(outDir, rows);
  blank();
  sep();
  line(`  1 · export csv`);
  line(`  2 · back`);
  sep();
  blank();
  const choice = (await rl.question(`  ${C.dim}›${C.reset} `)).trim() || '2';
  if (choice === '1') {
    const csv = path.join(outDir, 'accounts.csv');
    const header = 'id,username,name,email,password,creationDate,fromLanguage,learningLanguage,timezone,streak,totalXp,gems,inviteURL,jwt,status,createdAt';
    const lines = rows.map((r) => [r.id, r.username, r.name, r.email, r.password, r.creationDate, r.fromLanguage, r.learningLanguage, r.timezone, r.streak, r.totalXp, r.gems, r.inviteURL, r.jwt, r.status, r.createdAt].map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','));
    fs.writeFileSync(csv, [header, ...lines].join('\n') + '\n');
    ok(`saved ${csv}`);
    blank();
    await ask(rl, 'press enter to go back', '');
  }
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

function loadSignalArg(args) {
  if (args.signalJson) {
    const p = path.resolve(String(args.signalJson));
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    // accept full payload or {signal:{...}} or signal itself
    if (raw?.signal?.token) return raw.signal;
    if (raw?.token && raw?.siteKey) return raw;
    throw new Error('signalJson must contain signal.token/siteKey or token/siteKey');
  }
  if (args.signalToken || args.signal) {
    return {
      token: String(args.signalToken || args.signal),
      siteKey: String(args.siteKey || '6LcLOdsjAAAAAFfwGusLLnnn492SOGhsCh-uEAvI'),
      vendor: Number(args.signalVendor ?? 2),
    };
  }
  return null;
}

async function runNonInteractive(args) {
  const cfg = defaultConfig();
  cfg.mode = String(args.mode ?? (args.registered ? 'registered' : 'landing'));
  cfg.amount = parseIntOr(1, args.amount ?? args.n ?? 1);
  cfg.email = String(args.email ?? '*');
  cfg.password = String(args.password ?? '*');
  cfg.name = String(args.name ?? '');
  cfg.age = parseIntOr(18, args.age ?? 18);
  cfg.distinctId = String(args.distinctId ?? '');
  cfg.fromLanguage = String(args.fromLanguage ?? 'pt');
  cfg.learningLanguage = String(args.learningLanguage ?? 'en');
  cfg.timezone = String(args.timezone ?? 'America/Sao_Paulo');
  cfg.streak = parseIntOr(365, args.streak ?? 365);
  cfg.xp = parseIntOr(0, args.xp ?? 0);
  cfg.freezeCount = parseIntOr(0, args.freeze ?? 0);
  cfg.claimRewards = String(args.claimRewards ?? 'true') !== 'false';
  cfg.maxAchievements = String(args.maxAchievements ?? 'true') === 'true';
  cfg.monthlyBadgeEnabled = String(args.monthlyBadge ?? 'true') !== 'false';
  cfg.monthlyBadge = cfg.monthlyBadgeEnabled ? 'current month' : 'no';
  cfg.outDir = path.resolve(String(args.outDir ?? 'output/accounts'));
  cfg.signal = loadSignalArg(args);

  const state = { ok: 0, fail: 0, partial: 0 };
  for (let i = 1; i <= cfg.amount; i++) {
    try {
      const r = await createOne(cfg, i, state);
      if (r.status === 'partial') state.partial++; else state.ok++;
    } catch (err) {
      state.fail++;
      fail(`[${i}/${cfg.amount}] ${err.message}`);
      if (args.failFast === true || args.failFast === 'true') break;
    }
  }
  blank();
  line(`  ${C.bold}done${C.reset}  ok=${state.ok} partial=${state.partial} fail=${state.fail}`);
  dim(`output: ${cfg.outDir}`);
  if (state.fail > 0 && state.ok === 0 && state.partial === 0) process.exitCode = 1;
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const cmd = args._[0];

  if (cmd === 'create') {
    showBoot();
    await runNonInteractive(args);
    return;
  }
  if (cmd === 'help' || args.help) {
    showBoot();
    line('  usage:');
    line('    node src/cli/run.js                         # interactive menu');
    line('    node src/cli/run.js create [options]         # non-interactive');
    blank();
    line('  options:');
    line('    --mode landing|registered  account mode (default: landing)');
    line('    --amount 1               number of accounts');
    line('    --name "Ryan"            display name (supports {number})');
    line('    --email "*"              landing: metadata only; registered: real email');
    line('    --password "*"           "*" = random 16 chars');
    line('    --age 18                 age (registered mode)');
    line('    --fromLanguage pt        course from language');
    line('    --learningLanguage en    course learning language');
    line('    --timezone America/Sao_Paulo');
    line('    --streak 365             days to backfill (0 = skip)');
    line('    --xp 0                   target XP to farm (0 = skip)');
    line('    --freeze 0               streak freezes to add');
    line('    --claimRewards true      claim gem rewards');
    line('    --monthlyBadge true      claim current monthly badge');
    line('    --maxAchievements true   best-effort achievement claim');
    line('    --outDir output/accounts output directory');
    blank();
    line('  registered mode (real email/password signup):');
    line('    --signalJson payload.json   JSON with {signal:{siteKey,token,vendor}} or full payload');
    line('    --signalToken <token>       reCAPTCHA Enterprise token (alternative to --signalJson)');
    line('    --siteKey <key>             default: 6LcLOdsjAAAAAFfwGusLLnnn492SOGhsCh-uEAvI');
    line('    --distinctId <uuid>         optional distinctId');
    blank();
    line('  notes:');
    line('    - landing: JWT/cookie login is reliable; email/password are metadata/profile-only.');
    line('    - registered: requires valid reCAPTCHA Enterprise signal; token expires fast.');
    line('    - creationDate is recorded from Duolingo response (server-set, not forgeable).');
    return;
  }

  const rl = readline.createInterface({ input, output });
  const cfg = defaultConfig();
  try {
    for (;;) {
      const choice = await showMenu(rl);
      if (choice === '1') {
        await showCreate(rl, cfg);
        for (;;) {
          const pre = await showPreConfig(rl, cfg);
          if (pre.action === 'back') break;
          const review = await showReview(rl, cfg);
          if (review === '2') continue; // edit config
          if (review === '3') break;
          if (review === '1') {
            const state = { ok: 0, fail: 0, partial: 0 };
            for (let i = 1; i <= cfg.amount; i++) {
              try {
                const r = await createOne(cfg, i, state);
                if (r.status === 'partial') state.partial++; else state.ok++;
              } catch (err) {
                state.fail++;
                fail(`[${i}/${cfg.amount}] ${err.message}`);
              }
            }
            blank();
            line(`  ${C.bold}done${C.reset}  ok=${state.ok} partial=${state.partial} fail=${state.fail}`);
            dim(`output: ${cfg.outDir}`);
            blank();
            break;
          }
        }
      } else if (choice === '2') {
        await checkFlow(rl, cfg);
      } else if (choice === '3') {
        await showSettings(rl, cfg);
      } else if (choice === '4' || choice.toLowerCase() === 'exit') {
        break;
      } else {
        dim('unknown option');
      }
      blank();
    }
  } finally {
    rl.close();
  }
}
