'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, loadHevy, lookup, exerciseProgress, e1rm, scoreExercise, scoreFromRatio, simulateMuscle } = require('../ranks');
const data = (body) => loadHevy('exercise_title,weight_kg,reps,start_time,set_type\n' + body);
const bench = 'Bench Press (Barbell)', pec = 'Butterfly (Pec Deck)';
const settings = { bodyweight: 78 };

test('prioriza una referencia de peso libre, no la puntuación más alta', () => {
  const rows = data(`${bench},80,5,2026-03-01,normal\n${pec},400,4,2026-03-01,normal`);
  const result = analyse(rows, settings);
  assert.equal(result.exercises[0].name, pec);
  assert.equal(result.muscles.pecho.top.name, bench);
  assert.equal(result.muscles.pecho.top.kind, 'standard');
});

test('valida solo series enteras de 1 a 12 y omite calentamientos', () => {
  const rows = data(`${bench},80,1,2026-03-01,normal\n${bench},81,12,2026-03-01,normal\n${bench},200,13,2026-03-01,normal\n${bench},500,3.5,2026-03-01,normal\n${bench},400,4,2026-03-01,warmup\n${bench},80bad,5,2026-03-01,normal`);
  const result = analyse(rows, settings);
  assert.equal(result.sets, 2);
  assert.equal(result.muscles.pecho.top.best.w, 81);
});

test('corrección local clasifica sin inventar una referencia', () => {
  const name = 'Mi máquina A';
  const rows = data(`${name},50,5,2026-03-01,normal`);
  assert.equal(analyse(rows, settings).unknown[0][0], name);
  const withoutRef = analyse(rows, { ...settings, overrides: { [name]: { muscle:'pecho' } } });
  assert.deepEqual(withoutRef.unrated, [[name, 'pecho']]);
  assert.equal(withoutRef.overall.count, 0);
  const calibrated = analyse(rows, { ...settings, overrides: { [name]: { muscle:'pecho', reference:pec } } });
  assert.equal(calibrated.muscles.pecho.top.kind, 'manual');
  assert.equal(lookup(name, { [name]: { muscle:'espalda', reference:pec } }).kind, 'unrated');
  assert.equal(lookup('constructor'), null);
});

test('evolución por ejercicio: una marca por fecha, sin mezclar máquinas', () => {
  const rows = data(`${bench},80,1,2026-01-03T11:00:00,normal\n${bench},70,1,2026-01-03T15:00:00,normal\n${bench},85,1,2026-02-04,normal\n${bench},90,1,2026-03-05,normal\n${bench},900,30,2026-03-05,normal\n${pec},300,1,2026-03-06,normal\n${bench},500,1,,normal`);
  assert.deepEqual(exerciseProgress(rows, bench, settings).map(p => p.e1rm), [80,85,90]);
  assert.deepEqual(exerciseProgress(rows, bench, { ...settings, days: 15 }).map(p => p.e1rm), [90]);
});

test('los nombres oficiales en español usan el mismo criterio que en inglés', () => {
  for (const [es, en] of [
    ['Press de Banca (Barra)', bench],
    ['  JALON   AL PECHO (CABLE)  ', 'Lat Pulldown (Cable)'],
    ['Mariposa (Pec Deck)', pec],
    ['Curl de Pierna Sentado', 'Seated Leg Curl (Machine)'],
    ['Elevación Lateral (Cable)', 'Lateral Raise (Cable)'],
    ['Dominada Supina (Con Peso Añadido)', 'Chin Up (Weighted)'],
    ['Remo Sentado (Máquina)', 'Seated Row (Machine)'],
  ]) assert.deepEqual(lookup(es), lookup(en), es);
});

test('las traducciones comparten evolución sin mezclar máquinas con barra', () => {
  const name = 'Press de Banca (Barra)';
  const rows = data(`${name},55,1,2026-03-01,normal\n${bench},60,1,2026-03-03,normal\nPress de Pecho (Máquina),90,1,2026-03-05,normal`);
  assert.equal(analyse(rows, settings).exercises.length, 2);
  assert.deepEqual(exerciseProgress(rows, name, settings).map(p => p.e1rm), [55,60]);
  assert.equal(lookup(name, { [name]: { muscle:'triceps' } }).kind, 'unrated');
  assert.deepEqual(exerciseProgress(rows, bench, { ...settings, overrides: { [name]: { muscle:'triceps' } } }).map(p => p.e1rm), [60]);
});

