import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG } from '../src/engine/gameLogic.js';
import { PRESETS } from '../src/engine/presets.js';
import { createVariants } from './ablation.js';
import { simulate } from './simulate.js';

const GAMES = 1000;
const PLAYER_STRATEGY = 'freerider_lifestyle';
const OUT_DIR = 'results';
const COLUMNS = ['condition', 'seed', 'games', 'playerId', 'playerName', 'winsPct', 'averageVP', 'vpStdDev', 'averageContribution', 'averageLifestyleLevelsLost', 'averagePlunderReceived', 'averageHawkPlunder', 'vpRange', 'vpCV', 'drawGames'];

const csv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

function configOverrides(variant) {
  return Object.fromEntries(Object.keys(DEFAULT_CONFIG)
    .filter(key => JSON.stringify(variant.config[key]) !== JSON.stringify(PRESETS[variant.preset][key]))
    .map(key => [key, variant.config[key]]));
}

async function runCondition({ condition, seed, preset, overrides = {} }) {
  const result = await simulate({
    games: GAMES,
    seed,
    p0: PLAYER_STRATEGY,
    preset,
    overrides,
    out: path.join(OUT_DIR, 'simulation.csv'),
  }, { writeOutput: false, recordJournal: true, printSummary: false });
  const averageHawkPlunder = result.playerStats[1].averagePlunderReceived;
  console.log(`${condition}: seed=${seed}, vpRange=${result.vpRange.toFixed(3)}, vpCV=${result.vpCV.toFixed(6)}, draws=${result.drawGames}`);
  return result.playerStats.map((stats, playerId) => ({
    condition,
    seed,
    games: GAMES,
    playerId,
    playerName: ['Player', 'Ironhold', 'Aurelia', 'Valdris', 'Verdania'][playerId],
    ...stats,
    averageHawkPlunder,
    vpRange: result.vpRange,
    vpCV: result.vpCV,
    drawGames: result.drawGames,
  }));
}

function writeCsv(file, rows) {
  return writeFile(file, `${COLUMNS.join(',')}\n${rows.map(row => COLUMNS.map(column => csv(row[column])).join(',')).join('\n')}\n`);
}

function assertSameCondition(actualRows, expectedRows, name) {
  const metrics = ['winsPct', 'averageVP', 'vpStdDev', 'averageContribution', 'averageLifestyleLevelsLost', 'averagePlunderReceived', 'averageHawkPlunder', 'vpRange', 'vpCV', 'drawGames'];
  assert.equal(actualRows.length, expectedRows.length, `${name}: player row count`);
  for (let playerId = 0; playerId < expectedRows.length; playerId++) {
    for (const metric of metrics) {
      assert.equal(actualRows[playerId][metric], expectedRows[playerId][metric], `${name}, player ${playerId}, ${metric}`);
    }
  }
}

export async function runFinalExperiments() {
  await mkdir(OUT_DIR, { recursive: true });

  const conditionRows = [];
  const baseline = new Map();
  for (const preset of ['original', 'bausme', 'v2']) {
    const rows = await runCondition({ condition: preset, seed: 42, preset });
    conditionRows.push(...rows);
    baseline.set(preset, rows);
  }
  await writeCsv(path.join(OUT_DIR, 'final_conditions.csv'), conditionRows);

  const ablationRows = [];
  const variants = createVariants();
  for (const variant of variants) {
    const rows = await runCondition({
      condition: variant.name,
      seed: 42,
      preset: variant.preset,
      overrides: configOverrides(variant),
    });
    ablationRows.push(...rows);
    if (variant.name === 'original' || variant.name === 'v2') {
      assertSameCondition(rows, baseline.get(variant.name), `ablation ${variant.name} vs condition`);
      console.log(`Verified exact match: ablation ${variant.name} equals conditions ${variant.name}`);
    }
  }
  await writeCsv(path.join(OUT_DIR, 'final_ablation.csv'), ablationRows);

  const robustnessRows = [];
  for (const seed of [123, 7]) {
    robustnessRows.push(...await runCondition({ condition: `v2-seed-${seed}`, seed, preset: 'v2' }));
  }
  await writeCsv(path.join(OUT_DIR, 'final_robustness.csv'), robustnessRows);

  console.log(`Wrote ${path.join(OUT_DIR, 'final_conditions.csv')}`);
  console.log(`Wrote ${path.join(OUT_DIR, 'final_ablation.csv')}`);
  console.log(`Wrote ${path.join(OUT_DIR, 'final_robustness.csv')}`);
  return { conditionRows, ablationRows, robustnessRows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await runFinalExperiments(); } catch (error) { console.error(error); process.exitCode = 1; }
}
