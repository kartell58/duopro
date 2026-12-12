import { farmStory, farmXp } from './farm.js';
import {
  addStreakFreeze,
  claimAchievements,
  claimGems,
  claimMonthlyBadge,
  farmStreakDays,
  farmXpTarget,
  maximizeAchievements,
} from './account.js';
import { bumpStats, log, resetStats, setSetting, setStatus, state, subscribe } from './state.js';
import { solveCurrent } from './solver.js';

const LAUNCHER_POS_KEY = 'duopro.launcher.pos.v1';
const LAUNCHER_SIZE = 52;
const PANEL_GAP = 10;
const DRAG_THRESHOLD = 4;

const CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
* { font-family: "IBM Plex Sans", "Aptos", "Segoe UI", sans-serif; }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; border: 0; background: none; padding: 0; margin: 0; -webkit-tap-highlight-color: transparent; }
input { margin: 0; }

#launcher {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 2147483647;
  width: ${LAUNCHER_SIZE}px;
  height: ${LAUNCHER_SIZE}px;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: #17181b;
  color: #f2eee8;
  border: 1px solid #3a3b40;
  box-shadow: 0 8px 24px rgba(0,0,0,.42), 0 0 0 1px rgba(255,255,255,.03) inset;
  touch-action: none;
  user-select: none;
  cursor: grab;
  transition: border-color .14s ease, background-color .14s ease, box-shadow .14s ease, transform .14s ease;
}
#launcher:hover {
  border-color: #c07a46;
  background: #1d1e22;
}
#launcher[data-dragging="true"] {
  cursor: grabbing;
  border-color: #d28a52;
  box-shadow: 0 12px 28px rgba(0,0,0,.5), 0 0 0 1px rgba(210,138,82,.18) inset;
  transition: none;
}
#launcher:focus-visible, .btn:focus-visible, .switch:focus-visible, .ghost:focus-visible, #close:focus-visible, .field:focus-visible {
  outline: 2px solid #d28a52;
  outline-offset: 2px;
}
.launcher-mark {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  line-height: 1;
  pointer-events: none;
}
.launcher-mark strong {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .08em;
}
.launcher-dot {
  width: 14px;
  height: 2px;
  border-radius: 2px;
  background: #d28a52;
}

#panel {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 2147483646;
  width: min(348px, calc(100vw - 16px));
  max-height: min(72vh, 680px);
  overflow: auto;
  padding: 14px;
  border-radius: 16px;
  background: #141518;
  color: #ece7df;
  border: 1px solid #2d2f35;
  box-shadow: 0 20px 50px rgba(0,0,0,.52), 0 0 0 1px rgba(255,255,255,.03) inset;
  scrollbar-width: thin;
  scrollbar-color: #3a3b40 transparent;
}
#panel[hidden] { display: none !important; }
#panel::-webkit-scrollbar { width: 8px; }
#panel::-webkit-scrollbar-thumb { background: #34363c; border-radius: 999px; }
#panel::-webkit-scrollbar-track { background: transparent; }