test('las traducciones no cambian el ejercicio guía ni el resultado según el idioma', () => {
  const en = data(`${bench},80,5,2026-03-01,normal\nIncline Bench Press (Barbell),92,4,2026-03-01,normal`);
  const es = data('Press de Banca (Barra),80,5,2026-03-01,normal\nPress de Banca Inclinado (Barra),92,4,2026-03-01,normal');
  for (const sex of ['m','f']) {
    const a=analyse(en, {...settings,sex}), b=analyse(es,{...settings,sex});
    assert.equal(a.muscles.pecho.top.reference, b.muscles.pecho.top.reference);
    assert.deepEqual(a.overall,b.overall);
    assert.equal(b.muscles.pecho.top.name, 'Press de Banca (Barra)');
  }
});

test('usa la media simple del top 3 por sesiones, no por series ni por récord', () => {
  const incline = 'Incline Bench Press (Barbell)', cable = 'Cable Fly Crossovers';
  const lines = [
    `${bench},60,1,2026-03-01,normal`, `${bench},66,1,2026-03-03,normal`, `${bench},72,1,2026-03-05,normal`,
    `${pec},64,1,2026-03-02,normal`, `${pec},66,1,2026-03-06,normal`,
    `${incline},77,1,2026-03-04,normal`, `${incline},81,1,2026-03-05,normal`,
    ...Array(8).fill(`${cable},100,1,2026-03-06,normal`),
  ];
  const result = analyse(data(lines.join('\n')), settings);
  const m = result.muscles.pecho;
  assert.deepEqual(m.topExercises.map(e => e.sessions), [3,2,2]);
  assert.ok(!m.topExercises.some(e => e.name === cable));
  assert.equal(m.score, m.topExercises.reduce((s,e) => s+e.score,0)/3);
  const b = m.topExercises[0];
  assert.equal(b.score, scoreFromRatio(72/b.scale));
  assert.equal(simulateMuscle(m,b,b.best.e1rm),m.score);
  const lower = m.score + (scoreFromRatio(60 / b.scale) - b.score) / 3;
  assert.ok(Math.abs(simulateMuscle(m,b,60)-lower)<1e-9);
  assert.ok(simulateMuscle(m,b,60) < m.score);
  assert.equal(b.best.e1rm,72);
  assert.equal(simulateMuscle(m,m.list.at(-1),90),m.score);
  const projected = m.score + (scoreFromRatio(90/b.scale)-b.score)/3;
  assert.ok(Math.abs(simulateMuscle(m,b,90)-projected)<1e-9);
});

test('fechas inclusivas y dos sesiones el mismo día, pero una marca en la gráfica diaria', () => {
  const rows = data(`${bench},50,1,2026-03-01T22:00:00,normal\n${bench},60,1,"2 mar 2026, 8:00",normal\n${bench},75,1,"2 Mar 2026, 6:00 PM",normal\n${bench},74,1,"2 Mar 2026, 6:00 PM",normal\n${pec},60,1,2026-03-02,normal\n${bench},85,1,2026-03-03T00:00:00,normal\n${bench},500,1,,normal`);
  const filter = { ...settings, from:'2026-03-02', to:'2026-03-02' };
  const m = analyse(rows, filter).muscles.pecho;
  assert.equal(m.topExercises.length,2);
  assert.equal(m.top.sessions,2);
  assert.equal(m.top.sets,3);
  assert.equal(m.top.best.w,75);
  assert.deepEqual(exerciseProgress(rows,bench,filter).map(p=>p.w),[75]);
  assert.equal(analyse(rows,{...settings,from:'2026-03-10',to:'2026-03-12'}).exercises.length,0);
});

test('todo el historial no diluye las mejores marcas con sesiones antiguas más flojas', () => {
  const rows = data(`${bench},90,1,2026-03-05,normal
${pec},80,1,2026-03-05,normal
${bench},35,1,2025-01-01,normal
${pec},28,1,2025-01-01,normal
${bench},95,1,2025-02-01,normal
${pec},500,1,,normal`);
  const recent = analyse(rows,{...settings,from:'2026-03-01',to:'2026-03-05'}).muscles.pecho;
  const history = analyse(rows,settings).muscles.pecho;
  assert.deepEqual(history.topExercises.map(e=>e.name),recent.topExercises.map(e=>e.name));
  assert.deepEqual(history.topExercises.map(e=>e.best.w),[95,80]);
  assert.deepEqual(history.topExercises.map(e=>e.sessions),[3,2]);
  assert.ok(history.score > recent.score);
  const noRecords = analyse(rows.filter(r=>r.weight_kg !== '95'),settings).muscles.pecho;
  assert.equal(noRecords.score,recent.score);
});

