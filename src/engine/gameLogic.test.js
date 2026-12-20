import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computeAgentDecision, computeFinalVP, createInitialState, processRound, resolveAttack, DEFAULT_CONFIG, createMulberry32, BASE_INCOME, SURVIVAL_TAX, getUpgradeCost, getMaintenanceCost, getVpPerRound, getReserveInterest } from './gameLogic.js';
import { createInitialState as createMasterInitialState, processRound as processMasterRound, computeFinalVP as computeMasterFinalVP } from './referenceMaster.js';
import { freerider, freerider_lifestyle, cooperator, getAvailableResources } from './strategies.js';
import { getWinShares, simulate } from '../../scripts/simulate.js';
import { PRESETS } from './presets.js';

test('same seed produces identical game results', () => {
  const play = () => {
    let state = createInitialState('P', 'N', 42);
    state.round = 1;
    for (let i = 0; i < 22; i++) {
      state = processRound(state, { economy: 0, military: 0, lifestyle: 0, lifestyleAction: 'maintain' });
      if (state.round < 22) state.round++;
    }
    return { players: state.players, history: state.history, vp: computeFinalVP(state.players, state.history) };
  };
  assert.deepEqual(play(), play());
});

test('default config matches original master final VP for 20 seeded games', () => {
  const originalRandom = Math.random;
  const runMaster = seed => {
    const rng = createMulberry32(seed);
    Math.random = rng;
    try {
      let state = createMasterInitialState('P', 'N');
      state.round = 1;
      for (let i = 0; i < 22; i++) {
        state = processMasterRound(state, { economy: 2, military: 1, lifestyle: 0, lifestyleAction: 'maintain' });
        if (state.round < 22) state.round++;
      }
      return { players: state.players, history: state.history, vp: computeMasterFinalVP(state.players, state.history) };
    } finally { Math.random = originalRandom; }
  };
  const runEngine = seed => {
    let state = createInitialState('P', 'N', seed, PRESETS.original);
    state.round = 1;
    for (let i = 0; i < 22; i++) {
      state = processRound(state, { economy: 2, military: 1, lifestyle: 0, lifestyleAction: 'maintain' });
      if (state.round < 22) state.round++;
    }
    const players = state.players.map(player => { const copy = { ...player }; delete copy.lastEconomyPct; return copy; });
    const vp = computeFinalVP(state.players, state.history, DEFAULT_CONFIG);
    return { players, history: state.history, vp };
  };
  for (let seed = 42; seed < 62; seed++) {
    const original = runMaster(seed);
    const current = runEngine(seed);
    const vpByPlayer = result => result.vp.map(({ id, totalVP }) => ({ id, totalVP })).sort((a, b) => a.id - b.id);
    assert.deepEqual(vpByPlayer(current), vpByPlayer(original), `final VP mismatch at seed ${seed}`);
    const firstDifferentRound = current.history.findIndex((entry, index) => JSON.stringify(entry) !== JSON.stringify(original.history[index]));
    assert.equal(firstDifferentRound, -1, `RNG/state divergence at seed ${seed}, round index ${firstDifferentRound}`);
    assert.deepEqual(current.players, original.players, `player state mismatch at seed ${seed}`);
  }
});

test('original preset exactly matches the default config', () => {
  assert.deepEqual(PRESETS.original, DEFAULT_CONFIG);
});

test('punisher hawk targets the weakest previous economy contributor', () => {
  const state = createInitialState('P', 'N', 5, { punisherHawk: true });
  const hawk = state.players[1]; hawk.military = 10;
  state.players.forEach(p => { p.lastEconomyPct = 0.3; });
  state.players[2].lastEconomyPct = 0.1;
  state.players[3].lastEconomyPct = 0.1;
  state.players[3].totalEconomyContribution = 2;
  state.players[2].totalEconomyContribution = 5;
  const decision = computeAgentDecision(hawk, state, null, state.players, () => 0.1, { punisherHawk: true });
  assert.equal(decision.attackTarget, 3);
});

test('strategies allocate from balance after this round income and deductions', () => {
  const player = { balance: 10, lifestyleLevel: 0 };
  const available = player.balance + BASE_INCOME - SURVIVAL_TAX - getMaintenanceCost(player.lifestyleLevel);
  assert.equal(freerider(player).reserves, available);
  assert.equal(freerider_lifestyle(player).lifestyle, 2);
  const cooperative = cooperator(player);
  assert.equal(cooperative.economy + cooperative.lifestyle + cooperative.reserves, available);
  assert.equal(cooperative.economy, Math.floor(available / 2));
});


test('economic leadership prizes are configurable', () => {
  const players = [
    { id: 0, name: 'First', lifestyleVP: 0, balance: 0, neverBankrupt: false, totalEconomyContribution: 30, military: 0 },
    { id: 1, name: 'Second', lifestyleVP: 0, balance: 0, neverBankrupt: false, totalEconomyContribution: 20, military: 0 },
  ];
  const results = computeFinalVP(players, [], { econPrize: [100, 50] });
  assert.equal(results.find(player => player.id === 0).econLeadershipVP, 100);
  assert.equal(results.find(player => player.id === 1).econLeadershipVP, 50);
});

