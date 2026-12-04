/* ranks.js — lógica pura (sin DOM): parseo del CSV de Hevy y cálculo de rangos.
   Funciona en el navegador (window.Ranks) y en Node (module.exports). */
const Ranks = (() => {
  'use strict';

  /* ---------- Rangos ---------- */
  // min = puntuación mínima (percentil estimado, 0-100) para alcanzar el rango; top = "Top X%" que representa
  const TIERS = [
    { id: 'bronce',    name: 'Bronce',    min: 0,  top: 80, color: '#cf7a2c' },
    { id: 'plata',     name: 'Plata',     min: 40, top: 60, color: '#d3d9e4' },
    { id: 'oro',       name: 'Oro',       min: 60, top: 40, color: '#e4b32c' },
    { id: 'rubi',      name: 'Rubí',      min: 70, top: 30, color: '#e5342e' },
    { id: 'esmeralda', name: 'Esmeralda', min: 80, top: 20, color: '#1fb870' },
    { id: 'diamante',  name: 'Diamante',  min: 90, top: 10, color: '#2fa8f2' },
    { id: 'maestro',   name: 'Maestro',   min: 95, top: 5,  color: '#a97bff' },
    { id: 'top1',      name: 'Élite',    min: 99, top: 1,  color: '#3f6dff' },
  ];

  // Ratio (1RM estimado / peso corporal) del press banca de un hombre → percentil estimado.
  // El resto de ejercicios escalan esta curva con su coeficiente "k".
  const ANCHORS = [[0, 0], [0.8, 40], [1.0, 60], [1.15, 70], [1.3, 80], [1.5, 90], [1.65, 95], [2.0, 99], [2.3, 100]];

  /* ---------- Músculos (el orden es el del desglose) ---------- */
  const MUSCLES = {
    pecho: 'Pectoral', hombros: 'Deltoides', biceps: 'Bíceps', triceps: 'Tríceps',
    antebrazo: 'Antebrazo', abdomen: 'Abdomen', espalda: 'Dorsales / Espalda',
    cuadriceps: 'Cuádriceps', isquios: 'Isquiotibiales', gluteos: 'Glúteos',
    gemelos: 'Gemelos', aductores: 'Aductores',
  };
  const LOWER = new Set(['cuadriceps', 'aductores', 'isquios', 'gluteos', 'gemelos']);
  // Multiplicador de los umbrales para mujeres (fuerza relativa media más baja)
  const FEMALE_FACTOR = { upper: 0.62, lower: 0.8 };
  // Keep the existing calibration at 78 kg, but halve the sensitivity:
  // a 10% change in body mass changes the rank reference by about 5%.
  const SCORE_REFERENCE_KG = 78;
  const rankWeight = kg => SCORE_REFERENCE_KG * Math.sqrt(kg / SCORE_REFERENCE_KG);

  /* ---------- Ejercicios: nombre → [músculo, k, usaPesoCorporal] ----------
     k = nivel de dificultad relativo al press banca con barra (k = 1).
     Las mancuernas se cuentan por mancuerna (como las registra Hevy).
     Los valores de máquinas/poleas son aproximados: cada máquina es distinta. */
  const EX = {
    // Pecho
    'Bench Press (Barbell)': ['pecho', 1],
    'Incline Bench Press (Dumbbell)': ['pecho', 0.4],
    'Chest Press (Machine)': ['pecho', 0.95],
    'Butterfly (Pec Deck)': ['pecho', 1.2],
    'Dragonfly': ['pecho', 0.8],
    'Incline Bench Press (Barbell)': ['pecho', 0.85],
    'Chest Fly (Dumbbell)': ['pecho', 0.2],
    'Cable Fly Crossovers': ['pecho', 0.35],
    'Low Cable Fly Crossovers': ['pecho', 0.3],
    'Push Up': ['pecho', 0.65, true],
    // Espalda
    'Lat Pulldown (Cable)': ['espalda', 0.95],
    'Lat Pulldown (Machine)': ['espalda', 0.95],
    'Seated Cable Row - Bar Grip': ['espalda', 0.95],
    'Seated Cable Row - Bar Wide Grip': ['espalda', 0.9],
    'Iso-Lateral Row (Machine)': ['espalda', 1.3],
    'Single Arm Cable Row': ['espalda', 0.5],
    'Rope Straight Arm Pulldown': ['espalda', 0.5],
    'Straight Arm Lat Pulldown (Cable)': ['espalda', 0.55],
    'Pendlay Row (Barbell)': ['espalda', 0.95],
    'Chin Up (Weighted)': ['espalda', 1.35, true],
    'Pull Up': ['espalda', 1.35, true],
    'Pull Up (Weighted)': ['espalda', 1.35, true],
    'T-Bar Row': ['espalda', 0.95],
    'Bent Over Row (Barbell)': ['espalda', 0.95],
    'Bent Over Row (Dumbbell)': ['espalda', 0.4],
    // Hombros
    'Shoulder Press (Dumbbell)': ['hombros', 0.32],
    'Seated Shoulder Press (Machine)': ['hombros', 0.7],
    'Lateral Raise (Cable)': ['hombros', 0.3],
    'Lateral Raise (Dumbbell)': ['hombros', 0.25],
    'Face Pull': ['hombros', 0.5],
    'Rear Delt Reverse Fly (Machine)': ['hombros', 0.7],
    'Reverse Fly Single Arm (Cable)': ['hombros', 0.2],
    'Arnold Press (Dumbbell)': ['hombros', 0.35],
    'Overhead Press (Barbell)': ['hombros', 0.7],
    // Bíceps
    'Preacher Curl (Machine)': ['biceps', 0.6],
    'Curl Martillo Cable Unilateral': ['biceps', 0.22],
    'Bayesian': ['biceps', 0.22],
    'Seated Incline Curl (Dumbbell)': ['biceps', 0.3],
    'Hammer Curl (Dumbbell)': ['biceps', 0.35],
    'Hammer Curl (Cable)': ['biceps', 0.4],
    'Bicep Curl (Barbell)': ['biceps', 0.5],
    'Bicep Curl (Dumbbell)': ['biceps', 0.35],
    'Bicep Curl (Cable)': ['biceps', 0.45],
    'Preacher Curl (Dumbbell)': ['biceps', 0.35],
    'Preacher Curl (Barbell)': ['biceps', 0.45],
    'Concentration Curl (Dumbbell)': ['biceps', 0.25],
    'Spider Curl (Dumbbell)': ['biceps', 0.28],
    // Tríceps
    'Triceps Extension (Cable)': ['triceps', 0.6],
    'Triceps Pushdown': ['triceps', 0.75],
    'Triceps Rope Pushdown': ['triceps', 0.65],
    'Overhead Triceps Extension (Cable)': ['triceps', 0.6],
    'Single Arm Triceps Pushdown (Cable)': ['triceps', 0.25],
    'Triceps Kickback (Cable)': ['triceps', 0.25],
    'Bench Press - Close Grip (Barbell)': ['triceps', 0.8],
    'Skullcrusher (Barbell)': ['triceps', 0.5],
    'Dip': ['triceps', 1.0, true],
    'Dip (Weighted)': ['triceps', 1.0, true],
    // Antebrazo
    'Reverse Curl (Barbell)': ['antebrazo', 0.45],
    'Behind the Back Wrist Curl (Barbell)': ['antebrazo', 0.7],
    'Wrist Curl (Dumbbell)': ['antebrazo', 0.3],
    // Abdomen
    'Crunch (Machine)': ['abdomen', 1.0],
    'Decline Crunch (Weighted)': ['abdomen', 0.4],
    'Cable Crunch': ['abdomen', 0.7],
    'Hanging Leg Raise': ['abdomen', 0.5, true],
    // Piernas
    'Squat (Barbell)': ['cuadriceps', 1.35],
    'Squat (Smith Machine)': ['cuadriceps', 1.4],
    'Leg Press (Machine)': ['cuadriceps', 3.6],
    'Leg Press Horizontal (Machine)': ['cuadriceps', 2.0],
    'Leg Extension (Machine)': ['cuadriceps', 1.1],
    'Bulgarian Split Squat (Dumbbell)': ['cuadriceps', 0.4],
    'Goblet Squat (Dumbbell)': ['cuadriceps', 0.5],
    'Hack Squat (Machine)': ['cuadriceps', 1.5],
    'Front Squat (Barbell)': ['cuadriceps', 1.1],
    'Seated Leg Curl (Machine)': ['isquios', 1.1],
    'Lying Leg Curl (Machine)': ['isquios', 1.0],
    'Deadlift (Barbell)': ['isquios', 1.7],
    'Romanian Deadlift (Barbell)': ['isquios', 1.4],
    'Romanian Deadlift (Dumbbell)': ['isquios', 0.5],
    'Sumo Deadlift (Barbell)': ['isquios', 1.6],
    'Hip Adduction (Machine)': ['aductores', 1.7],
    'Hip Thrust (Machine)': ['gluteos', 1.8],
    'Hip Thrust (Barbell)': ['gluteos', 1.7],
    'Glute Kickback (Cable)': ['gluteos', 0.4],
    'Glute Kickback (Machine)': ['gluteos', 0.6],
    'Calf Extension (Machine)': ['gemelos', 2.2],
    'Seated Calf Raise': ['gemelos', 1.0],
    'Standing Calf Raise (Smith)': ['gemelos', 1.4],
    'Standing Calf Raise (Machine)': ['gemelos', 1.4],
  };
  // Traducciones de ejercicios del catálogo de Hevy. No se asigna un
  // coeficiente nuevo: cada alias usa el mismo criterio que su nombre en inglés.
  const normalizeTitle = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase().replace(/\s+/g, ' ');
  const HEVY_ES = new Map([
    ["Extensiones a Una Pierna", "Single Leg Extensions"],
    ["Peso Muerto Rumano (Máquina Smith)", "Romanian Deadlift (Smith Machine)"],
    ["Remo Sentado con Agarre en V (Cable)", "Seated Cable Row - V Grip (Cable)"],
    ["Elevación Lateral Sentado (Mancuerna)", "Seated Lateral Raise (Dumbbell)"],
    ["Curls de Piernas de Pie", "Standing Leg Curls"],
    ["Press de Pecho Inclinado (Máquina)", "Incline Chest Press (Machine)"],
    ["Abdominal Corto (Con Peso Añadido)", "Crunch (Weighted)"],
    ["Abdominal Corto (Máquina)", "Crunch (Machine)"],
    ["Abdominal Corto en Banco Inclinado", "Decline Crunch"],
    ["Abdominal Corto en Banco Inclinado (Con Peso Añadido)", "Decline Crunch (Weighted)"],
    ["Aducción de Cadera (Máquina)", "Hip Adduction (Machine)"],
    ["Aducción de Caderas", "Hip Adduction (Machine)"],
    ["Aperturas (Mancuerna)", "Chest Fly (Dumbbell)"],
    ["Cables Cruzados", "Cable Fly Crossovers"],
    ["Cables Cruzados Bajos", "Low Cable Fly Crossovers"],
    ["Curl de Bíceps (Barra)", "Bicep Curl (Barbell)"],
    ["Curl de Bíceps (Cable)", "Bicep Curl (Cable)"],
    ["Curl de Bíceps (Mancuerna)", "Bicep Curl (Dumbbell)"],
    ["Curl de Bíceps Detrás de Espalda (Barra)", "Behind the Back Wrist Curl (Barbell)"],
    ["Curl de Bíceps Inclinado (Mancuerna)", "Seated Incline Curl (Dumbbell)"],
    ["Curl de Pierna Sentado", "Seated Leg Curl (Machine)"],
    ["Curl de Piernas Acostado (Máquina)", "Lying Leg Curl (Machine)"],
    ["Curl Invertido (Barra)", "Reverse Curl (Barbell)"],
    ["Curl Martillo (Cable)", "Hammer Curl (Cable)"],
    ["Curl Martillo (Mancuerna)", "Hammer Curl (Dumbbell)"],
    ["Curl predicador (barra)", "Preacher Curl (Barbell)"],
    ["Curl predicador (mancuerna)", "Preacher Curl (Dumbbell)"],
    ["Curl predicador (máquina)", "Preacher Curl (Machine)"],
    ["Dominada", "Pull Up"],
    ["Dominada Supina (Con Peso Añadido)", "Chin Up (Weighted)"],
    ["Dominadas Chin Up (Con Peso)", "Chin Up (Weighted)"],
    ["Elevación de Gemelos de Pie (Máquina Smith)", "Standing Calf Raise (Smith)"],
    ["Elevación de Gemelos Sentado", "Seated Calf Raise"],
    ["Elevación Lateral (Cable)", "Lateral Raise (Cable)"],
    ["Elevación Lateral (Máquina)", "Lateral Raise (Machine)"],
    ["Elevacion Laterales (Cable)", "Lateral Raise (Cable)"],
    ["Elevacion Laterales (Mancuerna)", "Lateral Raise (Dumbbell)"],
    ["Empuje de Cadera (Máquina)", "Hip Thrust (Machine)"],
    ["Empuje de Caderas (Barra)", "Hip Thrust (Barbell)"],
    ["Extension de Pantorrilla (Máquina)", "Calf Extension (Machine)"],
    ["Extensión de Pierna", "Leg Extension (Machine)"],
    ["Extensión de Tríceps (Cable)", "Triceps Extension (Cable)"],
    ["Extensión de Tríceps (Máquina)", "Triceps Extension (Machine)"],
    ["Extensión de Tríceps a un Brazo (Cable)", "Single Arm Triceps Pushdown (Cable)"],
    ["Extensión de Tríceps Atrás (Cable)", "Triceps Kickback (Cable)"],
    ["Extensión de tríceps por encima de la cabeza (cable)", "Overhead Triceps Extension (Cable)"],
    ["Impulso de Cadera (Máquina)", "Hip Thrust (Machine)"],
    ["Jalón al Pecho (Cable)", "Lat Pulldown (Cable)"],
    ["Jalón al Pecho (Máquina)", "Lat Pulldown (Machine)"],
    ["Jalón con cuerda de brazos rectos", "Rope Straight Arm Pulldown"],
    ["Jalón de Remo a Un Brazo", "Single Arm Cable Row"],
    ["Jalón de Tríceps en Polea", "Triceps Pushdown"],
    ["Mariposa (Pec Deck)", "Butterfly (Pec Deck)"],
    ["Patada de Tríceps", "Triceps Kickback (Dumbbell)"],
    ["Peso Muerto (Barra)", "Deadlift (Barbell)"],
    ["Press de Banca - Agarre Cerrado (Barra)", "Bench Press - Close Grip (Barbell)"],
    ["Press de Banca (Barra)", "Bench Press (Barbell)"],
    ["Press de Banca Inclinado (Barra)", "Incline Bench Press (Barbell)"],
    ["Press de Banca Inclinado (Mancuerna)", "Incline Bench Press (Dumbbell)"],
    ["Press de Hombros (Mancuerna)", "Shoulder Press (Dumbbell)"],
    ["Press de Hombros Sentado (Máquina)", "Seated Shoulder Press (Machine)"],
    ["Press de Pecho (Máquina)", "Chest Press (Machine)"],
    ["Press de Piernas", "Leg Press (Machine)"],
    ["Press de Piernas Sentado", "Leg Press Horizontal (Machine)"],
    ["Press Francés (Barra)", "Skullcrusher (Barbell)"],
    ["Remo a Un Brazo (Cable)", "Single Arm Cable Row"],
    ["Remo en T con Apoyo de Pecho", "Chest Supported T Bar Row"],
    ["Remo Inclinado con Apoyo de Pecho (Mancuerna)", "Chest Supported Incline Row (Dumbbell)"],
    ["Remo Iso-Lateral", "Iso-Lateral Row (Machine)"],
    ["Remo Pendlay (Barra)", "Pendlay Row (Barbell)"],
    ["Remo Sentado (Máquina)", "Seated Row (Machine)"],
    ["Remo Sentado con Cable", "Seated Cable Row - Bar Grip"],
    ["Remo Sentado con Cable - Agarre Abierto", "Seated Cable Row - Bar Wide Grip"],
    ["Remo Sentado con Cable - Agarre Recto", "Seated Cable Row - Bar Grip"],
    ["Sentadilla (Barra)", "Squat (Barbell)"],
    ["Sentadilla (Máquina Smith)", "Squat (Smith Machine)"],
    ["Sentadilla Hack (Máquina)", "Hack Squat (Machine)"],
    ["Tirón a la Cara", "Face Pull"],
    ["Tríceps con Polea", "Triceps Pushdown"],
    ["Vuelos Posteriores (Máquina)", "Rear Delt Reverse Fly (Machine)"],
    ["Vuelos Posteriores a Un Brazo (Cable)", "Reverse Fly Single Arm (Cable)"],
      ["Aperturas (Máquina)", "Chest Fly (Machine)"],
    ["Aperturas de Pecho Sentado (Cable)", "Seated Chest Flys (Cable)"],
    ["Cinta", "Treadmill"],
    ["Curl de Muñeca Palmas arriba", "Seated Palms Up Wrist Curl"],
    ["Curl por detrás de la espalda (Polea)", "Behind the Back Curl (Cable)"],
    ["Curls de Concentración", "Concentration Curl"],
    ["Dominada (Con Peso Añadido)", "Pull Up (Weighted)"],
    ["Dominadas Chin Up (Asistida)", "Chin Up (Assisted)"],
    ["Elevacion Laterales (Máquina)", "Lateral Raise (Machine)"],
    ["Elevación Lateral a un Brazo (Cable)", "Single Arm Lateral Raise (Cable)"],
    ["Elevación de Gemelos a Una Pierna (Macuerna)", "Single Leg Standing Calf Raise (Dumbbell)"],
    ["Elevación de Gemelos a Una Pierna (Mancuerna)", "Single Leg Standing Calf Raise (Dumbbell)"],
    ["Extensión de Tríceps (Mancuerna)", "Triceps Extension (Dumbbell)"],
    ["Jalón al Pecho a Un Brazo", "Single Arm Lat Pulldown"],
    ["Máquina de Remo", "Rowing Machine"],
    ["Máquina para Fondos Sentado", "Seated Dip Machine"],
    ["Overhead Press (Dumbbell)", "Shoulder Press (Dumbbell)"],
    ["Peso Muerto Romano (Barra)", "Romanian Deadlift (Barbell)"],
    ["Press de Banca Inclinado (Máquina Smith)", "Incline Bench Press (Smith Machine)"],
    ["Remo Alto Iso-Lateral", "Iso-Lateral High Row (Machine)"],
    ["Rodillas al Pecho en Barras Paralelas", "Knee Raise Parallel Bars"],
    ["Sentadilla Búlgara", "Bulgarian Split Squat (Dumbbell)"],
    ["Vuelos Posteriores (Mancuerna)", "Chest Supported Reverse Fly (Dumbbell)"],
].map(([label, english]) => [normalizeTitle(label), english]));

  function canonicalExercise(name) {
    return Object.hasOwn(EX, name) ? name : HEVY_ES.get(normalizeTitle(name)) ?? name;
  }

  function manualOverride(name, overrides) {
    const value = Object.hasOwn(overrides, name) ? overrides[name] : null;
    return value && Object.hasOwn(MUSCLES, value.muscle) ? value : null;
  }

  function exerciseKey(name, overrides) {
    // A user correction applies to that exact CSV title, not other aliases.
    return manualOverride(name, overrides) ? 'manual:' + name : 'auto:' + canonicalExercise(name);
  }

  // Reglas para ejercicios que no están en la tabla (se evalúan en orden)
  const FALLBACK = [
    [/press.*shoulder|shoulder.*press|OHP|press militar/i, 'hombros', 0.6],
    [/deadlift|peso muerto/i, 'isquios', 1.4],
    [/squat|sentadilla/i, 'cuadriceps', 1.2],
    [/fly|apert[uo]ra/i, 'pecho', 0.25],
    [/hip.*thrust|empuje.*cadera/i, 'gluteos', 1.5],
    [/pull.?up|dominad/i, 'espalda', 1.3],
    [/dip|fondos?/i, 'triceps', 0.9],
    [/leg.*press|prensa/i, 'cuadriceps', 3.0],
    [/leg.*extension|extensi[oó]n.*pierna/i, 'cuadriceps', 1.0],
    [/adduct/i, 'aductores', 1.5],
    [/glute|gl[uú]teo/i, 'gluteos', 0.8],
    [/wrist|muñeca/i, 'antebrazo', 0.4],
    [/abdom|plank|plancha/i, 'abdomen', 0.5],
    [/tr[ií]ceps/i, 'triceps', 0.6],
    [/leg curl/i, 'isquios', 0.6],
    [/curl/i, 'biceps', 0.3],
    [/calf|gemelo/i, 'gemelos', 1],
    [/lat pulldown|row\b|remo|jal[oó]n/i, 'espalda', 0.8],
    [/crunch/i, 'abdomen', 0.5],
    [/lateral raise|elevaci[oó]n lateral/i, 'hombros', 0.16],
  ];

  // Known at the exercise level, but not assigned a strength coefficient.
  // Never confuse a standing leg curl with a biceps curl via the generic fallback.
  const KNOWN_UNRATED = new Map([
    ['Standing Leg Curls', 'isquios'],
    ['Incline Chest Press (Machine)', 'pecho'],
    ['Incline Bench Press (Smith Machine)', 'pecho'],
    ['Chest Supported Reverse Fly (Dumbbell)', 'hombros'],
    ['Chin Up (Assisted)', 'espalda'],
    ['Knee Raise Parallel Bars', 'abdomen'],
  ]);

  const MAX_REPS = 12;
  const catalogOrder = new Map(Object.keys(EX).map((name, i) => [name, i]));
  const isFreeWeight = name => /\b(barbell|dumbbell|kettlebell)\b/i.test(name);
  function lookup(name, overrides = {}) {
    const override = manualOverride(name, overrides);
    if (override) {
      const row = Object.hasOwn(EX, override.reference) ? EX[override.reference] : null;
      if (row && row[0] === override.muscle) {
        return { muscle: override.muscle, k: row[1], bw: !!row[2], kind: 'manual', reference: override.reference };
      }
      return { muscle: override.muscle, k: null, bw: false, kind: 'unrated' };
    }
    name = canonicalExercise(name);
    if (Object.hasOwn(EX, name)) {
      const [muscle, k, bw] = EX[name];
      return { muscle, k, bw: !!bw, kind: bw || isFreeWeight(name) ? 'standard' : 'equipment', reference: name };
    }
    if (KNOWN_UNRATED.has(name)) return { muscle: KNOWN_UNRATED.get(name), k: null, bw: false, kind: 'unrated' };
    for (const [re, muscle, k] of FALLBACK) if (re.test(name)) {
      const adj = /dumbbell|mancuerna/i.test(name) ? 0.4 : /single|unilateral/i.test(name) ? 0.5 : 1;
      return { muscle, k: k * adj, bw: false, kind: 'guessed' };
    }
    return null;
  }

  function ratedSet(row, info, bodyweight) {
    if (!info?.k || (row.set_type || '').trim().toLowerCase() === 'warmup') return null;
    const raw = String(row.weight_kg ?? '').trim().replace(',', '.');
    const w = raw ? Number(raw) : (info.bw ? 0 : NaN);
    const reps = Number(row.reps);
    if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS || !Number.isFinite(w)) return null;
    const load = info.bw ? bodyweight + w : w;
    if (!(load > 0) || !Number.isFinite(load)) return null;
    const estimate = e1rm(load, reps);
    return Number.isFinite(estimate) ? { w, reps, e1rm: estimate, t: row._t, info } : null;
  }

  function localDay(timestamp) {
    if (!Number.isFinite(timestamp)) return null;
    const d = new Date(timestamp);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  function parseLocalDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!m) return null;
    const year = +m[1], month = +m[2] - 1, day = +m[3];
    const d = new Date(year, month, day);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day ? d.getTime() : null;
  }

  function shiftDay(ts, offset) {
    const d = new Date(ts);
    d.setDate(d.getDate() + offset);
    return d.getTime();
  }

  function periodBounds(rows, { days = 0, from, to } = {}) {
    let first = null, last = null;
    for (const { _t } of rows) {
      if (!Number.isFinite(_t)) continue;
      if (first == null || _t < first) first = _t;
      if (last == null || _t > last) last = _t;
    }
    const start = parseLocalDate(from), end = parseLocalDate(to);
    return { first, last,
      cutoff: start ?? (days && last != null ? shiftDay(localDay(last), 1 - days) : null),
      upper: end == null ? null : shiftDay(end, 1)
    };
  }

  function inPeriod(row, { cutoff, upper }) {
    if (cutoff == null && upper == null) return true;
    return Number.isFinite(row._t) && (cutoff == null || row._t >= cutoff) && (upper == null || row._t < upper);
  }

  function exerciseProgress(rows, name, { bodyweight, overrides = {}, ...period }) {
    const bounds = periodBounds(rows, period);
    const info = lookup(name, overrides);
    const points = new Map(), key = exerciseKey(name, overrides);
    for (const row of rows) {
      if (exerciseKey((row.exercise_title || '').trim(), overrides) !== key || !Number.isFinite(row._t) || !inPeriod(row, bounds)) continue;
      const best = ratedSet(row, info, bodyweight);
      if (!best) continue;
      const date = localDay(row._t);
      if (!points.has(date) || best.e1rm > points.get(date).e1rm) points.set(date, { ...best, date });
    }
    return [...points.values()].sort((a, b) => a.date - b.date);
  }

  /* ---------- Matemáticas de puntuación ---------- */
  function scoreFromRatio(r) {
    if (r <= 0) return 0;
    for (let i = 1; i < ANCHORS.length; i++) {
      const [r0, s0] = ANCHORS[i - 1], [r1, s1] = ANCHORS[i];
      if (r <= r1) return s0 + ((r - r0) / (r1 - r0)) * (s1 - s0);
    }
    return 100;
  }
  function ratioFromScore(s) {
    for (let i = 1; i < ANCHORS.length; i++) {
      const [r0, s0] = ANCHORS[i - 1], [r1, s1] = ANCHORS[i];
      if (s <= s1) return r0 + ((s - s0) / (s1 - s0)) * (r1 - r0);
    }
    return ANCHORS[ANCHORS.length - 1][0];
  }
  function tierIndex(score) {
    let idx = 0;
    TIERS.forEach((t, i) => { if (score >= t.min) idx = i; });
    return idx;
  }
  const e1rm = (load, reps) => (reps <= 1 ? load : load * (1 + Math.min(reps, 12) / 30)); // Epley, reps limitadas a 12

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    const head = rows.shift().map(h => h.trim());
    return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }

  const MONTHS = { ene: 0, jan: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, dec: 11 };
  function parseDate(s) {
    s = String(s ?? '').trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseLocalDate(s);
    const m = /(\d{1,2})\s+([a-zñ]{3})[a-z]*\.?,?\s+(\d{4})/i.exec(s);
    if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
      const time = /^(?:,|\s)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(am|pm))?/i.exec(s.slice(m.index + m[0].length));
      const clock = time ? +time[1] : 0, minute = +(time?.[2] || 0), second = +(time?.[3] || 0);
      if (minute > 59 || second > 59 || (time?.[4] ? clock < 1 || clock > 12 : clock > 23)) return null;
      const hour = time?.[4] ? clock % 12 + (time[4].toLowerCase() === 'pm' ? 12 : 0) : clock;
      const year = +m[3], month = MONTHS[m[2].toLowerCase()], day = +m[1];
      const date = new Date(year, month, day, hour, minute, second);
      return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
        ? date.getTime() : null;
    }
    const isoDay = /^(\d{4}-\d{2}-\d{2})(?=[T ])/i.exec(s);
    if (isoDay && parseLocalDate(isoDay[1]) == null) return null;
    const d = Date.parse(s);
    return isNaN(d) ? null : d;
  }

  function loadHevy(text) {
    const rows = parseCSV(text);
    const need = ['exercise_title', 'weight_kg', 'reps'];
    if (!rows.length || need.some(c => !(c in rows[0]))) {
      throw new Error('No parece un export de Hevy: faltan las columnas exercise_title, weight_kg y reps.');
    }
    rows.forEach(r => { r._t = parseDate(r.start_time); r._end = parseDate(r.end_time); });
    return rows;
  }

  /* ---------- Análisis ---------- */
  function summary(items) {            // items: [{id, score}]
    const n = items.length;
    const avg = n ? items.reduce((a, m) => a + m.score, 0) / n : 0;
    const sd = n > 1 ? Math.sqrt(items.reduce((a, m) => a + (m.score - avg) ** 2, 0) / n) : 0;
    return {
      overall: { score: avg, tier: tierIndex(avg), count: n, total: Object.keys(MUSCLES).length },
      symmetry: n > 1 ? Math.max(0, Math.round(100 - sd * 1.5)) : null,
      weakest: n > 1 ? items.reduce((a, m) => (m.score < a.score ? m : a)) : null,
      strongest: n ? items.reduce((a, m) => (m.score > a.score ? m : a)) : null,
    };
  }

  function analyse(rows, { bodyweight, sex = 'm', overrides = {}, ...period }) {
    const bounds = periodBounds(rows, period);
    const record = new Map(), unknown = new Map(), unrated = new Map();
    let sets = 0;
    for (const r of rows) {
      if (!inPeriod(r, bounds) || (r.set_type || '').trim().toLowerCase() === 'warmup') continue;
      const name = (r.exercise_title || '').trim();
      const info = lookup(name, overrides);
      if (!info) { if (name) unknown.set(name, (unknown.get(name) || 0) + 1); continue; }
      if (info.kind === 'unrated') { unrated.set(name, info.muscle); continue; }
      const series = ratedSet(r, info, bodyweight);
      if (!series) continue;
      const key = exerciseKey(name, overrides);
      const session = Number.isFinite(r._t) ? JSON.stringify([r._t, r._end, String(r.title ?? '').trim()]) : null;
      if (!record.has(key)) record.set(key, { name, best: series, bestDated: null, datedName: null, sessions: new Set(), sets: 0 });
      const e = record.get(key);
      if (series.e1rm > e.best.e1rm) { e.best = series; e.name = name; }
      if (session !== null) {
        e.sessions.add(session);
        if (!e.bestDated || series.e1rm > e.bestDated.e1rm) {
          e.bestDated = series;
          e.datedName = name;
        }
      }
      sets++; e.sets++;
    }

    const exercises = [];
    const effectiveWeight = rankWeight(bodyweight);
    for (const e of record.values()) {
      // Undated marks are a fallback for exercises with no dated work.
      const best = e.bestDated || e.best;
      const name = e.datedName || e.name;
      const { muscle, k, bw, kind, reference } = best.info;
      const f = sex === 'f' ? (LOWER.has(muscle) ? FEMALE_FACTOR.lower : FEMALE_FACTOR.upper) : 1;
      const exercise = { name, muscle, kind, reference, bw, scale: k * f * effectiveWeight,
        // For pull-ups and similar, use the same moderated weight on both sides
        // of the ratio. The actual displayed e1RM still uses true total load.
        rankLoadAdjustment: bw ? effectiveWeight - bodyweight : 0,
        sets: e.sets, best, sessions: e.sessions.size };
      const score = scoreExercise(exercise, best.e1rm);
      exercises.push({ ...exercise, score, tier: tierIndex(score) });
    }
    exercises.sort((a, c) => c.score - a.score);

    // Prioriza sesiones distintas. La calidad y el catálogo solo desempatan.
    const priority = { standard: 0, equipment: 1, manual: 2, guessed: 3 };
    const byFrequency = (a, b) => b.sessions - a.sessions || priority[a.kind] - priority[b.kind] ||
      (catalogOrder.get(canonicalExercise(a.name)) ?? Infinity) - (catalogOrder.get(canonicalExercise(b.name)) ?? Infinity) ||
      canonicalExercise(a.name).localeCompare(canonicalExercise(b.name)) || a.name.localeCompare(b.name);
    const muscles = {};
    for (const id of Object.keys(MUSCLES)) {
      const list = exercises.filter(e => e.muscle === id).sort(byFrequency);
      if (!list.length) { muscles[id] = null; continue; }
      const topExercises = list.slice(0, 3);
      const score = topExercises.reduce((sum, e) => sum + e.score, 0) / topExercises.length;
      muscles[id] = { id, score, tier: tierIndex(score), top: topExercises[0], topExercises, list };
    }
    const scored = Object.values(muscles).filter(Boolean).map(m => ({ id: m.id, score: m.score }));
    return {
      exercises, muscles, sets, unknown: [...unknown.entries()].sort((a, c) => c[1] - a[1]), unrated: [...unrated],
      ...summary(scored), lastDate: bounds.last,
    };
  }

  function scoreExercise(exercise, estimate, reps = exercise.best.reps) {
    const scoredEstimate = estimate + e1rm(exercise.rankLoadAdjustment, reps);
    return scoreFromRatio(scoredEstimate / exercise.scale);
  }

  function simulateMuscle(muscle, exercise, newEstimate, reps = exercise.best.reps) {
    if (!Number.isFinite(newEstimate) || !muscle.topExercises.includes(exercise)) return muscle.score;
    if (newEstimate <= 0) return muscle.score;
    const total = muscle.topExercises.reduce((sum, item) =>
      sum + (item === exercise ? scoreExercise(exercise, newEstimate, reps) : item.score), 0);
    return total / muscle.topExercises.length;
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const m = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
    return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
  }

  function exportSummary(result, bodyweight) {
    const ms = {};
    for (const [id, m] of Object.entries(result.muscles)) {
      if (m) ms[id] = { score: Math.round(m.score * 10) / 10, tier: TIERS[m.tier].name };
    }
    return { date: Date.now(), bodyweight, global: Math.round(result.overall.score * 10) / 10, globalTier: TIERS[result.overall.tier].name, symmetry: result.symmetry, muscles: ms, sets: result.sets, exercises: result.exercises.length };
  }

  return { TIERS, MUSCLES, LOWER, EX, ANCHORS, MAX_REPS, lookup, periodBounds, exerciseProgress, simulateMuscle, parseCSV, loadHevy, analyse, summary, e1rm, scoreExercise, scoreFromRatio, ratioFromScore, tierIndex, formatDate, exportSummary };
})();
if (typeof module !== 'undefined') module.exports = Ranks;
