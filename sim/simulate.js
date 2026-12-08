import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import path from 'node:path';
import {
  BASE_INCOME,
  BALANCE_PRESETS,
  SURVIVAL_TAX,
  TOTAL_ROUNDS,
  computeFinalVP,
  createInitialState,
  getBalance,
  getMaintenanceCost,
  getUpgradeCost,
  processRound,
  setRandom,
  setBalance,
} from '../src/gameLogic.js';

const STRATEGIES = ['spender', 'builder', 'freerider', 'hawk', 'banker'];
const PLAYER_ZERO_STRATEGIES = ['freerider', 'freerider_lifestyle', 'cooperator_lifestyle'];
const LIFESTYLE_OPTIONS = { maxLifestyle: 5, safetyBuffer: 0 };
const CSV_COLUMNS = [
  'label',
  'game',
  'seed',
  'player',
  'strategy',
  'rank',
  'totalVP',
  'lifestyleVP',
  'reserveVP',
  'contributionVP',
  'survivalBonus',
  'econLeadershipVP',
  'milSupremacyVP',
  'econBonusVP',
  'milBonusVP',
  'bankruptcyCount',
  'attackCount',
  'timesAttacked',
  'lifestyleLevelsLostToAttacks',
  'totalPlunder',
  'totalPlunderLost',
  'totalEconomyContribution',
  'interestEarned',
  'finalBalance',
  'finalMilitary',
  'isWinner',
  'crashes',
  'averagePoolTotal',
];
const EXPERIMENT_LOG_COLUMNS = [
  'date',
  'label',
  'gitCommit',
  'changedParams',
  'preset',
  'p0Policy',
  'games',
  'seed',
  'winRateHawk',
  'winRateSpender',
  'winRateBanker',
  'winRateBuilder',
  'winRateP0',
  'balanceScore',
  'avgCrashes',
  'avgBankruptcies',
  'avgPoolTotal',
];