header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.brand { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.mark {
  width: 32px; height: 32px; border-radius: 10px; flex: 0 0 auto;
  display: grid; place-items: center;
  background: #1c1d21; color: #f2eee8; font-weight: 700; font-size: 11px;
  letter-spacing: .06em; border: 1px solid #3a3b40;
}
.brand-copy { min-width: 0; padding-top: 1px; }
.brand strong { display: block; font-size: 13px; font-weight: 650; letter-spacing: .01em; color: #f2eee8; }
.brand small { display: block; margin-top: 3px; font-size: 10px; color: #8a8a86; letter-spacing: .02em; }
#close {
  color: #8a8a86; font-size: 18px; line-height: 1; padding: 2px 4px; margin: -2px -2px 0 0;
  border-radius: 6px; flex: 0 0 auto;
}
#close:hover { color: #f2eee8; background: #1f2024; }

.status {
  margin: 0 0 12px;
  padding: 9px 10px;
  border-radius: 10px;
  background: #101113;
  border: 1px solid #2a2c31;
  color: #b8b3aa;
  font-size: 11px;
  line-height: 1.4;
  font-family: "IBM Plex Mono", "SFMono-Regular", Consolas, monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row { display: flex; gap: 8px; }
.row + .row { margin-top: 8px; }

.btn {
  flex: 1;
  min-width: 0;
  padding: 9px 10px;
  border-radius: 10px;
  background: #1b1c20;
  color: #ddd8cf;
  border: 1px solid #33353b;
  font-size: 12px;
  font-weight: 600;
  transition: background-color .14s ease, border-color .14s ease, color .14s ease;
}
.btn:hover { background: #212227; border-color: #4a4c53; }
.btn.primary {
  background: #c07a46;
  border-color: #d28a52;
  color: #161412;
}
.btn.primary:hover { background: #cc844f; border-color: #e0965c; }
.btn[aria-pressed="true"] {
  background: #2a211b;
  border-color: #a86a3f;
  color: #f0c9a8;
}
.btn:disabled { opacity: .55; cursor: progress; }

.section { margin-top: 14px; padding-top: 12px; border-top: 1px solid #232529; }
.label {
  display: block;
  margin-bottom: 8px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: .08em;
  color: #8a8a86;
}

.switch {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 42px 9px 10px;
  margin-top: 6px;
  border-radius: 10px;
  background: #18191d;
  border: 1px solid #2d2f35;
  color: #cfcac2;
  font-size: 12px;
  text-align: left;
  position: relative;
  transition: border-color .14s ease, background-color .14s ease, color .14s ease;
}
.switch:hover { border-color: #44464d; }
.switch::before {
  content: "";
  position: absolute;
  right: 10px;
  top: 50%;
  width: 28px;
  height: 16px;
  margin-top: -8px;
  border-radius: 999px;
  background: #2a2b30;
  border: 1px solid #44464d;
  transition: background-color .14s ease, border-color .14s ease;
}
.switch::after {
  content: "";
  position: absolute;
  right: 24px;
  top: 50%;
  width: 10px;
  height: 10px;
  margin-top: -5px;
  border-radius: 999px;
  background: #7d7d79;
  transition: transform .14s ease, background-color .14s ease;
}
.switch[aria-pressed="true"] {
  color: #f2eee8;
  border-color: #7a5438;
  background: #1c1917;
}
.switch[aria-pressed="true"]::before {
  background: #8a5a3a;
  border-color: #d28a52;
}
.switch[aria-pressed="true"]::after {
  transform: translateX(12px);
  background: #f0c09a;
}

.field {
  flex: 1;
  min-width: 0;
  width: 100%;
  padding: 9px 10px;
  border-radius: 10px;
  background: #101113;
  color: #ece7df;
  border: 1px solid #33353b;
  font-size: 12px;
  font-weight: 500;
}
.field::placeholder { color: #6f6f6c; }
.field:hover { border-color: #4a4c53; }
.field:focus { outline: none; border-color: #a86a3f; }
.field-sm { max-width: 84px; }
.field-xs { max-width: 72px; }

.stats {
  display: flex;
  gap: 16px;
  margin-top: 14px;
  padding: 9px 10px;
  border-radius: 10px;
  background: #101113;
  border: 1px solid #2a2c31;
  font-size: 11px;
  color: #8a8a86;
}
.stats span { display: flex; gap: 6px; align-items: baseline; }
.stats b { color: #f0c9a8; font-variant-numeric: tabular-nums; font-weight: 600; }

.log {
  margin-top: 10px;
  padding: 8px 10px;
  height: 96px;
  overflow: auto;
  border-radius: 10px;
  background: #0d0e10;
  border: 1px solid #24262b;
  font-family: "IBM Plex Mono", "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  line-height: 1.6;
  scrollbar-width: thin;
  scrollbar-color: #3a3b40 transparent;
}
.log div { color: #848480; white-space: pre-wrap; word-break: break-word; }
.log div.warn { color: #d7b06a; }
.log div.error { color: #d37a7a; }

footer { display: flex; gap: 8px; margin-top: 10px; align-items: stretch; }
footer .switch { flex: 1; margin: 0; }
.ghost {
  padding: 8px 12px;
  border-radius: 10px;
  background: transparent;
  border: 1px solid #33353b;
  color: #8a8a86;
  font-size: 11px;
  transition: color .14s ease, border-color .14s ease, background-color .14s ease;
}
.ghost:hover { color: #e39a8c; border-color: #6a3f3a; background: #1a1414; }

@media (max-width: 520px) {
  #panel {
    left: 8px !important;
    right: 8px !important;
    top: auto !important;
    bottom: calc(8px + env(safe-area-inset-bottom, 0px)) !important;
    width: auto !important;
    max-width: none;
    max-height: min(72vh, calc(100dvh - 88px - env(safe-area-inset-bottom, 0px))) !important;
    padding: 12px;
  }
  .row { flex-wrap: wrap; gap: 6px; }
  .row > .btn, .row > .field { min-width: 0; }
  .row > .field-sm, .row > .field-xs { max-width: none; flex: 1 1 72px; }
  .row > .btn { flex: 1 1 96px; }
  .btn, .switch, .field, .ghost { min-height: 40px; }
  .stats { gap: 12px; flex-wrap: wrap; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; }
}
`;

const TEMPLATE = `
<button id="launcher" type="button" aria-label="Abrir DuoPRO" aria-expanded="false" title="DuoPRO">
  <span class="launcher-mark" aria-hidden="true">
    <strong>DP</strong>
    <span class="launcher-dot"></span>
  </span>
</button>
<section id="panel" hidden>
  <header>
    <div class="brand">
      <span class="mark" aria-hidden="true">DP</span>
      <div class="brand-copy">
        <strong>DuoPRO Open</strong>
        <small>v__DUOPRO_VERSION__ · local</small>
      </div>
    </div>
    <button id="close" type="button" aria-label="Fechar painel" title="Fechar">×</button>
  </header>
  <p class="status" id="status">aguardando desafio…</p>
  <div class="row">
    <button class="btn primary" id="solve" type="button">Resolver</button>
    <button class="btn" id="auto" type="button" aria-pressed="false">Auto</button>
  </div>
  <div class="section">
    <span class="label">Desbloqueios locais</span>
    <button class="switch" type="button" data-key="superUnlock" aria-pressed="false">Super / Max</button>
    <button class="switch" type="button" data-key="lessonShortener" aria-pressed="false">Encurtar lições</button>
    <button class="switch" type="button" data-key="storyShortener" aria-pressed="false">Encurtar histórias</button>
  </div>
  <div class="section">
    <span class="label">Farm com seu cookie</span>
    <div class="row">
      <button class="btn" type="button" data-action="xp">+ XP</button>
      <button class="btn" type="button" data-action="story">História XP</button>
    </div>
    <div class="row">
      <input class="field" id="xp-target" type="number" min="1" max="50000" inputmode="numeric" placeholder="XP alvo">
      <button class="btn" type="button" data-action="xp-target">+ XP alvo</button>
    </div>
  </div>
  <div class="section">
    <span class="label">Conta</span>
    <div class="row">
      <input class="field field-sm" id="streak-days" type="number" min="1" max="365" inputmode="numeric" value="1" placeholder="dias">
      <button class="btn" type="button" data-action="streak">+ Streak</button>
    </div>
    <div class="row">
      <input class="field field-sm" id="freeze-count" type="number" min="1" max="50" inputmode="numeric" value="1" placeholder="qtd">
      <button class="btn" type="button" data-action="freeze">+ Freeze</button>
    </div>
    <div class="row">
      <button class="btn" type="button" data-action="gems">Reclamar gemas</button>
    </div>
    <div class="row">
      <button class="btn" type="button" data-action="achievements-claim">Reivindicar conquistas</button>
    </div>
    <div class="row">
      <button class="btn" type="button" data-action="achievements-max">Maximizar conquistas</button>
    </div>
    <div class="row">
      <input class="field field-xs" id="badge-month" type="number" min="1" max="12" inputmode="numeric" placeholder="mês">
      <input class="field field-xs" id="badge-year" type="number" min="2021" max="2100" inputmode="numeric" placeholder="ano">
      <button class="btn" type="button" data-action="badge">Badge</button>
    </div>
  </div>
  <div class="stats">
    <span>resolvidos <b id="solved">0</b></span>
    <span>xp <b id="xp">0</b></span>
  </div>
  <div class="log" id="log"></div>
  <footer>
    <button class="switch" type="button" data-key="safeMode" aria-pressed="false">Modo seguro</button>
    <button class="ghost" id="reset" type="button">resetar</button>
  </footer>
</section>
`;

function runButton(button, label, task) {
  return async () => {
    if (button.disabled) return;
    button.disabled = true;
    setStatus(`${label}…`);
    try {
      await task();
    } catch (error) {
      log(`${label}: ${error.message}`, 'error');
      setStatus(`${label} falhou`);
    } finally {
      button.disabled = false;
    }
  };
}

function readLauncherPos() {
  try {
    const raw = localStorage.getItem(LAUNCHER_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const left = Number(parsed.left);
    const top = Number(parsed.top);
    if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
    return { left, top };
  } catch {
    return null;
  }
}

function writeLauncherPos(pos) {
  try {
    localStorage.setItem(LAUNCHER_POS_KEY, JSON.stringify(pos));
  } catch {
    /* storage can be unavailable */
  }
}

function clampLauncherPos(left, top) {
  const maxLeft = Math.max(8, window.innerWidth - LAUNCHER_SIZE - 8);
  const maxTop = Math.max(8, window.innerHeight - LAUNCHER_SIZE - 8);
  return {
    left: Math.min(maxLeft, Math.max(8, left)),
    top: Math.min(maxTop, Math.max(8, top)),
  };
}

function defaultLauncherPos() {
  return clampLauncherPos(window.innerWidth - LAUNCHER_SIZE - 16, window.innerHeight - LAUNCHER_SIZE - 16);
}

function placeLauncher(launcher, pos) {
  const next = clampLauncherPos(pos.left, pos.top);
  launcher.style.left = `${next.left}px`;
  launcher.style.top = `${next.top}px`;
  return next;
}

function placePanel(panel, launcher) {
  const rect = launcher.getBoundingClientRect();
  const panelWidth = Math.min(348, window.innerWidth - 16);
  const maxLeft = Math.max(8, window.innerWidth - panelWidth - 8);
  const preferLeft = rect.right - panelWidth;
  const left = Math.min(maxLeft, Math.max(8, preferLeft));

  const panelHeight = Math.min(panel.offsetHeight || 420, window.innerHeight * 0.72);
  const spaceBelow = window.innerHeight - rect.bottom - PANEL_GAP - 8;
  const spaceAbove = rect.top - PANEL_GAP - 8;
  const placeAbove = spaceBelow < Math.min(320, panelHeight) && spaceAbove > spaceBelow;

  let top;
  if (placeAbove) {
    top = Math.max(8, rect.top - PANEL_GAP - panelHeight);
  } else {
    top = Math.min(Math.max(8, window.innerHeight - panelHeight - 8), rect.bottom + PANEL_GAP);
  }

  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.maxHeight = `${Math.max(220, Math.floor(window.innerHeight - top - 8))}px`;
}
export function mountUi() {
  if (document.getElementById('duopro-host')) return;
  const host = document.createElement('div');
  host.id = 'duopro-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style>${TEMPLATE}`;

  const panel = root.getElementById('panel');
  const launcher = root.getElementById('launcher');
  const statusEl = root.getElementById('status');
  const solvedEl = root.getElementById('solved');
  const xpEl = root.getElementById('xp');
  const logEl = root.getElementById('log');
  const autoBtn = root.getElementById('auto');
  const solveBtn = root.getElementById('solve');

  if (!panel || !launcher || !statusEl || !solvedEl || !xpEl || !logEl || !autoBtn || !solveBtn) {
    throw new Error('estrutura da UI incompleta');
  }

  let launcherPos = placeLauncher(launcher, readLauncherPos() || defaultLauncherPos());

  const syncPanelPosition = () => {
    if (panel.hidden) return;
    placePanel(panel, launcher);
  };

  panel.hidden = !state.settings.showPanel;
  launcher.setAttribute('aria-expanded', String(!panel.hidden));
  syncPanelPosition();

  let drag = null;
  let suppressClick = false;

  launcher.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const rect = launcher.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      moved: false,
    };
    launcher.setPointerCapture?.(event.pointerId);
  });

  launcher.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    launcher.dataset.dragging = 'true';
    launcherPos = placeLauncher(launcher, { left: drag.originLeft + dx, top: drag.originTop + dy });
    syncPanelPosition();
  });

  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved) {
      writeLauncherPos(launcherPos);
      suppressClick = true;
    }
    delete launcher.dataset.dragging;
    drag = null;
  };

  launcher.addEventListener('pointerup', endDrag);
  launcher.addEventListener('pointercancel', endDrag);

  launcher.addEventListener('click', (event) => {
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    setSetting('showPanel', panel.hidden);
  });

  root.getElementById('close')?.addEventListener('click', () => setSetting('showPanel', false));

  solveBtn.addEventListener(
    'click',
    runButton(solveBtn, 'resolver', async () => {
      const solved = await solveCurrent();
      if (!solved) setStatus('nada resolvido');
    }),
  );

  autoBtn.addEventListener('click', () => setSetting('autoPlay', !state.settings.autoPlay));

  const input = (id) => {
    const el = root.getElementById(id);
    return el && 'value' in el ? el.value : '';
  };

  for (const action of root.querySelectorAll('[data-action]')) {
    action.addEventListener(
      'click',
      runButton(action, action.textContent.trim() || action.dataset.action, async () => {
        const kind = action.dataset.action;
        if (kind === 'xp') {
          const result = await farmXp(1);
          bumpStats({ xp: result.xp });
          log(`farm xp: +${result.xp} xp (${result.runs.length} lição)`);
          setStatus(`+${result.xp} xp`);
          return;
        }
        if (kind === 'story') {
          const result = await farmStory();
          bumpStats({ xp: result.awardedXp });
          log(`farm história: +${result.awardedXp} xp`);
          setStatus(`+${result.awardedXp} xp (história)`);
          return;
        }
        if (kind === 'xp-target') {
          const raw = input('xp-target');
          if (raw === '' || raw === null) throw new Error('digite o XP alvo');
          const target = Number(raw);
          const result = await farmXpTarget(target, {
            onProgress: ({ xp, target: t, lessons }) => setStatus(`+${xp}/${t} xp (${lessons} lições)…`),
          });
          bumpStats({ xp: result.xp });
          log(`xp alvo: +${result.xp}/${result.target} xp (${result.lessons} lições)${result.reached ? '' : ' [limite]'}`);
          setStatus(`+${result.xp}/${result.target} xp`);
          return;
        }
        if (kind === 'streak') {
          const days = Number(input('streak-days') || 1);
          const result = await farmStreakDays(days, {
            onProgress: ({ completed, total, day }) => setStatus(`streak ${completed}/${total} (${day})…`),
          });
          bumpStats({ xp: result.xp });
          const before = result.streak_before ?? '?';
          const after = result.streak_after ?? '?';
          log(`streak: +${result.completed} dia(s), ${before} -> ${after}, +${result.xp} xp`);
          setStatus(`streak ${before} -> ${after}`);
          return;
        }
        if (kind === 'freeze') {
          const count = Number(input('freeze-count') || 1);
          const result = await addStreakFreeze(count, {
            onProgress: ({ completed, total }) => setStatus(`freeze ${completed}/${total}…`),
          });
          log(`freeze: +${result.added} streak_freeze`);
          setStatus(`+${result.added} freeze`);
          return;
        }
        if (kind === 'gems') {
          const result = await claimGems({
            onProgress: ({ claimed, total }) => setStatus(`gemas ${claimed}/${total}…`),
          });
          log(`gemas: +${result.total_claimed} (${result.claimed}/${result.pending} rewards, falhas ${result.failed})`);
          setStatus(`+${result.total_claimed} gemas`);
          return;
        }
        if (kind === 'achievements-claim') {
          const result = await claimAchievements({
            onProgress: ({ claimed, name, tier }) => setStatus(`conquista ${name} t${tier} (${claimed})…`),
          });
          log(`conquistas: ${result.claimed.length} reivindicada(s), ${result.maxed}/${result.total} no máximo, falhas ${result.failed.length}`);
          setStatus(`${result.maxed}/${result.total} conquistas no máximo`);
          return;
        }
        if (kind === 'achievements-max') {
          const result = await maximizeAchievements({
            onProgress: (p) => {
              if (p.phase === 'claim') setStatus(`claim ${p.name} t${p.tier} (${p.claimed})…`);
              else if (p.phase === 'streak') setStatus(`max: +${p.days} dia(s) streak…`);
              else if (p.phase === 'streak_day') setStatus(`max: streak ${p.completed}/${p.total} (${p.day})…`);
              else if (p.phase === 'xp') setStatus(`max: farm ${p.targetXp}xp (${p.pending} pendentes)…`);
              else if (p.phase === 'xp_progress') setStatus(`max: +${p.xp}/${p.target} xp…`);
            },
          });
          if (result.total_xp) bumpStats({ xp: result.total_xp });
          log(`max conquistas: ${result.maxed_count}/${result.total} no máximo, +${result.claimed.length} claim(s), +${result.lessons} lições, +${result.streak_days_added} dia(s) streak, +${result.total_xp} xp`);
          setStatus(result.maxed ? `todas no máximo (${result.total})` : `${result.maxed_count}/${result.total} no máximo`);
          return;
        }
        if (kind === 'badge') {
          const month = input('badge-month');
          const year = input('badge-year');
          const result = await claimMonthlyBadge({
            month: month === '' ? undefined : Number(month),
            year: year === '' ? undefined : Number(year),
          });
          log(`badge ${result.year}-${String(result.month).padStart(2, '0')}: ${result.granted ? 'concedido' : 'enviado'} (${result.title || result.goal_id})`);
          setStatus(`badge ${String(result.month).padStart(2, '0')}/${result.year}`);
          return;
        }
      }),
    );
  }

  root.getElementById('reset')?.addEventListener('click', () => {
    resetStats();
    log('estatísticas resetadas');
  });

  root.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-key]');
    if (!button) return;
    const key = button.dataset.key;
    const next = !state.settings[key];
    setSetting(key, next);
    if (key === 'lessonShortener') {
      if (next && /\/(lesson|practice|quest|mistakes-review)\b/.test(location.pathname)) {
        setStatus('encurtador de sessão ativo, recarregando sessão…');
        location.reload();
        return;
      }
      setStatus(next ? 'encurtador de sessão ativo na próxima sessão' : 'encurtador de sessão desativado');
    } else if (key === 'storyShortener') {
      if (next && /\/(stories?|story)\b/.test(location.pathname)) {
        setStatus('encurtador de história ativo, recarregando história…');
        location.reload();
        return;
      }
      setStatus(next ? 'encurtador de história ativo na próxima história' : 'encurtador de história desativado');
    }
  });

  function render() {
    panel.hidden = !state.settings.showPanel;
    launcher.setAttribute('aria-expanded', String(!panel.hidden));
    statusEl.textContent = state.status;
    solvedEl.textContent = String(state.stats.solved || 0);
    xpEl.textContent = String(state.stats.xp || 0);
    autoBtn.setAttribute('aria-pressed', String(state.settings.autoPlay));

    for (const button of root.querySelectorAll('[data-key]')) {
      button.setAttribute('aria-pressed', String(Boolean(state.settings[button.dataset.key])));
    }

    logEl.replaceChildren(
      ...state.logs.slice(-12).map((entry) => {
        const line = document.createElement('div');
        line.className = entry.level;
        const time = new Date(entry.time).toLocaleTimeString([], { hour12: false });
        line.textContent = `${time}  ${entry.message}`;
        return line;
      }),
    );
    logEl.scrollTop = logEl.scrollHeight;
    syncPanelPosition();
  }

  window.addEventListener('resize', () => {
    launcherPos = placeLauncher(launcher, launcherPos);
    syncPanelPosition();
  });

  (document.body || document.documentElement).appendChild(host);
  document.documentElement.dataset.duopro = '1';
  subscribe(render);
  render();
}
