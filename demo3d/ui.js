// Comic-style screens and HUD for the 3D demo, built in the DOM over the canvas.
const CSS = `
:root { --paper: #f3ead7; --ink: #2b2118; --sun: #ffd23f; --brick: #d8644f; --sky: #5fb3e8; }
.ui { position: fixed; font-family: "Chewy", sans-serif; color: var(--ink); user-select: none; -webkit-user-select: none; }
.ui [hidden] { display: none !important; }
.title { font-family: "Bangers", sans-serif; color: var(--sun); -webkit-text-stroke: 2px var(--ink); text-shadow: 4px 4px 0 var(--ink); letter-spacing: 2px; margin: 0; }
.btn { font-family: "Bangers", sans-serif; font-size: 26px; letter-spacing: 1px; color: #fff; background: var(--brick); border: 4px solid var(--ink);
  border-radius: 14px; box-shadow: 4px 4px 0 var(--ink); padding: 10px 22px; cursor: pointer; -webkit-text-stroke: 1px var(--ink); }
.btn:active { transform: translate(3px, 3px); box-shadow: 1px 1px 0 var(--ink); }
.btn:focus-visible { outline: 4px solid var(--sky); outline-offset: 3px; }
.btn.alt { background: var(--sky); }
.btn small { display: block; font-family: "Chewy", sans-serif; font-size: 15px; -webkit-text-stroke: 0; letter-spacing: 0; }
#start { inset: 0; display: grid; place-items: center; background: rgba(243,234,215,0.35); padding: max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px)); }
#start .card { background: var(--paper); border: 5px solid var(--ink); border-radius: 22px; box-shadow: 8px 8px 0 var(--ink); padding: 18px 22px 22px;
  max-width: 640px; width: 100%; display: grid; gap: 14px; justify-items: center; text-align: center; transform: rotate(-1deg); }
#start .title { font-size: clamp(44px, 11vw, 84px); line-height: 0.95; }
#start .sub { font-size: 18px; margin-top: -6px; }
#start .who { font-family: "Bangers", sans-serif; font-size: 22px; letter-spacing: 1px; }
.pick { display: grid; gap: 8px; justify-items: center; }
.pick-row { display: flex; gap: 8px; justify-content: center; }
.pick button { background: #fff; border: 4px solid var(--ink); border-radius: 14px; padding: 6px 6px 2px; cursor: pointer; display: grid; justify-items: center;
  font-family: "Chewy", sans-serif; font-size: 15px; color: var(--ink); width: 84px; }
.pick button img { height: 92px; width: auto; max-width: 100%; object-fit: contain; }
.pick button[aria-pressed="true"] { background: var(--sun); transform: translateY(-4px); box-shadow: 0 4px 0 var(--ink); }
.modes { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
#race { right: max(14px, env(safe-area-inset-right, 0px)); top: max(12px, env(safe-area-inset-top, 0px)); background: #fff; border: 4px solid var(--ink);
  border-radius: 14px; box-shadow: 4px 4px 0 var(--ink); padding: 6px 14px; text-align: right; pointer-events: none; }
#race .time { font-family: "Bangers", sans-serif; font-size: 36px; color: var(--sun); -webkit-text-stroke: 1.5px var(--ink); font-variant-numeric: tabular-nums; }
#arrow { left: 50%; top: max(70px, calc(env(safe-area-inset-top, 0px) + 60px)); width: 0; height: 0; pointer-events: none; }
#arrow div { position: absolute; left: -22px; top: -26px; width: 44px; height: 52px; background: var(--sun); border: 0;
  clip-path: polygon(50% 0, 100% 100%, 50% 78%, 0 100%); filter: drop-shadow(0 0 0 var(--ink)) drop-shadow(2px 3px 0 var(--ink)); }
#exit { right: max(14px, env(safe-area-inset-right, 0px)); bottom: max(40px, calc(env(safe-area-inset-bottom, 0px) + 34px)); font-size: 18px; padding: 6px 14px; background: #fff; color: var(--ink); -webkit-text-stroke: 0; }
#race .time.low { color: #ff5a4a; }
#start { overflow-y: auto; }
.routes-title { font-family: "Bangers", sans-serif; font-size: 22px; letter-spacing: 1px; }
.routes { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; width: 100%; }
.routes .btn { font-size: 19px; padding: 8px 10px; text-align: left; }
.routes .btn small { font-size: 14px; }
#race .place { font-family: "Bangers", sans-serif; font-size: 24px; letter-spacing: 1px; }
#hint { left: 0; right: 0; bottom: max(14px, env(safe-area-inset-bottom, 0px)); text-align: center; font-size: 16px; pointer-events: none; text-shadow: 0 0 4px #fff, 0 0 6px #fff; }
#credit { right: max(8px, env(safe-area-inset-right, 0px)); bottom: max(4px, env(safe-area-inset-bottom, 0px)); font: 11px sans-serif; color: #4a3f33; pointer-events: none; }
#count { inset: 0; display: grid; place-items: center; pointer-events: none; }
#count .title { font-size: 150px; }
#finish { inset: 0; display: grid; place-items: center; background: rgba(43,33,24,0.25); padding: 16px; }
#finish .card { background: var(--paper); border: 5px solid var(--ink); border-radius: 22px; box-shadow: 8px 8px 0 var(--ink); padding: 18px 26px 22px;
  display: grid; gap: 10px; justify-items: center; text-align: center; max-width: 440px; width: 100%; }
#finish .title { font-size: 46px; }
#finish .time { font-family: "Bangers", sans-serif; font-size: 70px; color: #fff; -webkit-text-stroke: 2px var(--ink); text-shadow: 4px 4px 0 var(--ink); font-variant-numeric: tabular-nums; }
#status { inset: 0; display: grid; place-items: center; font-family: "Bangers", sans-serif; font-size: 34px; color: var(--sun); -webkit-text-stroke: 1.5px var(--ink); background: var(--paper); }
#score { left: max(14px, env(safe-area-inset-left, 0px)); top: max(12px, env(safe-area-inset-top, 0px)); background: #fff; border: 4px solid var(--ink);
  border-radius: 14px; box-shadow: 4px 4px 0 var(--ink); padding: 4px 12px; pointer-events: none; display: flex; align-items: center; gap: 8px; }
#score .pts { font-family: "Bangers", sans-serif; font-size: 32px; color: var(--sun); -webkit-text-stroke: 1.5px var(--ink); font-variant-numeric: tabular-nums; }
#score .combo { font-family: "Bangers", sans-serif; font-size: 22px; color: #fff; background: var(--brick); border: 3px solid var(--ink); border-radius: 10px; padding: 0 6px; }
#jump { left: max(14px, env(safe-area-inset-left, 0px)); bottom: max(40px, calc(env(safe-area-inset-bottom, 0px) + 34px)); width: 104px; height: 104px; border-radius: 50%;
  padding: 0; font-size: 30px; line-height: 0.95; background: var(--sun); color: var(--ink); -webkit-text-stroke: 0; touch-action: none; }
#throw { left: max(128px, calc(env(safe-area-inset-left, 0px) + 114px)); bottom: max(40px, calc(env(safe-area-inset-bottom, 0px) + 34px)); width: 84px; height: 84px; border-radius: 50%;
  padding: 0; font-size: 34px; background: #d7ef3f; color: var(--ink); -webkit-text-stroke: 0; display: grid; place-items: center; line-height: 1; touch-action: none; }
#throw b { font-family: "Bangers", sans-serif; font-size: 22px; font-weight: normal; }
#throw:disabled { opacity: 0.45; }
#warn { left: 50%; top: max(84px, calc(env(safe-area-inset-top, 0px) + 74px)); transform: translateX(-50%); font-family: "Bangers", sans-serif; font-size: 30px; letter-spacing: 1px;
  color: #fff; background: #ff5a4a; border: 4px solid var(--ink); border-radius: 12px; padding: 2px 14px; pointer-events: none; animation: blink 0.35s steps(2) infinite; }
#pops { left: 0; right: 0; top: 30%; height: 0; pointer-events: none; }
#pops div { position: absolute; left: 50%; font-family: "Bangers", sans-serif; font-size: 40px; letter-spacing: 1px; white-space: nowrap; color: var(--sun);
  -webkit-text-stroke: 2px var(--ink); text-shadow: 3px 3px 0 var(--ink); animation: pop 1s ease-out forwards; }
#pops div.small { font-size: 26px; }
#pops div.bad { color: #ff5a4a; }
#finish.low { background: none; place-items: end center; }
#finish.low .card { max-width: 400px; padding: 10px 18px 14px; gap: 6px; }
#finish.low .title { font-size: 32px; }
#finish.low .time { font-size: 46px; }
#finish .score { font-family: "Bangers", sans-serif; font-size: 34px; color: var(--sun); -webkit-text-stroke: 1.5px var(--ink); }
@keyframes pop { 0% { transform: translate(-50%, 10px) scale(0.6); opacity: 0; } 15% { transform: translate(-50%, 0) scale(1.1); opacity: 1; }
  70% { opacity: 1; } 100% { transform: translate(-50%, -70px) scale(1); opacity: 0; } }
@keyframes blink { 50% { opacity: 0.55; } }
/* Phones: a compact card at the bottom, so the town shows above it */
@media (max-width: 600px), (max-height: 560px) {
  #start { place-items: end center; background: none; }
  #start .card { gap: 7px; padding: 10px 12px 12px; transform: none; border-width: 4px; box-shadow: 5px 5px 0 var(--ink); }
  #start .title { font-size: 40px; -webkit-text-stroke: 1.5px var(--ink); text-shadow: 3px 3px 0 var(--ink); }
  #start .sub { font-size: 13px; margin-top: -4px; }
  #start .who, .routes-title { font-size: 17px; }
  .pick { display: flex; gap: 5px; }
  .pick-row { display: contents; }
  .pick button { width: 58px; padding: 3px 3px 1px; font-size: 12px; border-width: 3px; border-radius: 10px; }
  .pick button img { height: 56px; }
  .routes { grid-template-columns: 1fr 1fr; gap: 6px; }
  .routes .btn { font-size: 15px; padding: 5px 8px; border-width: 3px; box-shadow: 3px 3px 0 var(--ink); }
  .routes .btn small { font-size: 11px; }
}
/* Phones held sideways: very little height, so drop the subtitle and spread the card wide */
@media (max-height: 560px) {
  #start .card { max-width: 820px; }
  #start .sub { display: none; }
  #start .title { font-size: 32px; }
  .routes { grid-template-columns: repeat(3, 1fr); }
}
@media (prefers-reduced-motion: reduce) { #start .card { transform: none; } #pops div, #warn { animation-duration: 0s; } }
`;

