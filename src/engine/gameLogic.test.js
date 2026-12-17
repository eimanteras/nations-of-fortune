import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computeAgentDecision, computeFinalVP, createInitialState, processRound, DEFAULT_CONFIG, createMulberry32, BASE_INCOME, SURVIVAL_TAX, getMaintenanceCost } from './gameLogic.js';
import { createInitialState as createMasterInitialState, processRound as processMasterRound, computeFinalVP as computeMasterFinalVP } from './referenceMaster.js';
import { freerider, freerider_lifestyle, cooperator, getAvailableResources } from './strategies.js';
import { simulate } from '../../scripts/simulate.js';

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

test('default config matches the original master branch game logic with matching Mulberry32 draws', () => {
  const originalRandom = Math.random;
  const runMaster = () => {
    const rng = createMulberry32(42);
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
  const runEngine = () => {
    let state = createInitialState('P', 'N', 42, DEFAULT_CONFIG);
    state.round = 1;
    for (let i = 0; i < 22; i++) {
      state = processRound(state, { economy: 2, military: 1, lifestyle: 0, lifestyleAction: 'maintain' });
      if (state.round < 22) state.round++;
    }
    const players = state.players.map(player => { const copy = { ...player }; delete copy.lastEconomyPct; return copy; });
    const vp = computeFinalVP(state.players, state.history, DEFAULT_CONFIG);
    return { players, history: state.history, vp };
  };
  assert.deepEqual(runEngine(), runMaster());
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
    assert.ok(contents.startsWith('game,seed,punisherHawk,econPrizeFirst,econPrizeSecond,'));
    assert.ok(!contents.includes('stale,data'));
    await simulate({ ...args, out: nestedOutput }, { recordJournal: false });
    assert.equal((await readFile(nestedOutput, 'utf8')).trim().split(/\r?\n/).length, 6);
  } finally { await rm(tempDir, { recursive: true, force: true }); }
});
