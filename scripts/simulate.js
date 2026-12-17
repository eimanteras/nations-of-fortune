import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { createInitialState, processRound, computeFinalVP, TOTAL_ROUNDS, DEFAULT_CONFIG } from '../src/engine/gameLogic.js';
import { STRATEGIES } from '../src/engine/strategies.js';

function parseArgs(argv) {
  const args = { games: 1, seed: 1, p0: 'freerider', punisher: false, econPrize: [...DEFAULT_CONFIG.econPrize], vpPerContribution: 0, out: 'results/simulation.csv' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--punisher') args.punisher = true;
    else if (arg === '--games') args.games = Number(argv[++i]);
    else if (arg === '--seed') args.seed = Number(argv[++i]);
    else if (arg === '--p0') args.p0 = argv[++i];
    else if (arg === '--vp-per-contribution') args.vpPerContribution = Number(argv[++i]);
    else if (arg === '--out') args.out = argv[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!Number.isInteger(args.games) || args.games < 1) throw new Error('--games must be a positive integer');
  if (!Number.isInteger(args.seed) || args.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!STRATEGIES[args.p0]) throw new Error(`Unknown --p0 strategy: ${args.p0}`);
  if (!Number.isFinite(args.vpPerContribution)) throw new Error('--vp-per-contribution must be a number');
  return args;
}

const csv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
const headers = ['game','seed','punisherHawk','econPrizeFirst','econPrizeSecond','vpPerContribution','playerId','player','strategy_profile','finalVP','lifestyleVP','reserveVP','survivalBonusVP','econLeadershipVP','milSupremacyVP','contributionBonusVP','won','totalContribution','finalMilitary','bankruptcies','plunderReceived','militaryLostAttacking'];

export async function simulate(args = parseArgs(process.argv.slice(2))) {
  const config = { punisherHawk: args.punisher, econPrize: args.econPrize, vpPerContribution: args.vpPerContribution };
  const rows = [];
  const summaries = Array.from({ length: 5 }, () => ({ wins: 0, vp: 0, contribution: 0 }));
  for (let game = 0; game < args.games; game++) {
    const seed = args.seed + game;
    const state = createInitialState('Player', 'Playerland', seed, config);
    state.round = 1;
    for (let round = 0; round < TOTAL_ROUNDS; round++) {
      const allocation = STRATEGIES[args.p0](state.players[0]);
      Object.assign(state, processRound(state, allocation));
      if (state.round < TOTAL_ROUNDS) state.round++;
    }
    const results = computeFinalVP(state.players, state.history, config);
    const winner = results[0]?.id;
    const wars = state.debugLogs.flatMap(log => log.phases.military.attacks);
    for (const player of state.players) {
      const result = results.find(item => item.id === player.id);
      const plunderReceived = wars.filter(attack => attack.attacker === player.name).reduce((sum, attack) => sum + attack.plunder, 0);
      const militaryLostAttacking = wars.filter(attack => attack.attacker === player.name).reduce((sum, attack) => sum + attack.attackerAttrition, 0);
      const strategy = player.id === 0 ? args.p0 : player.profile.id;
      summaries[player.id].wins += player.id === winner ? 1 : 0;
      summaries[player.id].vp += result.totalVP;
      summaries[player.id].contribution += player.totalEconomyContribution;
      rows.push([game + 1, seed, config.punisherHawk, config.econPrize[0], config.econPrize[1], config.vpPerContribution, player.id, player.name, strategy, result.totalVP, result.lifestyleVP, result.reserveVP, result.survivalBonus, result.econLeadershipVP, result.milSupremacyVP, result.contributionBonusVP, player.id === winner, player.totalEconomyContribution, player.military, player.bankruptcyCount, plunderReceived, militaryLostAttacking].map(csv).join(','));
    }
  }
  const output = path.resolve(args.out);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, `${headers.join(',')}\n${rows.join('\n')}\n`);
  await mkdir('results', { recursive: true });
  await appendFile('results/zurnalas.csv', [new Date().toISOString(), `node scripts/simulate.js ${process.argv.slice(2).join(' ')}`, JSON.stringify(config), args.seed, path.basename(output)].map(csv).join(',') + '\n');
  console.log(`Player summary (${args.games} game${args.games === 1 ? '' : 's'}):`);
  for (const [id, stats] of summaries.entries()) console.log(`${id}: wins ${(stats.wins / args.games * 100).toFixed(1)}%, average VP ${(stats.vp / args.games).toFixed(2)}, average contribution ${(stats.contribution / args.games).toFixed(2)}`);
  console.log(`CSV: ${output}`);
  return { rows, summaries, output };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await simulate(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
