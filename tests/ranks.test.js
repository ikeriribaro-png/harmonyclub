'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, loadHevy, lookup, exerciseProgress } = require('../ranks');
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