function parseArguments(args) {
  const options = {
    games: 1000,
    seed: 42,
    label: 'baseline',
    out: null,
    p0: 'freerider',
    p0Contrib: 0.3,
    preset: 'original',
    sets: [],
  };
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (!['--games', '--seed', '--label', '--out', '--p0', '--p0-contrib', '--preset', '--set'].includes(option)) {
      throw new Error(`Unknown option: ${option}`);
    }

    const value = args[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Missing value for ${option}`);
    }
    i++;

    if (option === '--games') {
      options.games = Number(value);
      if (!Number.isInteger(options.games) || options.games < 1) {
        throw new Error('--games must be a positive whole number');
      }
    } else if (option === '--seed') {
      options.seed = Number(value);
      if (!Number.isSafeInteger(options.seed)) {
        throw new Error('--seed must be a whole number');
      }
    } else if (option === '--label') {
      options.label = value;
    } else if (option === '--out') {
      options.out = value;
    } else if (option === '--preset') {
      options.preset = value;
      if (!Object.prototype.hasOwnProperty.call(BALANCE_PRESETS, value)) {
        throw new Error(`--preset must be one of: ${Object.keys(BALANCE_PRESETS).join(', ')}`);
      }
    } else if (option === '--set') {
      options.sets.push(value);
    } else if (option === '--p0') {
      if (!PLAYER_ZERO_STRATEGIES.includes(value)) {
        throw new Error(`--p0 must be one of: ${PLAYER_ZERO_STRATEGIES.join(', ')}`);
      }
      options.p0 = value;
    } else if (option === '--p0-contrib') {
      options.p0Contrib = Number(value);
      if (!Number.isFinite(options.p0Contrib) || options.p0Contrib < 0 || options.p0Contrib > 1) {
        throw new Error('--p0-contrib must be a number from 0 to 1');
      }
    }
  }

  if (!options.out) options.out = path.join('results', `${options.label}.csv`);
  return options;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function freeRiderPolicy() {
  return {
    economy: 0,
    military: 0,
    lifestyle: 0,
    lifestyleAction: 'maintain',
    attackTarget: null,
  };
}

function planLifestyle(player, { maxLifestyle, safetyBuffer }) {
  const available = player.balance + BASE_INCOME - SURVIVAL_TAX
    - getMaintenanceCost(player.lifestyleLevel);
  const nextLevelCost = getUpgradeCost(player.lifestyleLevel + 1);
  const canUpgrade = player.lifestyleLevel < maxLifestyle
    && available >= nextLevelCost + safetyBuffer;
  return {
    available,
    lifestyle: canUpgrade ? nextLevelCost : 0,
    lifestyleAction: canUpgrade ? 'upgrade' : 'maintain',
  };
}

function freeRiderLifestylePolicy(player, options = LIFESTYLE_OPTIONS) {
  const lifestylePlan = planLifestyle(player, options);

  return {
    economy: 0,
    military: 0,
    lifestyle: lifestylePlan.lifestyle,
    lifestyleAction: lifestylePlan.lifestyleAction,
    attackTarget: null,
  };
}

function cooperatorLifestylePolicy(player, contribShare, options = LIFESTYLE_OPTIONS) {
  const lifestylePlan = planLifestyle(player, options);
  const availableAfterLifestyle = Math.max(
    0,
    lifestylePlan.available - lifestylePlan.lifestyle - options.safetyBuffer,
  );

  return {
    economy: Math.floor(availableAfterLifestyle * contribShare),
    military: 0,
    lifestyle: lifestylePlan.lifestyle,
    lifestyleAction: lifestylePlan.lifestyleAction,
    attackTarget: null,
  };
}

function playerZeroStrategyName(options) {
  if (options.p0 === 'cooperator_lifestyle') {
    // Reuse the legacy label so a zero-share run has an identical CSV.
    return options.p0Contrib === 0
      ? 'freerider_lifestyle'
      : `cooperator_lifestyle_${options.p0Contrib}`;
  }
  return options.p0;
}

function strategyFor(player, options) {
  return player.id === 0 ? playerZeroStrategyName(options) : player.profile.id;
}

function csvValue(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function getGitCommit() {
  const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  if (commit.error) throw commit.error;
  if (commit.status !== 0) throw new Error(`Could not read the current Git commit: ${commit.stderr}`);

  const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], {
    encoding: 'utf8',
  });
  if (status.error) throw status.error;
  if (status.status !== 0) throw new Error(`Could not read Git status: ${status.stderr}`);
  const hasCodeChanges = status.stdout.split(/\r?\n/).some(line => {
    if (!line) return false;
    const file = line.slice(3).split(' -> ').pop().replace(/\\/g, '/');
    return /\.(?:[cm]?js|jsx|tsx?|py|css|html)$/i.test(file)
      || ['package.json', 'package-lock.json'].includes(path.posix.basename(file));
  });
  return `${commit.stdout.trim()}${hasCodeChanges ? '-dirty' : ''}`;
}

function getChangedParams(balance) {
  return Object.keys(BALANCE_PRESETS.original)
    .filter(key => JSON.stringify(balance[key]) !== JSON.stringify(BALANCE_PRESETS.original[key]))
    .map(key => `${key}=${JSON.stringify(balance[key])}`)
    .join(';');
}

async function appendExperimentLog(options, balance, summary, gameMetrics) {
  const logPath = path.resolve('results', 'zurnalas.csv');
  await mkdir(path.dirname(logPath), { recursive: true });

  let logExists = true;
  let currentContents = '';
  try {
    currentContents = await readFile(logPath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    logExists = false;
  }
  const header = EXPERIMENT_LOG_COLUMNS.join(',');
  if (logExists && currentContents && currentContents.trimEnd().split(/\r?\n/, 1)[0] !== header) {
    throw new Error(`Experiment log has an unexpected header: ${logPath}`);
  }

  const rates = new Map([...summary].map(([strategy, stats]) => [
    strategy,
    stats.players ? (stats.wins / options.games) * 100 : 0,
  ]));
  const winRates = [...rates.values()];
  const playerCount = [...summary.values()].reduce((total, stats) => total + stats.players, 0);
  const totalBankruptcies = [...summary.values()].reduce((total, stats) => (
    total + stats.bankruptcies
  ), 0);
  const row = {
    date: new Date().toISOString(),
    label: options.label,
    gitCommit: getGitCommit(),
    changedParams: getChangedParams(balance),
    preset: options.preset,
    p0Policy: options.p0 === 'cooperator_lifestyle'
      ? `${options.p0}_${options.p0Contrib}`
      : options.p0,
    games: options.games,
    seed: options.seed,
    winRateHawk: rates.get('hawk') ?? '',
    winRateSpender: rates.get('spender') ?? '',
    winRateBanker: rates.get('banker') ?? '',
    winRateBuilder: rates.get('builder') ?? '',
    winRateP0: rates.get(playerZeroStrategyName(options)) ?? '',
    balanceScore: winRates.length ? 100 - (Math.max(...winRates) - Math.min(...winRates)) : 0,
    avgCrashes: gameMetrics.crashes / options.games,
    avgBankruptcies: playerCount ? totalBankruptcies / playerCount : 0,
    avgPoolTotal: gameMetrics.poolTotal / options.games,
  };
  const line = EXPERIMENT_LOG_COLUMNS.map(column => csvValue(row[column])).join(',');
  await appendFile(logPath, `${logExists && currentContents ? '' : `${header}\n`}${line}\n`, 'utf8');
}

function simulateGame(gameIndex, baseSeed, options) {
  const seed = baseSeed + gameIndex;
  setRandom(mulberry32(seed));

  const stateAtStart = createInitialState('FreeRider', 'FreeRider');
  stateAtStart.round = 1;
  let state = stateAtStart;

  for (let round = 1; round <= TOTAL_ROUNDS; round++) {
    let policy;
    if (options.p0 === 'freerider_lifestyle') {
      policy = freeRiderLifestylePolicy(state.players[0]);
    } else if (options.p0 === 'cooperator_lifestyle') {
      policy = cooperatorLifestylePolicy(state.players[0], options.p0Contrib);
    } else {
      policy = freeRiderPolicy(state.players[0]);
    }
    state = processRound(state, policy);
    if (round < TOTAL_ROUNDS) state.round++;
  }

  const scores = computeFinalVP(state.players);
  const winnerVP = scores[0].totalVP;
  const winnerIds = new Set(
    scores.filter(score => score.totalVP === winnerVP).map(score => score.id),
  );
  const rankByPlayerId = new Map();
  let rank = 0;
  let previousVP;
  scores.forEach((score, index) => {
    if (score.totalVP !== previousVP) rank = index + 1;
    rankByPlayerId.set(score.id, rank);
    previousVP = score.totalVP;
  });

  const crashes = state.history.filter(entry => entry.crashed).length;
  const averagePoolTotal = state.history.reduce((sum, entry) => sum + entry.poolTotal, 0)
    / state.history.length;
  const playersById = new Map(state.players.map(player => [player.id, player]));
  const combatByPlayerId = new Map(state.players.map(player => [player.id, {
    attackCount: 0,
    timesAttacked: 0,
    lifestyleLevelsLostToAttacks: 0,
    totalPlunder: 0,
    totalPlunderLost: 0,
  }]));
  const playerIdByName = new Map(state.players.map(player => [player.name, player.id]));
  const plunderDestruction = getBalance().PLUNDER_DESTRUCTION;
  for (const log of state.debugLogs) {
    for (const attack of log.phases.military.attacks) {
      const attackerId = playerIdByName.get(attack.attacker);
      if (attackerId === undefined) continue;
      const combat = combatByPlayerId.get(attackerId);
      combat.attackCount++;
      combat.totalPlunder += attack.plunder;
      const defenderId = playerIdByName.get(attack.defender);
      if (defenderId !== undefined) {
        const defenderCombat = combatByPlayerId.get(defenderId);
        defenderCombat.timesAttacked++;
        defenderCombat.lifestyleLevelsLostToAttacks += attack.lifestyleLevelsLost;
        if (attack.plunder > 0) {
          defenderCombat.totalPlunderLost += attack.plunder / (1 - plunderDestruction);
        }
      }
    }
  }
  const interestByPlayerId = new Map(state.players.map(player => [player.id, 0]));
  for (const log of state.debugLogs) {
    for (const playerInterest of log.phases.reserveInterest.players) {
      interestByPlayerId.set(
        playerInterest.id,
        interestByPlayerId.get(playerInterest.id) + playerInterest.interestEarned,
      );
    }
  }

  return {
    seed,
    scores,
    playersById,
    winnerIds,
    rankByPlayerId,
    combatByPlayerId,
    interestByPlayerId,
    crashes,
    averagePoolTotal,
  };
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  let balance = setBalance(options.preset);
  for (const assignment of options.sets) {
    const separator = assignment.indexOf('=');
    if (separator <= 0 || separator === assignment.length - 1) {
      throw new Error('--set must use KEY=VALUE format');
    }
    const key = assignment.slice(0, separator);
    const rawValue = assignment.slice(separator + 1);
    if (!Object.prototype.hasOwnProperty.call(balance, key)) {
      throw new Error(`Unknown balance setting: ${key}`);
    }
    let value;
    try {
      value = JSON.parse(rawValue);
    } catch {
      value = rawValue;
    }
    balance[key] = value;
  }
  if (options.sets.length > 0) balance = setBalance(balance);
  const paramsPath = path.resolve('results', `${options.label}.params.json`);
  await mkdir(path.dirname(paramsPath), { recursive: true });
  await writeFile(paramsPath, `${JSON.stringify(balance, null, 2)}\n`, 'utf8');
  console.log('Balance values:');
  console.log(JSON.stringify(balance, null, 2));
  console.log(`Balance values written to ${paramsPath}`);

  const strategies = [
    ...STRATEGIES.slice(0, 2),
    playerZeroStrategyName(options),
    ...STRATEGIES.slice(3),
  ];
  const summary = new Map(strategies.map(strategy => [strategy, {
    wins: 0,
    totalVP: 0,
    totalRank: 0,
    bankruptcies: 0,
    lifestyleLevelsLostToAttacks: 0,
    interestEarned: 0,
    players: 0,
  }]));
  const rows = [CSV_COLUMNS.join(',')];
  let tiedGames = 0;
  let tiedWinnerCount = 0;
  const gameMetrics = { crashes: 0, poolTotal: 0 };

  for (let gameIndex = 0; gameIndex < options.games; gameIndex++) {
    const result = simulateGame(gameIndex, options.seed, options);
    gameMetrics.crashes += result.crashes;
    gameMetrics.poolTotal += result.averagePoolTotal;
    if (result.winnerIds.size > 1) {
      tiedGames++;
      tiedWinnerCount += result.winnerIds.size;
    }

    for (const score of result.scores) {
      const player = result.playersById.get(score.id);
      const strategy = strategyFor(player, options);
      const combat = result.combatByPlayerId.get(player.id);
      const stats = summary.get(strategy);
      const playerRank = result.rankByPlayerId.get(player.id);
      stats.wins += result.winnerIds.has(player.id) ? 1 : 0;
      stats.totalVP += score.totalVP;
      stats.totalRank += playerRank;
      stats.bankruptcies += player.bankruptcyCount;
      stats.lifestyleLevelsLostToAttacks += combat.lifestyleLevelsLostToAttacks;
      stats.interestEarned += result.interestByPlayerId.get(player.id);
      stats.players++;

      const row = {
        label: options.label,
        game: gameIndex + 1,
        seed: result.seed,
        player: player.name,
        strategy,
        rank: playerRank,
        totalVP: score.totalVP,
        lifestyleVP: score.lifestyleVP,
        reserveVP: score.reserveVP,
        contributionVP: score.contributionVP,
        survivalBonus: score.survivalBonus,
        econLeadershipVP: score.econLeadershipVP,
        milSupremacyVP: score.milSupremacyVP,
        econBonusVP: score.econBonusVP,
        milBonusVP: score.milBonusVP,
        bankruptcyCount: player.bankruptcyCount,
        attackCount: combat.attackCount,
        timesAttacked: combat.timesAttacked,
        lifestyleLevelsLostToAttacks: combat.lifestyleLevelsLostToAttacks,
        totalPlunder: combat.totalPlunder.toFixed(2),
        totalPlunderLost: combat.totalPlunderLost.toFixed(2),
        totalEconomyContribution: score.totalEconomyContribution,
        interestEarned: result.interestByPlayerId.get(player.id).toFixed(2),
        finalBalance: player.balance,
        finalMilitary: score.military,
        isWinner: result.winnerIds.has(player.id),
        crashes: result.crashes,
        averagePoolTotal: result.averagePoolTotal.toFixed(2),
      };
      rows.push(CSV_COLUMNS.map(column => csvValue(row[column])).join(','));
    }
  }

  const outputPath = path.resolve(options.out);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${rows.join('\n')}\n`, 'utf8');
  await appendExperimentLog(options, balance, summary, gameMetrics);

  const summaryRows = strategies.map(strategy => {
    const stats = summary.get(strategy);
    return {
      Strategy: strategy,
      'Win rate %': ((stats.wins / options.games) * 100).toFixed(2),
      'Average VP': (stats.totalVP / stats.players).toFixed(2),
      'Average rank': (stats.totalRank / stats.players).toFixed(2),
      'Average bankruptcies': (stats.bankruptcies / stats.players).toFixed(2),
      'Average lifestyle levels lost to attacks': (
        stats.lifestyleLevelsLostToAttacks / stats.players
      ).toFixed(2),
      'Average interest earned': (stats.interestEarned / stats.players).toFixed(2),
    };
  });

  console.log(`Simulated ${options.games} games with base seed ${options.seed}.`);
  console.log(`CSV written to ${outputPath}`);
  console.table(summaryRows);
  console.log(`Games with tied winners: ${tiedGames} (${tiedWinnerCount} tied winner entries).`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
