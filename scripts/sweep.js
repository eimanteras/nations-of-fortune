import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG } from '../src/engine/gameLogic.js';
import { STRATEGIES } from '../src/engine/strategies.js';
import { simulate } from './simulate.js';

function parseArgs(argv) {
  const args = { games: 100, seed: 1, punisher: false, p0: 'freerider', prizes: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--sweep-econ') args.prizes = argv[++i]?.split(',').map(Number);
    else if (arg === '--games') args.games = Number(argv[++i]);
    else if (arg === '--seed') args.seed = Number(argv[++i]);
    else if (arg === '--punisher') args.punisher = true;
    else if (arg === '--p0') args.p0 = argv[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!args.prizes?.length || !args.prizes.every(Number.isInteger)) throw new Error('--sweep-econ requires comma-separated integer prizes');
  if (!Number.isInteger(args.games) || args.games < 1) throw new Error('--games must be a positive integer');
  if (!Number.isInteger(args.seed) || args.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!STRATEGIES[args.p0]) throw new Error(`Unknown --p0 strategy: ${args.p0}`);
  return args;
}

const csv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

export async function sweep(args = parseArgs(process.argv.slice(2))) {
  const rows = [];
  const header = ['econPrize', 'player0WinsPct', 'player1WinsPct', 'player2WinsPct', 'player3WinsPct', 'player4WinsPct', 'vpRange', 'vpCV'];
  for (const prize of args.prizes) {
    const result = await simulate({
      games: args.games,
      seed: args.seed,
      p0: args.p0,
      punisher: args.punisher,
      econPrize: [prize, DEFAULT_CONFIG.econPrize[1]],
      out: 'results/sweep_econ.csv',
    }, { writeOutput: false, recordJournal: true });
    rows.push([prize, ...result.playerStats.map(player => player.winsPct), result.vpRange, result.vpCV]);
  }
  await mkdir('results', { recursive: true });
  await writeFile('results/sweep_econ.csv', `${header.join(',')}\n${rows.map(row => row.map(csv).join(',')).join('\n')}\n`);
  console.log('\nEconomic prize sweep:');
  console.log(header.join('\t'));
  for (const row of rows) console.log(row.map(value => typeof value === 'number' ? value.toFixed(2) : value).join('\t'));
  console.log('CSV: results/sweep_econ.csv');
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await sweep(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