export const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const fmtClock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return document.body.appendChild(t.content.firstChild);
}

export function createUI(family, assetUrl) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const status = el('<div id="status" class="ui">Loading Eindhoven…</div>');
  // Show crashes on screen instead of an endless loading message (handy on phones without a console)
  const oops = (msg) => { status.hidden = false; status.style.fontSize = '20px'; status.textContent = `Oops: ${msg}`; };
  addEventListener('error', (e) => oops(e.message));
  addEventListener('unhandledrejection', (e) => oops(e.reason?.message || String(e.reason)));
  const race = el('<div id="race" class="ui" hidden><div class="time" id="race-time">0:00.0</div><div class="place" id="race-place"></div><div id="race-left"></div><div id="race-cp"></div></div>');
  const arrow = el('<div id="arrow" class="ui" hidden><div></div></div>');
  const exit = el('<button id="exit" class="ui btn" type="button" hidden>✕ Exit</button>');
  const score = el('<div id="score" class="ui" hidden><span class="pts">⭐ 0</span><span class="combo">×1</span></div>');
  const throwBtn = el('<button id="throw" class="ui btn" type="button" aria-label="Throw a tennis ball" hidden><span>🎾<br><b>3</b></span></button>');
  const jumpBtn = el('<button id="jump" class="ui btn" type="button" aria-label="Jump" hidden>⬆<br>JUMP</button>');
  const warn = el('<div id="warn" class="ui" hidden>🎾 INCOMING!</div>');
  const pops = el('<div id="pops" class="ui"></div>');
  const hint = el('<div id="hint" class="ui"></div>');
  el('<div id="credit" class="ui">Map data © OpenStreetMap contributors</div>');
  const count = el('<div id="count" class="ui" hidden><p class="title"></p></div>');
  const finish = el(`<div id="finish" class="ui" hidden><div class="card">
      <p class="title" id="fin-title"></p><div class="time" id="fin-time"></div><div class="score" id="fin-score"></div><div id="fin-note"></div>
      <div class="modes"><button class="btn" type="button" id="fin-again">↻ Race again</button><button class="btn alt" type="button" id="fin-menu">Menu</button></div>
    </div></div>`);
  const start = el(`<div id="start" class="ui" hidden><div class="card">
      <h1 class="title">EINDHOVEN</h1><div class="sub">A family comic bike race on the real streets of Eindhoven</div>
      <div class="who">Who are you playing?</div><div class="pick" id="pick"></div>
      <div class="routes-title">🚲 Race to…</div><div class="routes" id="routes"></div>
    </div></div>`);

  // Parents on the top row, kids on the second
  let chosen = family[0].id;
  const pick = start.querySelector('#pick');
  const rows = [1, 2].map(() => pick.appendChild(Object.assign(document.createElement('div'), { className: 'pick-row' })));
  const buttons = [];
  for (const f of family) {
    if (f.dog) continue;
    const b = el(`<button type="button" aria-pressed="false"><img alt="" src="${assetUrl(`../assets/characters/${f.id}_front.webp`)}">${f.name}</button>`);
    rows[f.kid ? 1 : 0].appendChild(b);
    buttons.push(b);
    b.addEventListener('click', () => {
      chosen = f.id;
      for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
    });
    if (f.id === chosen) b.setAttribute('aria-pressed', 'true');
  }

  let exitHandler = null, throwHandler = null, jumpHandler = null, shown = '';
  exit.addEventListener('click', () => exitHandler && exitHandler());
  // pointerdown, so a thumb can throw while the other one keeps pedalling
  throwBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); throwHandler && throwHandler(); });
  jumpBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); jumpHandler && jumpHandler(); });

  return {
    ready() { status.hidden = true; },
    // routes: [{ id, emoji, name, from (start neighbourhood), km (the whole trip), stages, best (high score, 0 if none) }]
    showStart(routes, onRace) {
      start.hidden = false; race.hidden = arrow.hidden = finish.hidden = score.hidden = warn.hidden = true;
      hint.textContent = '';
      const list = start.querySelector('#routes');
      list.replaceChildren(...routes.map((r) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn';
        b.innerHTML = `${r.emoji} ${r.name}<small>from ${r.from} · ${r.km} km · ${r.stages > 1 ? `${r.stages} stages` : '1 stage'}${r.best ? ` · 🏆 ${r.best.toLocaleString('en')}` : ''}</small>`;
        b.onclick = () => { start.hidden = true; onRace(chosen, r.id); };
        return b;
      }));
    },
    loading(text) { status.hidden = !text; if (text) { status.style.fontSize = ''; status.textContent = text; } },
    exitButton(show, onClick) { exit.hidden = !show; exitHandler = onClick; },
    racing() { race.hidden = score.hidden = false; },
    jumpButton(show, onClick) { jumpBtn.hidden = !show; jumpHandler = onClick; },
    throwButton(show, count, onClick) {
      throwBtn.hidden = !show; throwHandler = onClick;
      if (show && throwBtn.dataset.n !== String(count)) { throwBtn.dataset.n = count; throwBtn.querySelector('b').textContent = count; throwBtn.disabled = !count; }
    },
    score(points, mult) {
      const now = `${points}|${mult}`;
      if (now === shown) return;
      shown = now;
      score.querySelector('.pts').textContent = `⭐ ${points.toLocaleString('en')}`;
      score.querySelector('.combo').textContent = `×${mult}`;
    },
    warn(on) { if (warn.hidden === on) warn.hidden = !on; },
    pop(text, small = false, bad = false) {
      const d = document.createElement('div');
      d.textContent = text;
      if (small) d.classList.add('small');
      if (bad) d.classList.add('bad');
      d.style.marginLeft = `${Math.round((Math.random() - 0.5) * 60)}px`;
      pops.appendChild(d);
      setTimeout(() => d.remove(), 1000);
    },
    hint(text) { hint.textContent = text; },
    raceStats(timeLeft, left, cp, cpTotal, place, racers, stage) {
      const clock = race.querySelector('#race-time');
      clock.textContent = `⏱ ${fmtClock(timeLeft)}`;
      clock.classList.toggle('low', timeLeft < 20);
      race.querySelector('#race-place').textContent = `${['1st', '2nd', '3rd', '4th'][place - 1]} of ${racers}`;
      race.querySelector('#race-left').textContent = `📍 ${left >= 1000 ? (left / 1000).toFixed(1) + ' km' : Math.round(left) + ' m'} to go`;
      race.querySelector('#race-cp').textContent = `${stage ? stage + ' · ' : ''}🚩 ${cp}/${cpTotal}`;
    },
    arrow(deg) { arrow.hidden = deg == null; if (deg != null) arrow.firstChild.style.transform = `rotate(${deg}deg)`; },
    countdown(onGo) {
      const t = count.querySelector('.title');
      count.hidden = false;
      ['3', '2', '1', 'GO!'].forEach((s, i) => setTimeout(() => { t.textContent = s; if (s === 'GO!') onGo(); }, i * 800));
      setTimeout(() => { count.hidden = true; }, 3600);
    },
    showFinish(title, time, note, onAgain, onMenu, againLabel = '↻ Race again', points = '', low = false) {
      finish.hidden = false; warn.hidden = true;
      finish.classList.toggle('low', low);
      finish.querySelector('#fin-score').textContent = points;
      finish.querySelector('#fin-again').textContent = againLabel;
      finish.querySelector('#fin-title').textContent = title;
      finish.querySelector('#fin-time').textContent = fmtTime(time);
      finish.querySelector('#fin-note').textContent = note;
      finish.querySelector('#fin-again').onclick = () => { finish.hidden = true; onAgain(); };
      finish.querySelector('#fin-menu').onclick = () => { finish.hidden = true; onMenu(); };
    },
  };
}
