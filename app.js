/* app.js — interfaz. Depende de ranks.js (window.Ranks). */
(() => {
  'use strict';
  const { TIERS, MUSCLES, LOWER, EX, MAX_REPS, lookup, exerciseProgress, loadHevy, analyse, summary, e1rm, periodBounds, simulateMuscle, scoreExercise, tierIndex, formatDate, exportSummary } = Ranks;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n1 = x => x.toFixed(1);
  const points = x => n1(Math.floor(x * 10) / 10);

  const OVERRIDE_KEY = 'harmony-exercise-classification';
  const userOverrides = Object.create(null);
  try {
    for (const [name, rule] of Object.entries(JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}') || {})) {
      if (rule && Object.hasOwn(MUSCLES, rule.muscle)) userOverrides[name] = rule;
    }
  } catch (_) {}
  const overrides = () => state.demo ? state.demoOverrides : userOverrides;
  const analysisOptions = () => ({ bodyweight: bodyweight(), sex: $('#sex').value, ...state.period, overrides: overrides() });
  const state = { period: {}, dateBounds: null, progressExercise: '', demoOverrides: Object.create(null), demo: false, rows: null, result: null, v: {}, selected: null, view: 'front', guide: {}, sim: {} };

  /* ---------- Notificaciones Toast ---------- */
  function showToast(msg, type = 'info') {
    const t = document.createElement('div');
    t.className = 'toast' + (type !== 'info' ? ' ' + type : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2500);
    setTimeout(() => t.remove(), 3000);
  }

  /* ---------- Historial ---------- */
  async function saveHistory(csv) {
    if (!state.result) return;
    const bw = bodyweight();
    const entry = Ranks.exportSummary ? Ranks.exportSummary(state.result, bw) : null;
    if (!entry) return;
    if (globalThis.crypto?.subtle) {
      const bytes = new TextEncoder().encode(csv.replace(/\r\n/g, '\n').trim());
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      entry.source = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    }
    let hist = []; try { hist = JSON.parse(localStorage.getItem('ranks-history') || '[]'); } catch(_) {}
    if (entry.source && hist.some(h => h.source === entry.source)) return;
    hist.push(entry);
    if (hist.length > 50) hist = hist.slice(-50);
    try { localStorage.setItem('ranks-history', JSON.stringify(hist)); } catch(_) {}
  }
  function renderHistory() {
    const el = document.querySelector('#historyList'); if (!el) return;
    const histSec = document.querySelector('#history');
    let hist = []; try { hist = JSON.parse(localStorage.getItem('ranks-history') || '[]'); } catch(_) {}
    const disclosure = $('#welcomeHistory');
    const hasHistory = !state.demo && hist.length > 0;
    disclosure.hidden = !!state.rows || !hasHistory;
    histSec.hidden = !hasHistory;
    if (!hasHistory) return;
    const slot = state.rows ? $('#results') : disclosure;
    if (histSec.parentElement !== slot) slot.append(histSec);
    el.innerHTML = hist.slice().reverse().slice(0, 10).map(h => {
      const d = Ranks.formatDate ? Ranks.formatDate(h.date) : new Date(h.date).toLocaleDateString();
      return '<div class="history-item"><span class="date">' + esc(d) + '</span><span class="rank" style="color:' + (TIERS.find(t=>t.name===(h.globalTier === 'Top 1%' ? 'Élite' : h.globalTier))||TIERS[0]).color + '">' + esc(h.globalTier === 'Top 1%' ? 'Élite' : h.globalTier) + ' · ' + h.global + '</span><span>Sim: ' + (h.symmetry != null ? h.symmetry + '%' : '–') + '</span></div>';
    }).join('');
  }

  /* ---------- Evolución por ejercicio ---------- */
  function renderProgress(rebuild = true) {
    const card = $('#progress'), select = $('#progressExercise'), chart = $('#trendChart');
    card.hidden = !state.result;
    if (card.hidden) return;
    if (rebuild) {
      const byName = state.result.exercises.slice().sort((a, b) => a.name.localeCompare(b.name));
      const first = state.result.muscles.pecho?.top || Object.values(state.result.muscles).find(Boolean)?.top;
      if (!byName.some(e => e.name === state.progressExercise)) state.progressExercise = first?.name || '';
      select.replaceChildren(...byName.map(e => new Option(e.name, e.name)));
      select.value = state.progressExercise;
    }
    const selected = state.result.exercises.find(e => e.name === state.progressExercise);
    const points = exerciseProgress(state.rows, state.progressExercise, analysisOptions());
    const msg = $('#progressSummary'), dates = $('#progressDates');
    dates.hidden = points.length < 2;
    chart.toggleAttribute('hidden', dates.hidden);
    $('#progressNote').textContent = 'Mejor 1RM estimado por día, no por importación. La simulación no cambia esta gráfica.' +
      (selected?.bw ? ' Para este ejercicio se usa tu peso corporal actual en todas las fechas.' : '');
    if (points.length < 2) {
      msg.textContent = points.length ? 'Solo hay un día válido para este ejercicio en el periodo elegido.' :
        'No hay series con fecha válida para este ejercicio.';
      return;
    }
    const first = points[0], last = points.at(-1), delta = last.e1rm - first.e1rm;
    const kg = x => n1(x).replace('.', ',') + ' kg';
    const signed = Math.round(delta * 10) === 0 ? 'sin cambio' : (delta > 0 ? '+' : '−') + kg(Math.abs(delta));
    msg.textContent = `${kg(first.e1rm)} → ${kg(last.e1rm)} · ${signed} · ${points.length} días`;
    dates.replaceChildren(...[first, last].map(point => {
      const span = document.createElement('span'); span.textContent = formatDate(point.date); return span;
    }));
    const [min, max] = points.reduce(([lo, hi], point) => [Math.min(lo, point.e1rm), Math.max(hi, point.e1rm)], [Infinity, 0]);
    const lo = Math.max(0, Math.floor(min / 5) * 5 - 2.5), hi = Math.max(lo + 5, Math.ceil(max / 5) * 5 + 2.5);
    const xy = points.map(p => [45 + (p.date - first.date) / (last.date - first.date) * 303, 108 - (p.e1rm - lo) / (hi - lo) * 92]);
    chart.innerHTML = [hi, (hi + lo) / 2, lo].map((v, i) =>
      `<line class="trend-grid" x1="45" x2="348" y1="${16 + i * 46}" y2="${16 + i * 46}"></line><text x="4" y="${20 + i * 46}">${Math.round(v)} kg</text>`).join('') +
      `<polyline points="${xy.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}"></polyline>` +
      [xy[0], xy.at(-1)].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5"></circle>`).join('');
  }

  /* ---------- Correcciones locales de clasificación ---------- */
  const labels = { standard: 'Referencia de peso libre o corporal', equipment: 'Equipo conocido · estimación', manual: 'Referencia elegida · estimación', guessed: 'Clasificación automática · estimación', unrated: 'Clasificado · no puntúa' };
  function renderReferences(selected = '') {
    const select = $('#classReference'), muscle = $('#classMuscle').value;
    select.replaceChildren(new Option('Sin referencia: no puntúa', ''), ...Object.entries(EX)
      .filter(([, value]) => value[0] === muscle)
      .map(([name]) => new Option(name, name)));
    select.value = Array.from(select.options).some(o => o.value === selected) ? selected : '';
  }
  function showMapping(name) {
    const info = lookup(name, overrides()), rule = Object.hasOwn(overrides(), name) ? overrides()[name] : null;
    $('#classMuscle').value = info?.muscle || '';
    renderReferences(rule?.reference || '');
    $('#classReset').hidden = !rule;
    $('#classFeedback').textContent = info ? labels[info.kind] : 'Hevy lo exportó, pero todavía no tiene un grupo asignado.';
  }
  function renderClassifier(preferred = '') {
    const names = state.rows ? [...new Set(state.rows.map(r => (r.exercise_title || '').trim()).filter(Boolean))] : [];
    $('#classifier').hidden = !names.length;
    if (!names.length) return;
    const missing = names.filter(name => !lookup(name, overrides())).length;
    const needsReview = name => { const kind = lookup(name, overrides())?.kind; return !kind ? 0 : kind === 'guessed' ? 1 : 2; };
    names.sort((a, b) => needsReview(a) - needsReview(b) || a.localeCompare(b));
    $('#classCount').textContent = missing ? `${missing} por clasificar` : '';
    $('#classExercise').replaceChildren(...names.map(name => new Option(name, name)));
    $('#classExercise').value = names.includes(preferred) ? preferred : names[0];
    showMapping($('#classExercise').value);
  }
  function saveMapping(reset = false) {
    const name = $('#classExercise').value, muscle = $('#classMuscle').value;
    if (!name || (!reset && !Object.hasOwn(MUSCLES, muscle))) {
      $('#classFeedback').textContent = 'Elige un grupo muscular antes de guardar.';
      return;
    }
    if (reset) delete overrides()[name];
    else overrides()[name] = { muscle, reference: $('#classReference').value };
    let saved = true;
    if (!state.demo) {
      try { localStorage.setItem(OVERRIDE_KEY, JSON.stringify(userOverrides)); } catch (_) { saved = false; }
    }
    recompute();
    renderClassifier(name);
    $('#classFeedback').textContent = reset ? 'Clasificación automática restaurada.' :
      state.demo ? 'Cambio aplicado solo a la demo.' :
      saved ? 'Clasificación guardada en este navegador.' : 'Cambio aplicado para esta sesión; no se pudo guardar en el navegador.';
  }

  /* ---------- Medallas ---------- */
  const SHAPES = {
    bronce: 'M12 2 20.5 5v7.2c0 4.6-3.6 7.8-8.5 9.8-4.9-2-8.5-5.2-8.5-9.8V5Z',
    plata: 'M12 1.5 22.5 12 12 22.5 1.5 12Z',
    oro: 'M12 2 22 9.4 18.2 21H5.8L2 9.4Z',
    rubi: 'M8 2h8l6 6v8l-6 6H8l-6-6V8Z',
    esmeralda: 'M12 1.8 21.2 7v10L12 22.2 2.8 17V7Z',
    diamante: 'M6.8 3h10.4L22 9.2 12 21.5 2 9.2Z',
    maestro: 'M2.5 19 1.8 7.5 7 11.5 12 3.5l5 8 5.2-4-.7 11.5Z',
    top1: 'M12 1.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4Z',
  };
  const STAR = 'M12 6.6l1.6 3.8 3.8 1.6-3.8 1.6L12 17.4l-1.6-3.8L6.6 12l3.8-1.6Z';
  let gemSerial = 0;
  const gem = (tierId, size = 28, shineKey = '') => {
    const t = TIERS.find(x => x.id === tierId) || TIERS[0];
    const shape = SHAPES[t.id];
    const id = shineKey ? 'rank-gem-' + ++gemSerial : '';
    return `<svg class="gem${shineKey ? ' rank-polished' : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"${shineKey ? ` data-rank-shine="${shineKey}:${tierId}" style="--shine:${t.color}"` : ''}>
      ${shineKey ? `<defs>
        <clipPath id="${id}-shape"><path d="${shape}"/></clipPath>
        <linearGradient id="${id}-light" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0" stop-color="#fff" stop-opacity="0"/>
          <stop offset=".42" stop-color="#fff" stop-opacity=".22"/>
          <stop offset=".56" stop-color="#fff" stop-opacity=".88"/>
          <stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
      </defs><path class="rank-halo" d="${shape}"/>` : ''}
      <path d="${shape}" fill="${t.color}" stroke="rgba(255,255,255,.6)" stroke-width="1" stroke-linejoin="round"/>
      <path d="${shape}" fill="#000" opacity=".16" transform="translate(0 7) scale(1 .42) translate(0 -2)" style="clip-path:inset(0)"/>
      ${t.id === 'maestro' ? '' : `<path d="${STAR}" fill="#fff" opacity=".92"/>`}
      ${shineKey ? `<g clip-path="url(#${id}-shape)"><rect class="rank-reflection" x="0" y="0" width="12" height="24" fill="url(#${id}-light)"/></g>` : ''}</svg>`;
  };
  const tierLabel = i => TIERS[i].name.toUpperCase();

  /* ---------- Mapa anatómico vectorial ---------- */
  // Silueta continua y placas anatómicas independientes; las placas siguen siendo los objetivos táctiles.
  const SILHOUETTE = 'M120 45 C126 44 131 44 132 48 L134 60 C139 65 150 66 161 71 C174 74 185 85 187 101 C188 114 185 122 190 135 C194 147 191 157 194 166 C200 177 202 192 203 206 L204 217 C209 221 213 226 212 235 C211 242 207 245 202 243 L194 240 C190 237 188 230 189 225 C185 219 184 207 181 195 C179 183 175 175 174 163 C171 154 168 144 168 133 L163 118 C160 132 155 150 154 163 C153 177 156 185 159 197 C163 210 169 228 170 245 C172 265 165 287 161 302 C158 315 156 324 158 333 C164 347 168 361 166 375 C164 393 155 411 152 429 L152 445 C156 449 167 454 167 461 C165 469 150 470 134 468 C131 467 131 464 132 457 C133 446 133 438 131 428 C129 415 131 402 131 389 C130 372 128 360 132 344 C134 334 132 322 130 310 C127 293 124 279 123 263 C122 246 123 229 120 217 Z';
  const HEAD = 'M120 8 C131 8 139 16 139 27 L138 37 C136 47 128 54 120 54 C112 54 104 47 102 37 L101 27 C101 16 109 8 120 8 Z';
  const ARM = {
    h: 'M157 72 C170 72 182 83 185 96 C187 108 182 118 174 124 C167 120 166 111 164 102 C161 92 157 83 153 79 Z',
    f: 'M178 165 C182 168 188 167 191 166 C197 176 199 191 201 212 L193 216 C189 207 187 197 184 187 C181 178 179 172 178 165 Z',
  };
  const FRONT = [
    ['espalda', 'M121 54 C127 58 133 62 146 66 L153 71 C146 72 140 70 134 68 L121 63 Z'],
    ['pecho', 'M122 73 C131 70 147 72 154 78 C159 83 163 94 163 101 C160 113 143 119 123 115 C122 106 122 87 122 73 Z'],
    ['abdomen', 'M122 119 C128 118 135 118 141 120 L140 137 C135 139 127 138 122 136 Z'],
    ['abdomen', 'M122 140 C128 140 135 142 140 139 L138 155 C133 157 127 157 122 155 Z'],
    ['abdomen', 'M122 159 C127 160 133 160 138 158 L136 173 C132 176 127 178 122 177 Z'],
    ['abdomen', 'M122 181 C128 180 132 179 135 177 C133 190 129 199 122 206 Z'],
    ['abdomen', 'M144 121 C151 118 157 114 162 108 C159 128 155 146 152 161 C150 173 151 182 154 193 C145 191 139 185 138 178 C141 159 144 139 144 121 Z'],
    ['hombros', ARM.h],
    ['biceps', 'M172 124 C175 126 181 122 184 117 C184 127 189 136 190 145 C191 154 186 161 181 163 C177 160 174 153 173 144 C172 136 170 129 172 124 Z'],
    ['antebrazo', ARM.f],
    ['aductores', 'M124 215 C131 214 136 221 139 233 C143 249 140 273 132 295 C127 282 125 270 125 254 C125 240 126 228 124 215 Z'],
    ['cuadriceps', 'M139 211 C145 207 153 208 159 215 C165 229 168 241 167 254 C166 271 159 289 156 306 L151 322 C148 311 148 292 147 274 C146 252 144 229 139 211 Z'],
    ['cuadriceps', 'M144 265 C146 278 146 297 148 314 C148 319 145 325 141 323 C137 317 135 307 134 298 C138 287 142 274 144 265 Z'],
    ['gemelos', 'M151 334 C159 339 164 354 164 369 C164 385 157 399 153 411 L148 429 C144 428 144 415 145 401 C147 382 147 361 151 334 Z'],
    ['gemelos', 'M138 344 C143 343 146 350 145 361 C144 380 141 399 139 413 C135 407 134 399 133 386 C131 370 132 355 138 344 Z'],
  ];
  const BACK = [
    ['espalda', 'M122 54 C128 59 140 64 153 70 C149 77 144 83 142 91 C133 88 126 82 122 74 Z'],
    ['espalda', 'M122 79 C128 85 135 89 141 94 C137 110 130 123 122 130 Z'],
    ['espalda', 'M154 81 C159 91 164 104 164 118 C161 135 155 150 153 162 C145 165 133 169 122 172 L122 133 C134 128 142 113 145 98 C148 91 150 85 154 81 Z'],
    ['hombros', ARM.h],
    ['triceps', 'M171 122 C176 126 181 119 184 115 C183 127 190 136 190 146 C191 154 188 162 181 164 C177 162 175 153 174 143 C172 134 169 127 171 122 Z'],
    ['antebrazo', ARM.f],
    ['gluteos', 'M122 176 C132 169 143 168 152 166 C152 180 157 188 158 199 C158 208 153 217 145 219 C137 223 128 219 122 214 Z'],
    ['isquios', 'M145 221 C153 220 157 215 160 216 C165 227 169 243 167 256 C166 272 160 292 156 306 L150 323 C145 318 146 304 147 291 C149 270 147 242 145 221 Z'],
    ['isquios', 'M124 218 C130 221 137 223 142 222 C146 244 146 266 145 280 C143 299 140 315 136 323 C131 314 130 303 129 291 C127 274 124 260 125 247 C126 237 125 226 124 218 Z'],
    ['gemelos', 'M149 331 C158 336 164 350 164 365 C164 384 156 401 147 414 C146 399 148 388 147 374 C147 359 147 344 149 331 Z'],
    ['gemelos', 'M143 336 C147 343 146 358 145 372 C144 387 141 402 137 411 C134 403 132 391 132 376 C130 359 132 346 143 336 Z'],
  ];
  const FRONT_LINES = [
    'M128 81 C138 79 150 83 155 90', 'M139 126 C144 126 147 123 151 120',
    'M125 126 L136 127 M125 147 L135 147 M125 167 L133 167',
    'M177 131 C182 138 184 145 183 153', 'M185 174 C191 184 194 196 196 205',
    'M152 221 C158 244 158 264 151 287', 'M157 349 C159 364 156 379 152 389',
  ];
  const BACK_LINES = [
    'M127 65 C134 69 141 71 147 73', 'M154 96 C158 119 147 139 134 147',
    'M130 182 C138 178 145 179 150 184', 'M152 232 C157 249 158 269 153 284',
    'M156 346 C159 366 155 385 151 396', 'M178 130 C183 137 185 145 183 153',
  ];
  const JOINTS = [
    'M195 221 C199 218 203 219 206 222 M196 231 Q199 237 204 237',
    'M136 329 Q145 325 153 329 M138 335 Q144 339 150 336',
    'M142 417 C140 430 140 441 140 452 M141 458 Q152 458 159 461',
  ];

  // Custom geometry in the same 240 × 480 viewBox. Every plate keeps its muscle ID.
  const FEMALE_FIGURE = {
    shell: 'M120 45 C125 45 129 47 130 52 L131 60 C137 65 147 66 157 71 C167 74 176 82 177 94 C178 105 175 114 179 126 C184 141 183 153 186 165 C192 177 194 192 196 208 L197 217 C202 221 205 228 204 235 C203 241 199 244 195 241 L188 238 C185 235 183 229 184 224 C180 218 179 206 176 195 C172 182 170 176 169 166 C166 155 164 145 163 134 L157 113 C154 126 148 140 147 153 C146 167 151 177 157 187 C166 203 174 224 174 242 C175 262 169 278 164 295 C160 307 157 319 159 330 C164 345 167 357 165 371 C163 389 154 410 151 428 L150 443 C154 449 166 455 166 461 C165 469 150 469 136 468 C131 467 131 463 133 456 C135 446 135 438 133 428 C131 415 132 401 132 388 C131 371 130 359 134 345 C138 332 135 321 132 307 C129 292 126 280 124 264 C123 247 123 231 120 218 Z',
    head: 'M120 10 C131 10 137 18 137 29 L135 39 C132 48 126 53 120 54 C114 53 108 48 105 39 L103 29 C103 18 109 10 120 10 Z',
    mid: 'M117 47H123L124 208 120 219 116 208Z',
    hair: {
      bun: 'M113 12 C109 6 113 2 120 2 C127 2 131 6 127 12 Z',
      front: 'M103 32 C98 24 102 13 109 10 C118 5 129 8 135 15 C139 20 139 28 136 33 C134 26 132 21 128 18 C121 24 113 28 106 28 L105 34 Z',
      back: 'M104 17 C109 8 125 6 133 13 C140 19 139 31 135 40 C131 48 126 51 120 51 C114 51 108 48 105 40 C102 34 100 24 104 17 Z',
    },
    front: [
      ['espalda', 'M121 55 C128 60 136 64 148 68 L151 72 C143 73 135 69 121 65 Z'],
      ['pecho', 'M122 73 C130 71 143 73 150 78 C156 83 158 93 155 101 C151 111 137 117 123 113 C122 103 122 86 122 73 Z'],
      ['abdomen', 'M122 118 C128 117 134 116 139 118 L138 133 C133 136 128 136 122 135 Z'],
      ['abdomen', 'M122 139 C128 140 133 139 138 137 L136 152 C132 154 127 154 122 153 Z'],
      ['abdomen', 'M122 157 C127 158 132 158 136 156 L136 171 C131 176 127 177 122 176 Z'],
      ['abdomen', 'M122 180 C128 180 133 178 136 176 C134 188 130 198 122 205 Z'],
      ['abdomen', 'M142 117 C147 115 152 112 155 108 C153 125 147 139 145 152 C143 166 146 179 151 188 C144 187 140 181 139 173 C139 150 143 131 142 117 Z'],
      ['hombros', 'M154 74 C163 75 172 82 174 93 C177 105 173 115 168 120 C163 116 162 106 160 99 C158 88 154 82 151 78 Z'],
      ['biceps', 'M165 121 C169 125 173 119 175 115 C176 128 181 140 181 149 C182 155 178 161 173 164 C169 159 167 147 166 139 C164 131 162 125 165 121 Z'],
      ['antebrazo', 'M172 167 C176 170 182 168 184 165 C190 178 192 195 194 212 L187 216 C183 204 181 193 177 185 C175 178 173 172 172 167 Z'],
      ['aductores', 'M124 216 C132 216 138 223 142 233 C146 252 144 274 134 296 C128 283 126 268 126 253 C126 240 126 228 124 216 Z'],
      ['cuadriceps', 'M141 212 C147 207 157 207 162 215 C168 225 172 239 171 251 C169 270 162 291 157 309 L152 323 C148 309 150 293 149 274 C148 251 147 229 141 212 Z'],
      ['cuadriceps', 'M147 266 C148 282 148 300 150 314 C149 321 146 326 142 323 C139 317 136 307 135 300 C140 288 144 276 147 266 Z'],
      ['gemelos', 'M152 334 C159 339 163 354 162 369 C162 386 155 403 150 416 L148 428 C143 427 144 414 145 402 C147 381 147 359 152 334 Z'],
      ['gemelos', 'M140 345 C144 343 147 350 145 363 C145 382 141 402 138 413 C135 406 134 396 134 385 C132 370 135 353 140 345 Z'],
    ],
    back: [
      ['espalda', 'M122 55 C128 59 139 64 150 69 C146 74 143 81 140 89 C132 85 126 80 122 73 Z'],
      ['espalda', 'M122 78 C127 84 134 88 139 92 C136 107 130 119 122 127 Z'],
      ['espalda', 'M151 80 C155 90 159 103 158 117 C156 132 149 145 145 157 C140 162 130 166 122 168 L122 131 C134 126 140 110 142 97 C144 89 148 84 151 80 Z'],
      ['hombros', 'M154 74 C163 75 172 82 174 93 C177 105 173 115 168 120 C163 116 162 106 160 99 C158 88 154 82 151 78 Z'],
      ['triceps', 'M165 121 C169 125 173 119 175 114 C175 126 181 139 181 148 C182 157 178 162 173 165 C169 160 167 150 166 140 C165 132 162 126 165 121 Z'],
      ['antebrazo', 'M172 167 C176 170 182 168 184 165 C190 178 192 195 194 212 L187 216 C183 204 181 193 177 185 C175 178 173 172 172 167 Z'],
      ['gluteos', 'M122 173 C130 168 140 166 146 165 C149 177 157 185 161 198 C165 209 158 217 148 220 C138 223 129 219 122 213 Z'],
      ['isquios', 'M147 224 C154 223 160 218 164 216 C169 227 172 242 171 254 C169 272 162 289 158 306 L151 323 C148 315 148 302 149 289 C151 269 149 242 147 224 Z'],
      ['isquios', 'M124 218 C130 221 138 224 144 224 C147 245 148 264 146 282 C144 301 141 316 136 323 C132 316 131 304 129 291 C127 274 124 259 125 247 C126 235 125 224 124 218 Z'],
      ['gemelos', 'M151 332 C159 337 163 351 162 366 C162 384 155 401 148 414 C146 402 149 389 148 376 C147 358 148 342 151 332 Z'],
      ['gemelos', 'M144 338 C147 345 146 359 145 373 C144 387 141 401 138 412 C135 403 133 392 133 378 C132 360 134 346 144 338 Z'],
    ],
    frontLines: ['M129 81 C137 79 149 84 152 91', 'M126 124 L136 124 M126 145 L134 145 M126 165 L133 165',
      'M170 130 C174 137 176 144 176 152', 'M179 175 C184 186 188 195 189 205', 'M156 221 C163 243 161 263 155 285', 'M156 348 C158 364 155 379 151 390'],
    backLines: ['M126 65 C133 69 139 71 145 72', 'M150 97 C153 115 145 135 133 145',
      'M129 183 C137 178 146 179 152 185', 'M155 232 C161 248 160 267 154 284', 'M156 347 C159 366 154 384 150 397', 'M170 128 C175 136 176 145 176 154'],
    joints: ['M189 222 C193 218 197 221 200 225 M189 231 Q193 237 198 237',
      'M138 329 Q146 325 154 329 M139 335 Q146 340 151 336',
      'M143 417 C141 429 141 441 141 452 M141 458 Q152 458 159 461'],
  };

  function bodySVG(view, sex) {
    const back = view === 'back';
    const female = sex === 'f';
    const figure = female ? FEMALE_FIGURE : {
      shell: SILHOUETTE, head: HEAD, mid: 'M117 47H123L124 208 120 218 116 208Z',
      front: FRONT, back: BACK, joints: JOINTS, frontLines: FRONT_LINES, backLines: BACK_LINES,
    };
    const zones = back ? figure.back : figure.front;
    const half = `<path class="figure-shell" d="${figure.shell}"/>` +
      zones.map(([id, d]) => `<path class="m" data-m="${id}" d="${d}"/>`).join('') +
      `<g class="figure-etch" aria-hidden="true">${[...figure.joints, ...(back ? figure.backLines : figure.frontLines)].map(d => `<path d="${d}"/>`).join('')}</g>`;
    const plates = zones.map(([,d]) => `<path d="${d}"/>`).join('');
    return `
      <defs>
        <linearGradient id="shellTint" x2="0.35" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#394967"/><stop offset=".46" stop-color="#26334b"/><stop offset="1" stop-color="#1b253a"/></linearGradient>
        <linearGradient id="headTint" x2=".8" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#667d9f"/><stop offset=".5" stop-color="#3b4e6d"/><stop offset="1" stop-color="#222d45"/></linearGradient>
        <clipPath id="scanRemaining" clipPathUnits="userSpaceOnUse"><rect class="scan-mask" x="0" y="0" width="240" height="480"/></clipPath>
        <linearGradient id="scanLight">
          <stop offset="0" stop-color="#6ce8ff" stop-opacity="0"/>
          <stop offset=".18" stop-color="#63d9ff" stop-opacity=".65"/>
          <stop offset=".5" stop-color="#ebfcff"/>
          <stop offset=".82" stop-color="#63d9ff" stop-opacity=".65"/>
          <stop offset="1" stop-color="#6ce8ff" stop-opacity="0"/>
        </linearGradient>
        <pattern id="plateGrain" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4 4 0" stroke="#f1f7ff" stroke-opacity=".13" stroke-width=".6"/></pattern>
      </defs>
      <g class="body-radar" aria-hidden="true">
        <path d="M120 62V448 M41 134H199 M42 242H198 M54 342H186" />
        <path d="M53 63H37V79 M187 63H203V79 M37 409V425H53 M203 409V425H187" />
        <ellipse cx="120" cy="468" rx="76" ry="8"/><ellipse cx="120" cy="468" rx="53" ry="4"/>
      </g>
      <path class="figure-mid" d="${figure.mid}"/>
      <g>${half}</g><g transform="translate(240 0) scale(-1 1)">${half}</g>
      ${female ? `<path class="figure-hair" aria-hidden="true" d="${figure.hair.bun}"/>` : ''}
      <path class="figure-head" d="${figure.head}"/>
      ${female ? `<path class="figure-hair" aria-hidden="true" d="${back ? figure.hair.back : figure.hair.front}"/>` : ''}
      <path class="figure-etch figure-face" d="${female ? (back ? 'M108 24 Q109 16 117 14 M131 19 Q134 28 130 38' : 'M108 25 Q116 23 125 17 M112 38 Q115 42 117 43 M123 43 Q127 41 129 37') : back ? 'M108 27 Q120 36 132 27 M113 46 Q120 50 127 46' : 'M106 24 Q120 16 134 24 M107 35 Q110 43 116 46 M124 46 Q130 43 133 35'}"/>
      <g class="figure-grain" pointer-events="none" aria-hidden="true">${plates}</g>
      <g class="figure-grain" transform="translate(240 0) scale(-1 1)" pointer-events="none" aria-hidden="true">${plates}</g>
      <g class="scan-effects" aria-hidden="true" pointer-events="none">
        <g class="scan-neutral" clip-path="url(#scanRemaining)">
          <g>${plates}</g><g transform="translate(240 0) scale(-1 1)">${plates}</g>
        </g>
        <g class="scan-sweep">
          <rect class="scan-halo" x="9" y="-10" width="222" height="20" rx="5"/>
          <rect class="scan-beam" x="7" y="-1" width="226" height="2" rx="1"/>
        </g>
      </g>`;
  }

  /* ---------- Vistas derivadas (ejercicio guía + simulación) ---------- */
  const bodyweight = () => parseFloat($('#bw').value);

  function muscleView(id) {
    const m = state.result.muscles[id]; if (!m) return null;
    const ex = m.topExercises.find(e => e.name === state.guide[id]) || m.top;
    const sim = state.sim[id];
    const w = sim ? sim.w : ex.best.w, reps = sim ? sim.reps : ex.best.reps;
    const e1 = sim ? e1rm(ex.bw ? bodyweight() + w : w, reps) : ex.best.e1rm;
    const score = sim ? simulateMuscle(m, ex, e1, reps) : m.score, tier = tierIndex(score);
    let next = null, frac = 1;
    if (tier < TIERS.length - 1) {
      next = { tier: tier + 1, delta: Math.max(0, TIERS[tier + 1].min - score) };
      frac = (score - TIERS[tier].min) / (TIERS[tier + 1].min - TIERS[tier].min);
    }
    return { id, m, ex, w, reps, e1, ratio: e1 / bodyweight(), score, tier, next, frac: Math.min(1, Math.max(0, frac)), simulated: !!sim };
  }
  function computeViews() {
    state.v = {};
    for (const id of Object.keys(MUSCLES)) state.v[id] = state.result ? muscleView(id) : null;
    const items = Object.values(state.v).filter(Boolean).map(v => ({ id: v.id, score: v.score }));
    state.sum = summary(items);
  }

  /* ---------- Render ---------- */
  function renderGems() {
    const cur = state.result ? state.sum.overall.tier : -1;
    $('#gems').innerHTML = TIERS.map((t, i) =>
      `<li class="${i === cur ? 'cur' : ''}" style="--c:${t.color}">${gem(t.id, 28, i === cur ? 'ladder' : '')}<span>${t.name}</span></li>`).join('');
  }

  /* A medal shines once when it comes into view, not on every keystroke. */
  const rankMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rankSeen = new Set();
  let rankReady = false, rankFrame = 0;
  const rankObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.intersectionRatio < .6 || !rankReady || rankMotion.matches || !entry.target.isConnected) continue;
      const el = entry.target;
      rankObserver.unobserve(el);
      if (!rankSeen.has(el.dataset.rankShine)) {
        rankSeen.add(el.dataset.rankShine);
        el.classList.add('rank-spark');
      }
    }
  }, { threshold: .6, rootMargin: '-58px 0px 0px 0px' }) : null;

  function watchRankMedals() {
    rankObserver?.disconnect();
    cancelAnimationFrame(rankFrame);
    if (!rankReady || !state.result || rankMotion.matches) return;
    rankFrame = requestAnimationFrame(() => {
      document.querySelectorAll('[data-rank-shine]').forEach(el => {
        if (rankSeen.has(el.dataset.rankShine)) return;
        if (rankObserver) rankObserver.observe(el);
        else { rankSeen.add(el.dataset.rankShine); el.classList.add('rank-spark'); }
      });
    });
  }

  rankMotion.addEventListener('change', () => {
    if (rankMotion.matches) watchRankMedals();
    else if (!$('#body').classList.contains('scanning')) { enableRankShine(); watchRankMedals(); }
  });

  const mapGlowObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
    entry.target.classList.toggle('rank-glow-paused', !entry.isIntersecting || entry.intersectionRatio < .08);
  }, { threshold: .08 }) : null;

  function enableRankShine(pulseMap = true) {
    if (!state.result || rankMotion.matches || rankReady) return;
    rankReady = true;
    const ladder = $('#gems'), current = ladder.querySelector('.cur');
    if (current && ladder.scrollWidth > ladder.clientWidth) {
      ladder.scrollLeft += current.getBoundingClientRect().left - ladder.getBoundingClientRect().left - (ladder.clientWidth - current.offsetWidth) / 2;
    }
    if (pulseMap) shineMuscleMap();
    watchRankMedals();
  }

  function shineMuscleMap() {
    if (!state.result || rankMotion.matches) return;
    const map = $('#body'), svg = 'http://www.w3.org/2000/svg';
    if (map.classList.contains('scanning')) return;
    const zones = [...map.querySelectorAll('.m.rated')];
    if (!zones.length) return;
    map.querySelector('.rank-map-effect')?.remove();

    const shape = zone => {
      const d = zone.getAttribute('d');
      const transform = [zone.parentElement.getAttribute('transform'), zone.getAttribute('transform')]
        .filter(Boolean).join(' ');
      return `d="${d}"${transform ? ` transform="${transform}"` : ''}`;
    };
    const effect = document.createElementNS(svg, 'g');
    effect.classList.add('rank-map-effect');
    effect.setAttribute('aria-hidden', 'true');
    effect.innerHTML = `
      <defs>
        <clipPath id="rank-muscle-clip" clipPathUnits="userSpaceOnUse">
          ${zones.map(zone => `<path ${shape(zone)}/>`).join('')}
        </clipPath>
        <linearGradient id="rank-muscle-light" x1="0%" y1="0%" x2="100%" y2="10%">
          <stop offset="0" stop-color="#fff" stop-opacity="0"/>
          <stop offset=".31" stop-color="#fff" stop-opacity=".14"/>
          <stop offset=".53" stop-color="#fff" stop-opacity=".82"/>
          <stop offset=".71" stop-color="#fff" stop-opacity=".24"/>
          <stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <g class="rank-map-glow">
        ${zones.map(zone => `<path ${shape(zone)} stroke="${TIERS[state.v[zone.dataset.m].tier].color}" fill="${TIERS[state.v[zone.dataset.m].tier].color}"/>`).join('')}
      </g>
      <g clip-path="url(#rank-muscle-clip)">
        <rect class="rank-map-reflection" x="-112" y="0" width="92" height="480" fill="url(#rank-muscle-light)"/>
      </g>`;
    map.append(effect);
    mapGlowObserver?.observe(map);
  }

  let scanFrame = 0;

  function endScan(pulseMap = false) {
    cancelAnimationFrame(scanFrame);
    scanFrame = 0;
    const map = $('#body');
    const wasScanning = map.classList.contains('scanning');
    map.classList.remove('scanning');
    if (wasScanning) enableRankShine(pulseMap);
  }

  function placeScanInView(map) {
    const bounds = map.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = Math.max(viewport?.offsetTop || 0, $('.bar').getBoundingClientRect().bottom) + 8;
    const bottom = (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight) - 8;
    if (bounds.top >= top && bounds.bottom <= bottom) return;
    const target = top + Math.max(0, (bottom - top - bounds.height) / 2);
    window.scrollBy({ top: bounds.top - target, behavior: 'instant' });
  }

  function scanMuscleMap() {
    if (!state.result || rankMotion.matches) return;
    const map = $('#body');
    const beam = map.querySelector('.scan-sweep');
    const mask = map.querySelector('.scan-mask');
    if (!beam || !mask) return enableRankShine();

    // Keep the map neutral until the first visible frame, then move both SVG parts
    // using the same viewBox coordinate. CSS transforms inside clipPath can drift.
    map.classList.add('scanning');
    const height = map.viewBox.baseVal.height;
    let previous = null;
    let elapsed = 0;
    let positioned = false;
    function frame(now) {
      if (rankMotion.matches || !map.classList.contains('scanning')) return endScan();
      if (document.visibilityState !== 'visible') {
        previous = null;
        positioned = false;
      } else if (!positioned) {
        placeScanInView(map);
        positioned = true;
        previous = now;
      } else {
        elapsed += Math.min(42, now - (previous ?? now));
        previous = now;
        const progress = Math.max(0, Math.min(1, (elapsed - 130) / 1700));
        const y = Math.round(progress * height * 10) / 10;
        mask.setAttribute('y', y);
        mask.setAttribute('height', height - y);
        beam.setAttribute('transform', `translate(0 ${y})`);
        if (progress === 1) return endScan(true);
      }
      scanFrame = requestAnimationFrame(frame);
    }
    scanFrame = requestAnimationFrame(frame);
  }

  function renderBody() {
    endScan();
    const svg = $('#body');
    const sex = $('#sex').value;
    svg.dataset.profile = sex;
    svg.setAttribute('aria-label', `Figura ${sex === 'f' ? 'femenina' : 'masculina'} con cada músculo coloreado según su rango`);
    svg.innerHTML = bodySVG(state.view, sex);
    const keyboardTargets = new Set();
    const grain = svg.querySelectorAll('.figure-grain > path');
    const neutral = svg.querySelectorAll('.scan-neutral path');
    svg.querySelectorAll('.m').forEach((el, index) => {
      const id = el.dataset.m, v = state.v[id];
      if (v) {
        el.classList.add('rated');
        el.style.setProperty('--muscle', TIERS[v.tier].color);
        // Only the muscle plate grows, not the silhouette. Use each plate's own center.
        const { x, y, width, height } = el.getBBox();
        const cx = x + width / 2, cy = y + height / 2;
        const scale = (0.84 + 0.23 * v.tier / (TIERS.length - 1)).toFixed(3);
        const size = `translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`;
        for (const layer of [el, grain[index], neutral[index]]) layer.setAttribute('transform', size);
      }
      if (id === state.selected) el.classList.add('sel');
      if (state.result && !keyboardTargets.has(id)) {
        keyboardTargets.add(id);
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.setAttribute('aria-label', v ? `${MUSCLES[id]}, ${TIERS[v.tier].name}` : `${MUSCLES[id]}, sin datos`);
      } else el.setAttribute('aria-hidden', 'true');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      t.textContent = v ? `${MUSCLES[id]}: ${TIERS[v.tier].name}` : `${MUSCLES[id]}: sin datos`;
      el.appendChild(t);
    });
    if (rankReady) shineMuscleMap();
  }

  function callout(el, title, tierIdx, sub, cap) {
    const t = TIERS[tierIdx];
    el.style.setProperty('--c', t.color);
    el.innerHTML = `<b>${title}</b><div class="row">${gem(t.id, 34, `callout:${el.id}`)}<i></i></div><span>${esc(sub)}</span><em>${cap}</em>`;
  }

  function renderCallouts() {
    const items = Object.values(state.v).filter(Boolean);
    const s = state.sum;
    if (items.length < 2) { ['TL', 'TR', 'BL', 'BR'].forEach(k => { $('#co' + k).innerHTML = ''; }); return; }
    const sym = s.symmetry;
    if (items.length < 6) $('#coTL').innerHTML = '';
    else if (sym >= 85) callout($('#coTL'), 'SIMÉTRICO', 7, `Simetría ${sym}/100`, 'Físico equilibrado');
    else if (sym >= 70) callout($('#coTL'), 'EQUILIBRADO', 4, `Simetría ${sym}/100`, 'Algún músculo rezagado');
    else callout($('#coTL'), 'ASIMÉTRICO', 2, `Simetría ${sym}/100`, 'Grandes diferencias');
    const strong = state.v[s.strongest.id], weak = state.v[s.weakest.id];
    callout($('#coTR'), TIERS[strong.tier].name.toUpperCase(), strong.tier, MUSCLES[strong.id], 'Más fuerte');
    callout($('#coBL'), TIERS[weak.tier].name.toUpperCase(), weak.tier, MUSCLES[weak.id], 'Punto débil');
    const close = items.filter(v => v.next && v.id !== weak.id).sort((a, b) => a.next.delta - b.next.delta)[0] || items[0];
    callout($('#coBR'), TIERS[close.tier].name.toUpperCase(), close.tier, MUSCLES[close.id], 'Cerca de subir');
  }

  function renderBadges() {
    const vs = Object.values(state.v).filter(Boolean), out = [];
    if (state.sum.overall.count >= 6 && state.sum.symmetry >= 85) out.push('<span class="badge blue">Simétrico</span>');
    const up = vs.filter(v => !LOWER.has(v.id)), lo = vs.filter(v => LOWER.has(v.id));
    if (up.length && lo.length) {
      const d = up.reduce((a, v) => a + v.score, 0) / up.length - lo.reduce((a, v) => a + v.score, 0) / lo.length;
      if (d >= 5) out.push('<span class="badge gold">Torso &gt; Pierna</span>');
      else if (d <= -5) out.push('<span class="badge gold">Pierna &gt; Torso</span>');
    }
    const tops = vs.filter(v => v.tier === 7).length;
    if (tops) out.push(`<span class="badge purple">Élite${tops > 1 ? ' ×' + tops : ''}</span>`);
    $('#badges').innerHTML = out.join('');
  }

  function renderBreakdown() {
    $('#gridM').innerHTML = Object.keys(MUSCLES).map(id => {
      const v = state.v[id], c = v ? TIERS[v.tier].color : '';
      return `<button type="button" class="mbtn ${id === state.selected ? 'sel' : ''}" data-m="${id}" style="--c:${c}">
        ${v ? gem(TIERS[v.tier].id, 26, `breakdown:${id}`) : '<svg class="gem" width="26" height="26" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#2c3342"/></svg>'}
        <span><b>${MUSCLES[id]}</b><small>${v ? `${TIERS[v.tier].name} · ${points(v.score)} pts` : 'Sin datos'}</small></span></button>`;
    }).join('');
  }

  function renderDetail(fillInputs) {
    const id = state.selected, v = state.v[id];
    $('#dBody').hidden = !v; $('#dEmpty').hidden = !!v;
    if (!v) {
      $('#dEmpty').textContent = `${MUSCLES[id]}: no hay series válidas en el periodo elegido. Prueba con "Todo el historial" o entrena alguno de sus ejercicios.`;
      return;
    }
    const t = TIERS[v.tier], card = $('#detail');
    card.style.setProperty('--c', t.color);
    card.style.setProperty('--c2', v.next ? TIERS[v.next.tier].color : t.color);
    $('#dGem').innerHTML = gem(t.id, 52, `detail:${id}`);
    $('#dPill').textContent = tierLabel(v.tier);
    $('#dName').textContent = MUSCLES[id];
    $('#dE1').textContent = `${n1(v.e1)} kg`;
    $('#dRatio').textContent = `${v.ratio.toFixed(2)} × tu peso`;
    const quality = $('#machineNote'), ex = v.ex;
    quality.hidden = ex.kind === 'standard';
    quality.textContent = ex.kind === 'manual' ? 'Estimación con la referencia elegida: ' + ex.reference + '.' :
      ex.kind === 'guessed' ? 'Clasificación automática: revisa el ejercicio si el resultado no encaja.' :
      'Estimación orientativa: las cargas no son equivalentes entre máquinas.';
    $('#guideNote').textContent = labels[ex.kind];
    $('#dRankExercises').innerHTML = v.m.topExercises.map(e =>
      `<li><span>${esc(e.name)}</span><small>${e.sessions ? e.sessions + (e.sessions === 1 ? ' sesión' : ' sesiones') : 'Sin fecha'}</small><small>${v.simulated && e === ex ? points(scoreExercise(ex, v.e1, v.reps)) + ' pts (sim.)' : points(e.score) + ' pts'}</small></li>`).join('');
    $('#dTier').textContent = tierLabel(v.tier).replace(/^(\S+)/, s => s[0] + s.slice(1).toLowerCase());
    const gap = v.next && (v.next.delta < .1 ? 'menos de 0,1' : n1(v.next.delta));
    $('#dNext').textContent = v.next ? `Faltan ${gap} puntos para ${TIERS[v.next.tier].name}` : 'Rango máximo alcanzado';
    $('#dBar').style.width = `${Math.round(v.frac * 100)}%`;
    $('#lblW').textContent = v.ex.bw ? 'Lastre añadido (kg)' : 'Carga levantada (kg)';
    $('#dNote').textContent = `Mejor marca del CSV en este periodo: ${n1(ex.best.w)} kg × ${ex.best.reps}. Simula otra sin modificar el historial.`;
    $('#simReset').hidden = !v.simulated;

    if (fillInputs) {
      const sel = $('#dGuide');
      sel.innerHTML = v.m.topExercises.map(e => `<option value="${esc(e.name)}" ${e.name === v.ex.name ? 'selected' : ''}>${esc(e.name)}</option>`).join('');
      sel.disabled = v.m.topExercises.length < 2;
      $('#simW').value = v.w; $('#simR').value = v.reps;
      setSimError('');
      $('#simFeedback').textContent = '';
    }
  }

  function renderTable() {
    const r = state.result;
    $('#allEx').hidden = !r; if (!r) return;
    $('#exCount').textContent = r.exercises.length;
    $('#exTable tbody').innerHTML = r.exercises.map(e => {
      const t = TIERS[e.tier];
      return `<tr style="--c:${t.color}"><td>${esc(e.name)}</td><td>${MUSCLES[e.muscle]}</td>
        <td>${n1(e.best.w)} kg × ${e.best.reps}</td><td>${n1(e.best.e1rm)} kg</td><td><span class="dot"></span>${t.name}</td></tr>`;
    }).join('');
    const notes = [];
    if (r.unknown.length) notes.push(`${r.unknown.length} sin catalogar en este periodo. Puedes corregirlos en «Clasificar ejercicios».`);
    if (r.unrated.length) notes.push('Clasificados sin puntuación: ' + r.unrated.map(([name, id]) => name + ' (' + MUSCLES[id] + ')').join(', ') + '.');
    $('#unknown').textContent = notes.join(' ');
  }

  let oreRevealAnimation = null;
  const reduceOreMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function updateRankOre(tier = null) {
    const field = $('#rankOre');
    if ((field.dataset.rank || null) === (tier?.id || null)) return;
    oreRevealAnimation?.cancel();
    oreRevealAnimation = null;
    if (!tier) {
      delete field.dataset.rank;
      field.style.removeProperty('--rank-ore-color');
      return;
    }
    field.style.setProperty('--rank-ore-color', tier.color);
    field.dataset.rank = tier.id;
    if (!reduceOreMotion.matches) {
      // The separate inner layer keeps pulsing after this one-time reveal.
      oreRevealAnimation = $('#rankOreReveal').animate?.([
        { opacity: 0, offset: 0 },
        { opacity: 0, offset: .19 },
        { opacity: 1, offset: 1 },
      ], { duration: 1100, easing: 'cubic-bezier(.27, 0, .23, 1)' });
    }
  }
  reduceOreMotion.addEventListener?.('change', event => {
    if (event.matches) oreRevealAnimation?.cancel();
  });

  function renderAll(fillInputs = true) {
    const has = !!state.result;
    $('#app').classList.toggle('empty', !has);
    $('#phone').hidden = !has;
    // Leave the profile and filters available if a parsed CSV needs corrections.
    $('#results').hidden = !state.rows;
    $('#rangePanel').hidden = !state.rows;
    // Move the existing fields instead of copying their values or listeners.
    const fields = $('#bodyFields');
    const fieldsSlot = state.rows ? $('#profileFields') : $('#welcomeFields');
    if (fields.parentElement !== fieldsSlot) fieldsSlot.append(fields);
    $('#welcome').hidden = has; $('#detail').hidden = !has; $('#breakdown').hidden = !has;
    // Show an unreadable CSV next to the import button, and filter errors by the profile.
    const error = $('#error');
    const errorSlot = state.rows ? $('#rangeErrorSlot') : $('#welcomeErrorSlot');
    if (error.parentElement !== errorSlot) errorSlot.append(error);
    const bw = bodyweight();
    $('#demoTag').hidden = !has || !state.demo;
    $('#coverage').hidden = !has;
    $('#quality').hidden = true;
    $('#simulationTag').hidden = !has || !Object.keys(state.sim).length;
    $('#bwPill').textContent = `Peso: ${n1(isFinite(bw) ? bw : 0).replace('.', ',')} kg`;
    computeViews();
    renderGems();
    const pill = $('#globalPill');
    if (!has) {
      updateRankOre();
      pill.classList.remove('on', 'rank-spark'); delete pill.dataset.rankShine; pill.textContent = 'GLOBAL: –';
      watchRankMedals();
      $('#symVal').textContent = '–'; $('#badges').innerHTML = '';
      renderBody(); renderCallouts(); renderTable(); renderProgress();
      return;
    }
    const o = state.sum.overall;
    updateRankOre(TIERS[o.tier]);
    pill.classList.add('on'); pill.style.setProperty('--c', TIERS[o.tier].color);
    const coverage = $('#coverage');
    coverage.classList.toggle('low', o.count < 6);
    coverage.textContent = `${o.count} de ${o.total} grupos evaluados${o.count < 6 ? ' · Cobertura baja' : ''}`;
    const approx = Object.values(state.v).filter(v => v?.m.topExercises.some(e => e.kind !== 'standard')).length;
    if (approx) {
      $('#quality').hidden = false;
      $('#quality').textContent = approx === 1 ? '1 grupo incluye estimaciones de carga' : `${approx} grupos incluyen estimaciones de carga`;
    }
    const globalKey = 'global:' + TIERS[o.tier].id;
    if (pill.dataset.rankShine !== globalKey) {
      pill.classList.remove('rank-spark');
      pill.dataset.rankShine = globalKey;
    }
    pill.textContent = `GLOBAL: ${TIERS[o.tier].name}`;
    $('#symVal').textContent = state.sum.symmetry != null ? state.sum.symmetry + '%' : '–';
    renderBody(); renderCallouts(); renderBadges(); renderBreakdown(); renderDetail(fillInputs); renderTable();
    watchRankMedals();
  }

  /* ---------- Cálculo ---------- */
  function showError(msg) { const el = $('#error'); el.hidden = !msg; el.textContent = msg || ''; }

  function validateWeight(show = false) {
    const field = $('#bw');
    const alert = $('#weightError');
    const bw = bodyweight();
    const valid = bw >= 30 && bw <= 250;
    if (valid || show) {
      if (valid) field.removeAttribute('aria-invalid');
      else field.setAttribute('aria-invalid', 'true');
      alert.hidden = valid;
    }
    return valid;
  }

  function canStart() {
    if (validateWeight(true)) return true;
    $('#bw').focus();
    return false;
  }

  function recompute(reveal = true) {
    if (!state.rows) return;
    const bw = bodyweight();
    if (!validateWeight(true)) {
      state.result = null;
      showError('');
      renderAll();
      return;
    }
    showError('');
    const sex = $('#sex').value;
    state.result = analyse(state.rows, analysisOptions());
    state.sim = {};
    if (!state.result.exercises.length) {
      state.result = null; showError('No hay series puntuables (1–12 repeticiones) en este periodo. Revisa el filtro o «Clasificar ejercicios».');
      renderAll(); return;
    }
    for (const id of Object.keys(state.guide)) {
      const m = state.result.muscles[id];
      if (!m || !m.topExercises.some(e => e.name === state.guide[id])) delete state.guide[id];
    }
    if (!state.selected || !state.result.muscles[state.selected]) {
      state.selected = Object.keys(MUSCLES).find(id => state.result.muscles[id]) || 'pecho';
    }
    if (!state.demo) {
      try { localStorage.setItem('ranks-prefs', JSON.stringify({ bw, sex })); } catch (_) { /* sin almacenamiento */ }
    }
    renderAll();
    renderProgress();
    if (reveal) enableRankShine();
  }

  function useCSV(text, { demo = false } = {}) {
    updateRankOre();
    endScan();
    rankReady = false;
    rankSeen.clear();
    $('#globalPill').classList.remove('rank-spark');
    watchRankMedals();
    state.demo = demo;
    state.demoOverrides = Object.create(null);
    state.progressExercise = '';
    try { state.rows = loadHevy(text); } catch (e) { state.rows = null; state.result = null; renderAll(); showError(e.message); renderClassifier(); renderHistory(); return; }
    state.guide = {}; state.selected = null;
    resetPeriod();
    recompute(false);
    renderClassifier();
    renderHistory();
    scanMuscleMap();
    if (!demo && state.result) saveHistory(text).then(renderHistory).catch(() => {});
    showToast((demo ? 'Demo: ' : 'CSV importado: ') + (state.result ? state.result.exercises.length + ' ejercicios, ' + state.result.sets + ' series' : 'sin datos'), state.result ? 'success' : 'error');
  }

  /* ---------- Datos de ejemplo (distintos cada vez) ---------- */
  function demoCSV() {
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = (arr, n) => [...arr].sort(() => Math.random() - 0.5).slice(0, n);
    const lifts = [
      ['Bench Press (Barbell)', 82, 6], ['Squat (Barbell)', 110, 6], ['Lat Pulldown (Cable)', 75, 10], ['Shoulder Press (Dumbbell)', 26, 8],
      ['Bicep Curl (Barbell)', 35, 10], ['Triceps Pushdown', 40, 10], ['Seated Leg Curl (Machine)', 65, 10], ['Calf Extension (Machine)', 120, 12],
      ['Leg Press (Machine)', 220, 10], ['Seated Cable Row - Bar Grip', 70, 10], ['Hip Thrust (Barbell)', 110, 8], ['Crunch (Machine)', 45, 12],
      ['Incline Bench Press (Dumbbell)', 30, 8], ['Butterfly (Pec Deck)', 70, 12], ['Lateral Raise (Cable)', 12, 12], ['Hip Adduction (Machine)', 90, 12],
      ['Leg Extension (Machine)', 80, 12], ['Deadlift (Barbell)', 130, 5], ['Preacher Curl (Machine)', 40, 10], ['Triceps Extension (Cable)', 30, 10],
      ['Behind the Back Wrist Curl (Barbell)', 30, 12],
    ];
    const level = rnd(0.55, 1.5), weeks = Math.floor(rnd(8, 40));
    const chosen = [lifts[0], lifts[2], ['Ejercicio de prueba HC', 40, 6], ...pick(lifts.filter((_, i) => i !== 0 && i !== 2), 14)].map(([n, w, r]) => [n, Math.round(w * level * rnd(0.6, 1.4) * 2) / 2, r]);
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const out = ['title,start_time,exercise_title,set_index,set_type,weight_kg,reps'];
    for (let wk = 0; wk < weeks; wk++) {
      const day = 1 + (wk * 7) % 28, mon = months[Math.floor(wk / 4) % 12], yr = 2025 + Math.floor(wk / 48);
      chosen.forEach(([n, w, r]) => {
        const wt = Math.round((w * (1 + wk * 0.006) + rnd(-1.5, 1.5)) * 2) / 2;
        for (let s = 0; s < 3; s++) out.push(`Demo,"${day} ${mon} ${yr}, 10:00","${n}",${s},normal,${Math.max(2.5, wt)},${Math.min(MAX_REPS, Math.max(3, r - s + Math.round(rnd(-1, 1))))}`);
      });
    }
    return out.join('\n');
  }

  /* ---------- Periodo ---------- */
  function inputDate(ts) {
    if (!Number.isFinite(ts)) return '';
    const d = new Date(ts);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(v => String(v).padStart(2, '0')).join('-');
  }

  function rangeFeedback(text = '', error = false) {
    const node = $(error ? '#rangeError' : '#rangeStatus');
    node.textContent = text;
    node.hidden = !text;
  }

  function resetPeriod() {
    state.period = {};
    state.dateBounds = periodBounds(state.rows);
    $('#period').value = '0';
    $('#period option[value="custom"]').disabled = state.dateBounds.first == null;
    $('#rangeFields').hidden = true;
    rangeFeedback();
    rangeFeedback('', true);
    for (const [id, value] of [['#rangeFrom', state.dateBounds.first], ['#rangeTo', state.dateBounds.last]]) {
      const field = $(id);
      field.min = inputDate(state.dateBounds.first);
      field.max = inputDate(state.dateBounds.last);
      field.value = inputDate(value);
      field.removeAttribute('aria-invalid');
    }
  }

  function applyPeriod(period) {
    state.period = period;
    recompute();
    renderClassifier();
  }

  $('#period').addEventListener('change', e => {
    if (!state.rows) return;
    const custom = e.target.value === 'custom';
    $('#rangeFields').hidden = !custom;
    rangeFeedback('', true);
    if (custom) {
      rangeFeedback('Elige las dos fechas y pulsa Aplicar fechas.');
      return;
    }
    const days = Number(e.target.value);
    const { cutoff, last } = periodBounds(state.rows, { days });
    rangeFeedback(days && Number.isFinite(cutoff) ? `Del ${formatDate(cutoff)} al ${formatDate(last)} (última fecha del CSV).` : '');
    applyPeriod({ days });
  });

  $('#rangeFields').addEventListener('submit', event => {
    event.preventDefault();
    const from = $('#rangeFrom'), to = $('#rangeTo');
    if (!state.rows || !from.value || !to.value) return;
    if (from.value > to.value) {
      to.setAttribute('aria-invalid', 'true');
      rangeFeedback('La fecha final debe ser igual o posterior a la inicial.', true);
      to.focus();
      return;
    }
    to.removeAttribute('aria-invalid');
    rangeFeedback('', true);
    const dateLabel = value => value.split('-').reverse().join('/');
    rangeFeedback(`Del ${dateLabel(from.value)} al ${dateLabel(to.value)}.`);
    applyPeriod({ from: from.value, to: to.value });
  });

  $('#rangeFields').addEventListener('input', () => {
    $('#rangeTo').removeAttribute('aria-invalid');
    rangeFeedback('', true);
  });

  /* ---------- Eventos ---------- */
  async function readFile(f) { if (f) useCSV(await f.text()); }
  $('#file').addEventListener('change', async e => { await readFile(e.target.files[0]); e.target.value = ''; });
  document.querySelectorAll('[data-import]').forEach(button => button.addEventListener('click', () => { if (canStart()) $('#file').click(); }));
  $('#demo').addEventListener('click', () => {
    if (!canStart()) return;
    useCSV(demoCSV(), { demo: true });
    if (state.result) $('#globalPill').focus({ preventScroll: true });
  });

  let depth = 0; const veil = $('#veil');
  addEventListener('dragenter', e => { e.preventDefault(); depth++; veil.classList.add('on'); });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; veil.classList.remove('on'); } });
  addEventListener('drop', e => { e.preventDefault(); depth = 0; veil.classList.remove('on'); readFile(e.dataTransfer.files[0]); });

  $('#bw').addEventListener('input', () => { state.rows ? recompute() : validateWeight(); });
  $('#sex').addEventListener('input', () => { if (state.rows) recompute(); else renderBody(); });

  document.querySelectorAll('.toggle button').forEach(b => b.addEventListener('click', () => {
    if (state.view === b.dataset.view) return;
    state.view = b.dataset.view;
    document.querySelectorAll('.toggle button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderBody();
    if (rankReady) shineMuscleMap();
  }));

  const compact = matchMedia('(max-width: 760px)');
  const sheet = $('#detailSheet');
  const detail = $('#detail');
  let sheetReturn = null;
  function restoreDetail() {
    if (detail.parentElement === sheet) $('#detailSlot').after(detail);
  }
  $('#closeSheet').addEventListener('click', () => sheet.close());
  sheet.addEventListener('close', () => {
    restoreDetail();
    const [selector, id] = sheetReturn || [];
    if (selector) document.querySelector(`${selector}[data-m="${id}"]`)?.focus({ preventScroll: true });
    sheetReturn = null;
  });
  compact.addEventListener('change', () => { if (!compact.matches && sheet.open) sheet.close(); });
  function select(id, selector) {
    state.selected = id;
    renderAll(true);
    if (compact.matches && selector && !sheet.open) {
      sheetReturn = [selector, id];
      sheet.append(detail);
      sheet.showModal();
      const medal = $('#dGem [data-rank-shine]');
      if (medal) rankSeen.delete(medal.dataset.rankShine);
      watchRankMedals();
    } else if (!compact.matches) {
      $('#detailUpdate').textContent = 'Ficha de ' + MUSCLES[id];
    }
  }
  $('#body').addEventListener('click', e => { const m = e.target.closest('.m'); if (m && state.result) select(m.dataset.m, '#body .m[role="button"]'); });
  $('#body').addEventListener('keydown', e => {
    const m = e.target.closest('.m[role="button"]');
    if (!m || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    select(m.dataset.m, '#body .m[role="button"]');
    if (!sheet.open) document.querySelector(`#body .m[role="button"][data-m="${m.dataset.m}"]`)?.focus();
  });
  $('#gridM').addEventListener('click', e => { const b = e.target.closest('.mbtn'); if (b) select(b.dataset.m, '#gridM .mbtn'); });

  $('#dGuide').addEventListener('change', e => { state.guide[state.selected] = e.target.value; delete state.sim[state.selected]; renderAll(true); });
  function setSimError(msg, field = null) {
    for (const id of ['#simW', '#simR']) $(id).removeAttribute('aria-invalid');
    if (field) $(field).setAttribute('aria-invalid', 'true');
    $('#simError').hidden = !msg;
    $('#simError').textContent = msg;
  }
  $('#simForm').addEventListener('submit', event => {
    event.preventDefault();
    const item = state.v[state.selected];
    if (!item) return;
    const raw = $('#simW').value.trim().replace(',', '.');
    const w = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) ? Number(raw) : NaN;
    const reps = $('#simR').valueAsNumber;
    if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) {
      setSimError(`Solo se aceptan de 1 a ${MAX_REPS} repeticiones para este cálculo.`, '#simR');
      $('#simR').focus();
      return;
    }
    const load = item.ex.bw ? bodyweight() + w : w;
    if (!(load > 0) || !Number.isFinite(e1rm(load, reps))) {
      setSimError('Introduce una carga válida.', '#simW');
      $('#simW').focus();
      return;
    }
    setSimError('');
    state.sim[state.selected] = { w, reps };
    renderAll(false);
    const v = state.v[state.selected];
    $('#simFeedback').textContent = `Marca simulada: ${n1(v.e1)} kg estimados. Rango ${TIERS[v.tier].name}, ${points(v.score)} puntos.`;
  });
  $('#simForm').addEventListener('input', () => { setSimError(''); $('#simFeedback').textContent = ''; });
  $('#simReset').addEventListener('click', () => {
    delete state.sim[state.selected];
    renderAll(true);
    $('#simW').focus();
    $('#simFeedback').textContent = 'Marca original restaurada.';
  });

  $('#classExercise').addEventListener('change', e => showMapping(e.target.value));
  $('#classMuscle').replaceChildren(new Option('Elige un grupo', ''), ...Object.entries(MUSCLES).map(([k, v]) => new Option(v, k)));
  $('#classMuscle').addEventListener('change', () => renderReferences());
  $('#classSave').addEventListener('click', () => saveMapping());
  $('#classReset').addEventListener('click', () => saveMapping(true));
  $('#progressExercise').addEventListener('change', e => {
    state.progressExercise = e.target.value;
    renderProgress(false);
  });

  const clearBtn = document.querySelector('#clearHistory');
  if (clearBtn) clearBtn.addEventListener('click', () => { try { localStorage.removeItem('ranks-history'); } catch(_) {} renderHistory(); showToast('Historial borrado'); });

  const exportBtn = document.querySelector('#exportImg');
  if (exportBtn) exportBtn.addEventListener('click', () => {
    if (!state.result) { showToast('Importa un CSV primero', 'error'); return; }
    const s = state.sum, bw = bodyweight();
    let text = '🏋️ Harmony Club\n';
    text += '━━━━━━━━━━━━━━━━━━━━━━\n';
    text += 'Global: ' + TIERS[s.overall.tier].name + ' (' + Math.round(s.overall.score) + '/100)\n';
    text += `Cobertura: ${s.overall.count}/${s.overall.total} grupos\n`;
    if (state.demo) text += 'Datos de ejemplo\n';
    if (Object.keys(state.sim).length) text += 'Incluye valores simulados\n';
    text += 'Simetría: ' + (s.symmetry != null ? s.symmetry + '%' : '–') + '\n';
    text += 'BW: ' + bodyweight() + ' kg\n';
    text += '━━━━━━━━━━━━━━━━━━━━━━\n';
    for (const id of Object.keys(MUSCLES)) {
      const v = state.v[id];
      if (v) text += MUSCLES[id] + ': ' + TIERS[v.tier].name + ' (' + Math.round(v.score) + ')\n';
    }
    navigator.clipboard.writeText(text).then(() => showToast('Resumen copiado al portapapeles ✓', 'success')).catch(() => showToast('No se pudo copiar', 'error'));
  });

  document.addEventListener('keydown', e => {
    if (!state.result || sheet.open || e.target.closest('input, select, textarea, button, [contenteditable]')) return;
    const keys = Object.keys(MUSCLES);
    const idx = keys.indexOf(state.selected);
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); select(keys[(idx + 1) % keys.length]); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); select(keys[(idx - 1 + keys.length) % keys.length]); }
  });

  /* ---------- SVG Tooltip ---------- */
  const tooltip = document.createElement('div');
  tooltip.className = 'svg-tooltip';
  tooltip.style.display = 'none';
  document.body.appendChild(tooltip);
  document.querySelector('#body').addEventListener('mousemove', e => {
    const m = e.target.closest('.m');
    if (!m || !state.result || sheet.open) { tooltip.style.display = 'none'; return; }
    const id = m.dataset.m, v = state.v[id];
    tooltip.style.display = 'block';
    tooltip.style.left = (e.clientX + 12) + 'px';
    tooltip.style.top = (e.clientY - 10) + 'px';
    tooltip.innerHTML = '<b>' + MUSCLES[id] + '</b><br>' + (v ? TIERS[v.tier].name + ' · ' + Math.round(v.score) + '/100' : 'Sin datos');
  });
  document.querySelector('#body').addEventListener('mouseleave', () => { tooltip.style.display = 'none'; });

  try {
    const p = JSON.parse(localStorage.getItem('ranks-prefs') || 'null');
    if (p) { $('#bw').value = p.bw; $('#sex').value = p.sex === 'f' ? 'f' : 'm'; }
  } catch (_) { /* ignorar */ }

  renderAll();
  renderHistory();
})();