test('lifestyle costs, maintenance, and VP honor their config multipliers', () => {
  const config = { lifestyleCostMult: 2, lifestyleMaintMult: 3, lifestyleVpMult: 0.6 };
  assert.equal(getUpgradeCost(2, config), 6);
  assert.equal(getMaintenanceCost(2, config), 6);
  assert.equal(getVpPerRound(2, config), 4);
});

test('attacks at the lifestyle threshold remove one defender level, but lower ratios do not', () => {
  const defenderAtThreshold = { military: 10, balance: 0, lifestyleLevel: 3 };
  const atThreshold = resolveAttack({ military: 15, balance: 0 }, defenderAtThreshold, { attackLifestyleRatio: 1.5 });
  assert.equal(atThreshold.ratio, 1.5);
  assert.equal(atThreshold.lifestyleLevelsLost, 1);
  assert.equal(defenderAtThreshold.lifestyleLevel, 2);

  const defenderBelowThreshold = { military: 10, balance: 0, lifestyleLevel: 3 };
  const belowThreshold = resolveAttack({ military: 14.9, balance: 0 }, defenderBelowThreshold, { attackLifestyleRatio: 1.5 });
  assert.ok(belowThreshold.ratio < 1.5);
  assert.equal(belowThreshold.lifestyleLevelsLost, 0);
  assert.equal(defenderBelowThreshold.lifestyleLevel, 3);

  const state = createInitialState('P', 'N', 7, { attackLifestyleRatio: 1.5 });
  state.players[0].military = 20;
  state.players[1].military = 10;
  state.players[1].lifestyleLevel = 3;
  state.players[1].profile = { ...state.players[1].profile, economyBase: 0, militaryBase: 0, lifestyleBase: 0, attackWillingness: 0 };
  state.round = 1;
  const attacked = processRound(state, {
    economy: 0, military: 0, lifestyle: 0, lifestyleAction: 'maintain', attackTarget: 1,
  });
  const attackLog = attacked.debugLogs[0].phases.military.attacks.find(attack => attack.attacker === 'P');
  assert.equal(attackLog.lifestyleLevelsLost, 1);
});

test('reserve interest is capped and never applies to non-positive balances', () => {
  const config = { reserveInterestRate: 0.1, reserveInterestCap: 3 };
  assert.equal(getReserveInterest(100, config), 3);
  assert.equal(getReserveInterest(0, config), 0);
  assert.equal(getReserveInterest(-10, config), 0);

  const state = createInitialState('P', 'N', 12, config);
  state.players[0].balance = 100;
  state.round = 1;
  const next = processRound(state, { economy: 0, military: 0, lifestyle: 0, lifestyleAction: 'maintain' });
  assert.equal(next.players[0].interestEarned, 3);
  assert.equal(next.debugLogs.at(-1).phases.interest[0].interestEarned, 3);
});

test('tied top scorers each receive an equal fractional win share', () => {
  assert.deepEqual(getWinShares([
    { id: 0, totalVP: 50 },
    { id: 1, totalVP: 50 },
    { id: 2, totalVP: 20 },
  ]), new Map([[0, 0.5], [1, 0.5]]));
});

test('strategies allocate nothing when post-income resources are non-positive', () => {
  const player = { balance: 0, lifestyleLevel: 5 };
  assert.equal(getAvailableResources(player), 0);
  for (const strategy of [freerider, freerider_lifestyle, cooperator]) {
    assert.deepEqual(strategy(player), { economy: 0, military: 0, lifestyle: 0, reserves: 0, attackTarget: null, lifestyleAction: 'maintain' });
  }
  player.balance = -1;
  assert.ok(getAvailableResources(player) < 0);
  for (const strategy of [freerider, freerider_lifestyle, cooperator]) assert.deepEqual(strategy(player).reserves, 0);
});

test('simulation overwrites an existing output CSV and creates its output directory', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'nations-sim-'));
  const existingOutput = path.join(tempDir, 'existing.csv');
  const nestedOutput = path.join(tempDir, 'new', 'nested', 'games.csv');
  const args = { games: 1, seed: 3, p0: 'freerider', punisher: false, econPrize: [20, 10] };
  try {
    await writeFile(existingOutput, 'stale,data\nold,row\n');
    await simulate({ ...args, out: existingOutput }, { recordJournal: false });
    const contents = await readFile(existingOutput, 'utf8');
    assert.equal(contents.trim().split(/\r?\n/).length, 6);
    assert.ok(contents.startsWith('game,seed,preset,punisherHawk,econPrizeFirst,econPrizeSecond,milPrize,'));
    assert.ok(!contents.includes('stale,data'));
    await simulate({ ...args, out: nestedOutput }, { recordJournal: false });
    assert.equal((await readFile(nestedOutput, 'utf8')).trim().split(/\r?\n/).length, 6);
  } finally { await rm(tempDir, { recursive: true, force: true }); }
});
