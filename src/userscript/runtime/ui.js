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

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
button { font: inherit; cursor: pointer; border: 0; }
#launcher {
  position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); z-index: 2147483647;
  width: 52px; height: 52px; border-radius: 16px;
  background: linear-gradient(145deg, #10241a, #07130d);
  color: #8df5b1; border: 1px solid #2c6b45;
  box-shadow: 0 10px 30px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08);
  font-weight: 800; font-size: 15px; letter-spacing: .5px;
  touch-action: manipulation;
}
#launcher:hover { border-color: #4ac47c; }
#panel {
  position: fixed; right: 16px; bottom: calc(78px + env(safe-area-inset-bottom, 0px)); z-index: 2147483647;
  width: min(344px, calc(100vw - 24px)); max-height: min(70vh, 640px); overflow: auto;
  padding: 14px; border-radius: 18px;
  background: rgba(9, 15, 12, .96);
  color: #d7e4dc; border: 1px solid #24382d;
  box-shadow: 0 24px 60px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.05);
  backdrop-filter: blur(18px);
}
#panel[hidden] { display: none; }
header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.brand { display: flex; align-items: center; gap: 9px; }
.mark {
  width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center;
  background: #123322; color: #8df5b1; font-weight: 800; font-size: 11px; border: 1px solid #2c6b45;
}
.brand strong { display: block; font-size: 13px; letter-spacing: .2px; }
.brand small { display: block; font-size: 10px; color: #6f8a7b; }
#close { background: transparent; color: #6f8a7b; font-size: 18px; line-height: 1; padding: 4px 6px; }
#close:hover { color: #d7e4dc; }
.status {
  margin: 0 0 10px; padding: 8px 10px; border-radius: 10px;
  background: #0d1a13; border: 1px solid #1d3026; color: #8fb8a1;
  font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.row { display: flex; gap: 8px; }
.row + .row { margin-top: 8px; }
.btn {
  flex: 1; padding: 9px 10px; border-radius: 10px;
  background: #12211a; color: #cfe6d8; border: 1px solid #24382d;
  font-size: 12px; font-weight: 600;
}
.btn:hover { border-color: #3a5c49; }
.btn.primary { background: #1c5c39; border-color: #2f8a56; color: #eafff1; }
.btn.primary:hover { background: #226b43; }
.btn[aria-pressed="true"] { background: #173d29; border-color: #47b877; color: #b9ffd4; }
.btn:disabled { opacity: .5; cursor: progress; }
.section { margin-top: 12px; }
.label { display: block; margin-bottom: 6px; font-size: 10px; text-transform: uppercase; letter-spacing: .9px; color: #5f7a6b; }
.switch {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  padding: 8px 10px; margin-top: 5px; border-radius: 10px;
  background: #0d1812; border: 1px solid #1d3026; color: #a9c4b4; font-size: 12px;
}
.switch::after {
  content: ""; width: 26px; height: 15px; border-radius: 999px;
  background: #1c2a22; border: 1px solid #2c4436; transition: background .15s;
}
.switch[aria-pressed="true"] { color: #c8ffdd; border-color: #2f6b48; }
.switch[aria-pressed="true"]::after { background: #47b877; border-color: #6adf9a; }
.stats {
  display: flex; gap: 14px; margin-top: 12px; padding: 8px 10px;
  border-radius: 10px; background: #0b1510; border: 1px solid #182a20;
  font-size: 11px; color: #6f8a7b;
}
.stats b { color: #b9ffd4; font-variant-numeric: tabular-nums; }
.field {
  flex: 1; min-width: 0; padding: 9px 10px; border-radius: 10px;
  background: #09120d; color: #d7e4dc; border: 1px solid #24382d;
  font-size: 12px; font-weight: 600;
}
.field::placeholder { color: #52685c; }
.field:focus { outline: none; border-color: #3a5c49; }
.field-sm { max-width: 84px; }
.field-xs { max-width: 72px; }
.log {
  margin-top: 10px; padding: 8px 10px; height: 92px; overflow: auto;
  border-radius: 10px; background: #060d09; border: 1px solid #14231a;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; line-height: 1.55;
}
.log div { color: #6f8a7b; white-space: pre-wrap; word-break: break-word; }
.log div.warn { color: #d8b25e; }
.log div.error { color: #e07575; }
footer { display: flex; gap: 8px; margin-top: 10px; }
footer .switch { flex: 1; margin: 0; }
.ghost {
  padding: 8px 10px; border-radius: 10px; background: transparent;
  border: 1px solid #24382d; color: #6f8a7b; font-size: 11px;
}
.ghost:hover { color: #e07575; border-color: #5c3030; }
`;

const TEMPLATE = `
<button id="launcher" title="DuoPRO Open">DP</button>
<section id="panel" hidden>
  <header>
    <div class="brand">
      <span class="mark">DP</span>
      <div><strong>DuoPRO Open</strong><small>v__DUOPRO_VERSION__ · engine local</small></div>
    </div>
    <button id="close" title="fechar">×</button>
  </header>
  <p class="status" id="status">aguardando desafio…</p>
  <div class="row">
    <button class="btn primary" id="solve">Resolver</button>
    <button class="btn" id="auto" aria-pressed="false">Auto</button>
  </div>
  <div class="section">
    <span class="label">Desbloqueios locais</span>
    <button class="switch" data-key="superUnlock">Super / Max</button>
    <button class="switch" data-key="lessonShortener">Encurtar lições</button>
    <button class="switch" data-key="storyShortener">Encurtar histórias</button>
  </div>
  <div class="section">
    <span class="label">Farm com seu cookie</span>
    <div class="row">
      <button class="btn" data-action="xp">+ XP</button>
      <button class="btn" data-action="story">História XP</button>
    </div>
    <div class="row">
      <input class="field" id="xp-target" type="number" min="1" max="50000" inputmode="numeric" placeholder="XP alvo">
      <button class="btn" data-action="xp-target">+ XP alvo</button>
    </div>
  </div>
  <div class="section">
    <span class="label">Conta</span>
    <div class="row">
      <input class="field field-sm" id="streak-days" type="number" min="1" max="365" inputmode="numeric" value="1" placeholder="dias">
      <button class="btn" data-action="streak">+ Streak</button>
    </div>
    <div class="row">
      <input class="field field-sm" id="freeze-count" type="number" min="1" max="50" inputmode="numeric" value="1" placeholder="qtd">
      <button class="btn" data-action="freeze">+ Freeze</button>
    </div>
    <div class="row">
      <button class="btn" data-action="gems">Reclamar gemas</button>
    </div>
    <div class="row">
      <button class="btn" data-action="achievements-claim">Reivindicar conquistas</button>
    </div>
    <div class="row">
      <button class="btn" data-action="achievements-max">Maximizar conquistas</button>
    </div>
    <div class="row">
      <input class="field field-xs" id="badge-month" type="number" min="1" max="12" inputmode="numeric" placeholder="mês">
      <input class="field field-xs" id="badge-year" type="number" min="2021" max="2100" inputmode="numeric" placeholder="ano">
      <button class="btn" data-action="badge">Badge</button>
    </div>
  </div>
  <div class="stats">
    <span>resolvidos <b id="solved">0</b></span>
    <span>xp <b id="xp">0</b></span>
  </div>
  <div class="log" id="log"></div>
  <footer>
    <button class="switch" data-key="safeMode">Modo seguro</button>
    <button class="ghost" id="reset">resetar</button>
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

export function mountUi() {
  if (document.getElementById('duopro-host')) return;
  const host = document.createElement('div');
  host.id = 'duopro-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style>${TEMPLATE}`;

  const panel = root.getElementById('panel');
  const statusEl = root.getElementById('status');
  const solvedEl = root.getElementById('solved');
  const xpEl = root.getElementById('xp');
  const logEl = root.getElementById('log');
  const autoBtn = root.getElementById('auto');
  const solveBtn = root.getElementById('solve');

  if (!panel || !statusEl || !solvedEl || !xpEl || !logEl || !autoBtn || !solveBtn) {
    throw new Error('estrutura da UI incompleta');
  }

  panel.hidden = !state.settings.showPanel;

  root.getElementById('launcher')?.addEventListener('click', () => {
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
    setSetting(button.dataset.key, !state.settings[button.dataset.key]);
  });

  function render() {
    panel.hidden = !state.settings.showPanel;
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
  }

  (document.body || document.documentElement).appendChild(host);
  document.documentElement.dataset.duopro = '1';
  subscribe(render);
  render();
}