test('unifica las traducciones nuevas sin mezclar equipo ni puntuar variantes sin referencia', () => {
  const aliases = [
    ["Press de Banca Inclinado (Máquina Smith)", "Incline Bench Press (Smith Machine)"],
    ["Press de Hombros (Mancuerna)", "Overhead Press (Dumbbell)"],
    ["Extensiones a Una Pierna", "Single Leg Extensions"],
    ["Peso Muerto Rumano (Máquina Smith)", "Romanian Deadlift (Smith Machine)"],
    ["Remo Sentado con Agarre en V (Cable)", "Seated Cable Row - V Grip (Cable)"],
    ["Elevación Lateral Sentado (Mancuerna)", "Seated Lateral Raise (Dumbbell)"],
    ["Curls de Piernas de Pie", "Standing Leg Curls"],
    ["Press de Pecho Inclinado (Máquina)", "Incline Chest Press (Machine)"],
  ];
  for (const [es, en] of aliases) {
    assert.ok(lookup(en), en);
    assert.deepEqual(lookup(es), lookup(en), es);
  }
  assert.equal(lookup('Curls de Piernas de Pie').muscle, 'isquios');
  assert.equal(lookup('Curls de Piernas de Pie').kind, 'unrated');
  assert.equal(lookup('Press de Pecho Inclinado (Máquina)').kind, 'unrated');
  assert.equal(lookup('Vuelos Posteriores (Mancuerna)').muscle, 'hombros');
  assert.equal(lookup('Press de Banca Inclinado (Máquina Smith)').kind, 'unrated');
  const rows = data('Peso Muerto Rumano (Máquina Smith),50,4,2026-03-01,normal\nRomanian Deadlift (Smith Machine),55,4,2026-03-05,normal\nRomanian Deadlift (Barbell),60,4,2026-03-06,normal');
  assert.equal(analyse(rows, settings).exercises.length, 2);
  assert.deepEqual(exerciseProgress(rows, 'Romanian Deadlift (Smith Machine)', settings).map(p=>p.w), [50,55]);
});


test('distingue sesiones con el mismo minuto y excluye fechas imposibles de los filtros', () => {
  const rows = loadHevy('title,exercise_title,weight_kg,reps,start_time,set_type\n' +
    [`A,${bench},60,1,"30 abr 2026, 8:00",normal`,
      `A,${bench},61,1,"30 abr 2026, 8:00",normal`,
      `B,${bench},65,1,"30 Apr 2026, 8:00 AM",normal`,
      `C,${bench},90,1,"31 abr 2026, 8:00",normal`,
      `D,${bench},95,1,"1 may 2026, 25:00",normal`].join('\n'));
  const all = analyse(rows, settings).muscles.pecho.top;
  assert.equal(all.sessions,2);
  assert.equal(all.best.w,65);
  assert.equal(analyse(rows,{...settings,from:'2026-05-01',to:'2026-05-01'}).exercises.length,0);
});

test('el peso corporal cuenta de forma moderada y conserva la calibración a 78 kg', () => {
  const rows = data(`${bench},90,1,2026-03-01,normal`);
  const scores = [65, 78, 95].map(bodyweight => analyse(rows, { bodyweight }).muscles.pecho.top);
  const old = [65, 78, 95].map(weight => scoreFromRatio(90 / weight));
  assert.equal(scores[1].score, old[1]);
  assert.ok(scores[0].score > scores[1].score && scores[1].score > scores[2].score);
  assert.ok(scores[0].score - scores[2].score < (old[0] - old[2]) * .65);
  assert.deepEqual(scores.map(ex => ex.best.e1rm), [90, 90, 90]);
});

test('dominadas sin lastre dan la misma puntuación con igual número de repeticiones', () => {
  const rows = data('Pull Up,0,5,2026-03-01,normal');
  const results = [55, 78, 105].map(bodyweight => analyse(rows, { bodyweight }).muscles.espalda.top);
  assert.equal(results[1].score, scoreFromRatio(results[1].best.e1rm / (1.35 * 78)));
  assert.ok(results.every(ex => Math.abs(ex.score - results[1].score) < 1e-8));
  assert.ok(results[0].best.e1rm < results[2].best.e1rm);
});

test('el simulador y el historial aplican el mismo ajuste al peso y al lastre', () => {
  const bodyweight = 95;
  const original = analyse(data('Pull Up (Weighted),10,4,2026-03-01,normal'), {bodyweight}).muscles.espalda;
  const changed = analyse(data('Pull Up (Weighted),15,7,2026-03-01,normal'), {bodyweight}).muscles.espalda;
  const newEstimate = e1rm(bodyweight + 15, 7);
  assert.equal(scoreExercise(original.top, newEstimate, 7), changed.top.score);
  assert.equal(simulateMuscle(original, original.top, newEstimate, 7), changed.score);
  assert.notEqual(changed.score, original.score);
});
