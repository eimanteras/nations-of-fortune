import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG } from '../src/engine/gameLogic.js';
import { PRESETS } from '../src/engine/presets.js';
import { STRATEGIES } from '../src/engine/strategies.js';
import { simulate } from './simulate.js';

const GROUPS = {
  A: ['lifestyleCostMult', 'lifestyleMaintMult', 'lifestyleVpMult'],
  B: ['econPrize', 'milPrize'],
  C: ['vpPerContribution'],
  D: ['reserveInterestRate', 'reserveInterestCap'],
  E: ['attackLifestyleRatio'],
};

function parseArgs(argv) {
  const args = { games: 100, seed: 1, p0: 'freerider' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--games') args.games = Number(argv[++i]);
    else if (arg === '--seed') args.seed = Number(argv[++i]);
    else if (arg === '--p0') args.p0 = argv[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!Number.isInteger(args.games) || args.games < 1) throw new Error('--games must be a positive integer');
  if (!Number.isInteger(args.seed) || args.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!STRATEGIES[args.p0]) throw new Error(`Unknown --p0 strategy: ${args.p0}`);
  return args;
}

export function createVariants() {
  const variants = [
    { name: 'original', preset: 'original', config: PRESETS.original },
    { name: 'v2', preset: 'v2', config: PRESETS.v2 },
  ];
  for (const [group, keys] of Object.entries(GROUPS)) {
    variants.push({
      name: `original+${group}`,
      preset: 'original',
      config: { ...PRESETS.original, ...Object.fromEntries(keys.map(key => [key, PRESETS.v2[key]])) },
    });
  }
  for (const [group, keys] of Object.entries(GROUPS)) {
    variants.push({
      name: `v2-${group}`,
      preset: 'v2',
      config: { ...PRESETS.v2, ...Object.fromEntries(keys.map(key => [key, PRESETS.original[key]])) },
    });
  }
  return variants;
}

const csv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

export async function ablation(args = parseArgs(process.argv.slice(2))) {
  const playerColumns = Array.from({ length: 5 }, (_, id) => [`player${id}WinsPct`, `player${id}AverageVP`]).flat();
  const headers = ['variant', ...playerColumns, 'vpCV'];
  const rows = [];

  for (const variant of createVariants()) {
    const overrides = Object.fromEntries(Object.keys(DEFAULT_CONFIG)
      .filter(key => JSON.stringify(variant.config[key]) !== JSON.stringify(PRESETS[variant.preset][key]))
      .map(key => [key, variant.config[key]]));
    const result = await simulate({
      ...args,
      preset: variant.preset,
      overrides,
      out: 'results/ablation.csv',
    }, { writeOutput: false, recordJournal: false, printSummary: false });
    rows.push([
      variant.name,
      ...result.playerStats.flatMap(player => [player.winsPct, player.averageVP]),
      result.vpCV,
    ]);
  }

  await mkdir('results', { recursive: true });
  await writeFile('results/ablation.csv', `${headers.join(',')}\n${rows.map(row => row.map(csv).join(',')).join('\n')}\n`);
  console.log('Ablation results:');
  console.log(headers.join('\t'));
  for (const row of rows) console.log(row.map(value => typeof value === 'number' ? value.toFixed(2) : value).join('\t'));
  console.log('CSV: results/ablation.csv');
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await ablation(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
