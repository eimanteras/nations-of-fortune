import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { createInitialState, processRound, computeFinalVP, TOTAL_ROUNDS, DEFAULT_CONFIG } from '../src/engine/gameLogic.js';
import { PRESETS } from '../src/engine/presets.js';
import { STRATEGIES } from '../src/engine/strategies.js';

function parseArgs(argv) {
  const args = { games: 1, seed: 1, p0: 'freerider', punisher: false, preset: 'original', overrides: {}, econPrize: null, out: 'results/simulation.csv' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--punisher') args.punisher = true;
    else if (arg === '--games') args.games = Number(argv[++i]);
    else if (arg === '--seed') args.seed = Number(argv[++i]);
    else if (arg === '--p0') args.p0 = argv[++i];
    else if (arg === '--preset') args.preset = argv[++i];
    else if (arg === '--set') {
      const assignment = argv[++i];
      const separator = assignment?.indexOf('=');
      if (!assignment || separator <= 0) throw new Error('--set requires key=JSON_VALUE');
      const key = assignment.slice(0, separator);
      if (!(key in DEFAULT_CONFIG)) throw new Error(`Unknown config key: ${key}`);
      try {
        args.overrides[key] = JSON.parse(assignment.slice(separator + 1));
      } catch {
        throw new Error(`Invalid JSON value for --set ${key}`);
      }
    }
    else if (arg === '--econ-prize') {
      args.econPrize = argv[++i]?.split(',').map(Number);
      if (!args.econPrize || args.econPrize.length !== 2 || !args.econPrize.every(Number.isFinite)) {
        throw new Error('--econ-prize requires two comma-separated numbers');
      }
    }
    else if (arg === '--out') args.out = argv[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!Number.isInteger(args.games) || args.games < 1) throw new Error('--games must be a positive integer');
  if (!Number.isInteger(args.seed) || args.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!STRATEGIES[args.p0]) throw new Error(`Unknown --p0 strategy: ${args.p0}`);
  if (!PRESETS[args.preset]) throw new Error(`Unknown --preset: ${args.preset}`);
  return args;
}

const csv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
const headers = ['game','seed','preset','punisherHawk','econPrizeFirst','econPrizeSecond','milPrize','playerId','player','strategy_profile','finalVP','lifestyleVP','reserveVP','survivalBonusVP','contributionVP','econLeadershipVP','milSupremacyVP','won','totalContribution','finalMilitary','bankruptcies','plunderReceived','militaryLostAttacking','interestEarned','lifestyleLevelsLost'];
const journalHeaders = ['date','command','games','seed','punisher','econPrize','vpRange','vpCV','filename','preset','changedKeys'];

export function getWinShares(results) {
  if (results.length === 0) return new Map();
  const winners = results.filter(result => result.totalVP === results[0].totalVP);
  return new Map(winners.map(winner => [winner.id, 1 / winners.length]));
}

export async function simulate(args = parseArgs(process.argv.slice(2)), { writeOutput = true, recordJournal = true, printSummary = true } = {}) {
  const preset = args.preset ?? 'original';
  const config = {
    ...PRESETS[preset],
    ...(args.punisher ? { punisherHawk: true } : {}),
    ...(args.econPrize ? { econPrize: args.econPrize } : {}),
    ...args.overrides,
  };
  const rows = [];
  const summaries = Array.from({ length: 5 }, () => ({ wins: 0, vp: 0, vpSquared: 0, contribution: 0, lifestyleLevelsLost: 0, plunderReceived: 0 }));
  let drawGames = 0;
  for (let game = 0; game < args.games; game++) {
    const seed = args.seed + game;
    const state = createInitialState('Player', 'Playerland', seed, config);
    state.round = 1;
    for (let round = 0; round < TOTAL_ROUNDS; round++) {
      const allocation = STRATEGIES[args.p0](state.players[0], config);
      Object.assign(state, processRound(state, allocation));
      if (state.round < TOTAL_ROUNDS) state.round++;
    }
    const results = computeFinalVP(state.players, state.history, config);
    const winShares = getWinShares(results);
    if (winShares.size > 1) drawGames++;
    const wars = state.debugLogs.flatMap(log => log.phases.military.attacks);
    for (const player of state.players) {
      const result = results.find(item => item.id === player.id);
      const plunderReceived = wars.filter(attack => attack.attacker === player.name).reduce((sum, attack) => sum + attack.plunder, 0);
      const militaryLostAttacking = wars.filter(attack => attack.attacker === player.name).reduce((sum, attack) => sum + attack.attackerAttrition, 0);
      const strategy = player.id === 0 ? args.p0 : player.profile.id;
      summaries[player.id].wins += winShares.get(player.id) ?? 0;
      summaries[player.id].vp += result.totalVP;
      summaries[player.id].vpSquared += result.totalVP ** 2;
      summaries[player.id].contribution += player.totalEconomyContribution;
      summaries[player.id].lifestyleLevelsLost += player.lifestyleLevelsLost || 0;
      summaries[player.id].plunderReceived += plunderReceived;
      rows.push([game + 1, seed, preset, config.punisherHawk, config.econPrize[0], config.econPrize[1], JSON.stringify(config.milPrize), player.id, player.name, strategy, result.totalVP, result.lifestyleVP, result.reserveVP, result.survivalBonus, result.contributionVP, result.econLeadershipVP, result.milSupremacyVP, winShares.has(player.id), player.totalEconomyContribution, player.military, player.bankruptcyCount, plunderReceived, militaryLostAttacking, player.interestEarned || 0, player.lifestyleLevelsLost || 0].map(csv).join(','));
    }
  }
  const output = path.resolve(args.out);
  if (writeOutput) {
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, `${headers.join(',')}\n${rows.join('\n')}\n`);
  }
  const meanVPs = summaries.map(stats => stats.vp / args.games);
  const meanOfMeans = meanVPs.reduce((sum, value) => sum + value, 0) / meanVPs.length;
  const vpRange = Math.max(...meanVPs) - Math.min(...meanVPs);
  const vpCV = meanOfMeans === 0 ? 0 : Math.sqrt(meanVPs.reduce((sum, value) => sum + (value - meanOfMeans) ** 2, 0) / meanVPs.length) / meanOfMeans;
  if (recordJournal) {
    await mkdir('results', { recursive: true });
    const journalPath = 'results/zurnalas.csv';
    const journalHeader = journalHeaders.join(',');
    let journalContents;
    try {
      journalContents = await readFile(journalPath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      journalContents = '';
    }
    if (!journalContents.trim()) {
      await writeFile(journalPath, `${journalHeader}\n`);
    } else {
      const lines = journalContents.trimEnd().split(/\r?\n/);
      const existingHeaders = lines[0].split(',');
      const headersMatch = existingHeaders.every((header, index) => journalHeaders[index] === header);
      if (!headersMatch) throw new Error(`Unexpected journal CSV headers in ${journalPath}`);
      if (existingHeaders.length < journalHeaders.length) {
        await writeFile(journalPath, [journalHeader, ...lines.slice(1)].join('\n') + '\n');
      }
    }
    const commandName = process.argv[1] ? path.relative(process.cwd(), process.argv[1]).replaceAll('\\', '/') : 'scripts/simulate.js';
    const changedKeys = Object.fromEntries(Object.keys(DEFAULT_CONFIG)
      .filter(key => JSON.stringify(config[key]) !== JSON.stringify(PRESETS.original[key]))
      .map(key => [key, config[key]]));
    await appendFile(journalPath, [new Date().toISOString(), `node ${commandName} ${process.argv.slice(2).join(' ')}`, args.games, args.seed, config.punisherHawk, config.econPrize.join(','), vpRange, vpCV, path.basename(output), preset, JSON.stringify(changedKeys)].map(csv).join(',') + '\n');
  }
  if (printSummary) {
    console.log(`Player summary (${args.games} game${args.games === 1 ? '' : 's'}):`);
    console.log(`Draw games: ${drawGames}`);
    for (const [id, stats] of summaries.entries()) {
      const averageVP = stats.vp / args.games;
      const vpStdDev = Math.sqrt(Math.max(0, stats.vpSquared / args.games - averageVP ** 2));
      console.log(`${id}: wins ${(stats.wins / args.games * 100).toFixed(1)}%, average VP ${averageVP.toFixed(2)}, VP SD ${vpStdDev.toFixed(2)}, average contribution ${(stats.contribution / args.games).toFixed(2)}, average lifestyle levels lost ${(stats.lifestyleLevelsLost / args.games).toFixed(2)}`);
    }
    console.log(`Condition: vpRange ${vpRange.toFixed(2)}, vpCV ${vpCV.toFixed(4)}`);
  }
  if (writeOutput && printSummary) console.log(`CSV: ${output}`);
  const playerStats = summaries.map(stats => ({ winsPct: stats.wins / args.games * 100, averageVP: stats.vp / args.games, vpStdDev: Math.sqrt(Math.max(0, stats.vpSquared / args.games - (stats.vp / args.games) ** 2)), averageContribution: stats.contribution / args.games, averageLifestyleLevelsLost: stats.lifestyleLevelsLost / args.games, averagePlunderReceived: stats.plunderReceived / args.games }));
  return { rows, summaries, playerStats, drawGames, vpRange, vpCV, output };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await simulate(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
