export function createMulberry32(seed = 1) {
  let state = seed >>> 0;
  const rng = () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Object.defineProperty(rng, 'state', { get: () => state });
  return rng;
}
function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }
export const GROUP_SIZE = 5;
export const TOTAL_ROUNDS = 22;
export const BASE_INCOME = 10;
export const SURVIVAL_TAX = 3;
export const OPTIMAL_INVESTMENT_LOW = 15;
export const OPTIMAL_INVESTMENT_HIGH = 25;
export const MULTIPLIER_START = 2.5;
export const MULTIPLIER_FLOOR = 1.0;
export const MULTIPLIER_STABLE_CAP = 3.0;
export const MILITARY_DECAY_RATE = 0.25;
export const PLUNDER_DESTRUCTION = 0.30;
export const BANKRUPTCY_BAILOUT = 5;
export const BANKRUPTCY_LIFESTYLE_PENALTY = 0.50;
export const BANKRUPTCY_MILITARY_PENALTY = 0.50;
export const BANKRUPTCY_EFFICIENCY_PENALTY = 0.75;
export const BANKRUPTCY_PENALTY_DURATION = 3;
export const LIFESTYLE_VP_MULTIPLIER = 3;
export const SURVIVAL_BONUS_VP = 10;
export const ECONOMIC_LEADERSHIP_VP = [20, 10];
export const DEFAULT_CONFIG = {
  punisherHawk: false,
  lifestyleCostMult: 1,
  lifestyleMaintMult: 1,
  lifestyleVpMult: 1,
  econPrize: [...ECONOMIC_LEADERSHIP_VP],
  milPrize: [20, 10],
  vpPerContribution: 0,
  reserveInterestRate: 0,
  reserveInterestCap: 5,
  attackLifestyleRatio: 0,
};
export const MILITARY_SUPREMACY_VP = [20, 10];
const TIMER_DURATION = 45;

// ─── Lifestyle Data ─────────────────────────────────────────────────────────
export const LIFESTYLE_LEVELS = [
  { level: 0, upgradeCost: 0, maintenance: 0, vpPerRound: 0 },
  { level: 1, upgradeCost: 2, maintenance: 1, vpPerRound: 3 },
  { level: 2, upgradeCost: 3, maintenance: 2, vpPerRound: 6 },
  { level: 3, upgradeCost: 4, maintenance: 3, vpPerRound: 9 },
  { level: 4, upgradeCost: 5, maintenance: 5, vpPerRound: 12 },
  { level: 5, upgradeCost: 7, maintenance: 7, vpPerRound: 15 },
];

export function getUpgradeCost(level, config = DEFAULT_CONFIG) {
  if (level < 0 || level > 5) return Infinity;
  return Math.ceil(LIFESTYLE_LEVELS[level].upgradeCost * (config.lifestyleCostMult ?? DEFAULT_CONFIG.lifestyleCostMult));
}
export function getMaintenanceCost(level, config = DEFAULT_CONFIG) {
  return Math.ceil((LIFESTYLE_LEVELS[level]?.maintenance ?? 0) * (config.lifestyleMaintMult ?? DEFAULT_CONFIG.lifestyleMaintMult));
}
export function getDowngradeRefund(currentLevel, targetLevel, config = DEFAULT_CONFIG) {
  if (targetLevel >= currentLevel) return 0;
  const diff = getUpgradeCost(currentLevel, config) - getUpgradeCost(targetLevel, config);
  return Math.floor(diff * 0.5);
}
export function getVpPerRound(level, config = DEFAULT_CONFIG) {
  return Math.round((LIFESTYLE_LEVELS[level]?.vpPerRound ?? 0) * (config.lifestyleVpMult ?? DEFAULT_CONFIG.lifestyleVpMult));
}
export function getReserveInterest(balance, config = DEFAULT_CONFIG) {
  if (balance <= 0) return 0;
  return Math.min(balance * (config.reserveInterestRate ?? DEFAULT_CONFIG.reserveInterestRate), config.reserveInterestCap ?? DEFAULT_CONFIG.reserveInterestCap);
}

// ─── Sentiment ──────────────────────────────────────────────────────────────
export function getSentiment(multiplier) {
  if (multiplier <= 1.3) return 'Depression';
  if (multiplier <= 1.7) return 'Recession';
  if (multiplier <= 2.3) return 'Stable Growth';
  if (multiplier <= 2.8) return 'Boom';
  return 'Overheating';
}
export const SENTIMENT_COLORS = {
  Depression: '#ef4444',
  Recession: '#f97316',
  'Stable Growth': '#22c55e',
  Boom: '#3b82f6',
  Overheating: '#a855f7',
};

// ─── Economic Engine ─────────────────────────────────────────────────────────
export function updateMultiplier(currentMultiplier, aggregateInvestment, instability, roundNumber, crashThreshold, rng = createMulberry32(1)) {
  if (roundNumber <= 2) return { multiplier: 2.5, instability: 0, crashed: false };
  if (roundNumber === 3) return { multiplier: 1.0, instability: 0, crashed: true };
  if (roundNumber === 4) return { multiplier: 1.2, instability: 0, crashed: false };
  if (roundNumber === 5) return { multiplier: 2.0, instability: 0, crashed: false };

  let newMultiplier = currentMultiplier;
  let newInstability = instability;
  let crashed = false;
  const randomShock = (rng() - 0.5) * 0.30;

  if (aggregateInvestment < OPTIMAL_INVESTMENT_LOW) {
    const deficit = (OPTIMAL_INVESTMENT_LOW - aggregateInvestment) / OPTIMAL_INVESTMENT_LOW;
    newMultiplier -= 0.15 * deficit;
  } else if (aggregateInvestment <= OPTIMAL_INVESTMENT_HIGH) {
    const recoveryBonus = currentMultiplier < 1.8 ? 0.08 : 0.0;
    newMultiplier += 0.12 + recoveryBonus;
    newInstability = Math.max(0, newInstability - 0.5);
  } else {
    const excess = (aggregateInvestment - OPTIMAL_INVESTMENT_HIGH) / 10;
    newMultiplier += 0.25;
    newInstability += excess;
  }

  newMultiplier += randomShock;

  if (newInstability >= crashThreshold) {
    newMultiplier = currentMultiplier * 0.45;
    newInstability = 0;
    crashed = true;
  }

  newMultiplier = Math.max(MULTIPLIER_FLOOR, newMultiplier);
  if (!crashed) {
    newMultiplier = Math.min(MULTIPLIER_STABLE_CAP + 0.5, newMultiplier);
  }

  return { multiplier: newMultiplier, instability: newInstability, crashed };
}

// ─── Military ───────────────────────────────────────────────────────────────
export function resolveAttack(attacker, defender, config = DEFAULT_CONFIG) {
  const ratio = attacker.military / Math.max(defender.military, 0.1);
  const t = Math.min(1, Math.max(0, (ratio - 0.5) / 1.5));
  const attackerAttrition = attacker.military * (0.40 - 0.30 * t);
  const defenderAttrition = defender.military * (0.10 + 0.30 * t);
  attacker.military = Math.max(0, attacker.military - attackerAttrition);
  defender.military = Math.max(0, defender.military - defenderAttrition);
  let lifestyleLevelsLost = 0;
  const attackLifestyleRatio = config.attackLifestyleRatio ?? DEFAULT_CONFIG.attackLifestyleRatio;
  if (attackLifestyleRatio > 0 && ratio >= attackLifestyleRatio && defender.lifestyleLevel > 0) {
    defender.lifestyleLevel--;
    lifestyleLevelsLost = 1;
  }
  let plunder = 0;
  if (ratio > 1.0) {
    const plunderRate = Math.min(0.15, 0.15 * (ratio - 1.0));
    const grossPlunder = defender.balance * plunderRate;
    plunder = grossPlunder * (1 - PLUNDER_DESTRUCTION);
    defender.balance -= grossPlunder;
    attacker.balance += plunder;
  }
  return { attackerAttrition, defenderAttrition, lifestyleLevelsLost, plunder, ratio };
}

// ─── Bankruptcy ──────────────────────────────────────────────────────────────
export function resolveBankruptcy(player) {
  player.balance = BANKRUPTCY_BAILOUT;
  player.lifestyleLevel = Math.floor(player.lifestyleLevel * (1 - BANKRUPTCY_LIFESTYLE_PENALTY));
  player.military = Math.max(0, player.military * (1 - BANKRUPTCY_MILITARY_PENALTY));
  player.restructuringRoundsLeft = BANKRUPTCY_PENALTY_DURATION;
  player.bankruptcyCount += 1;
  player.neverBankrupt = false;
  if (player.reactiveState) player.reactiveState.hasBankrupted = true;
}

// ─── AI Profiles ─────────────────────────────────────────────────────────────
export const AGENT_PROFILES = {
  hawk: {
    id: 'hawk', name: 'Ironhold', color: '#DC2626',
    description: 'A nation that values strength above all',
    economyBase: 0.15, militaryBase: 0.50, lifestyleBase: 0.10,
    maxLifestyle: 2, minLifestyle: 0,
    bustEconomyShift: -0.05, bustMilitaryShift: 0.10, bustLifestyleShift: -0.05,
    boomLifestyleShift: 0.05, overheatEconomyShift: -0.05, overheatMilitaryShift: 0.0,
    attackWillingness: 0.80,
    threatMilitaryResponse: 0.10,
    reciprocitySensitivity: 0.0,
    postBankruptcyMaxLifestyle: 1,
    austerityDelay: 0,
  },
  spender: {
    id: 'spender', name: 'Aurelia', color: '#EAB308',
    description: 'A nation that believes in living well',
    economyBase: 0.30, militaryBase: 0.05, lifestyleBase: 0.40,
    maxLifestyle: 5, minLifestyle: 1,
    bustEconomyShift: -0.10, bustMilitaryShift: 0.0, bustLifestyleShift: -0.15,
    boomLifestyleShift: 0.10, overheatEconomyShift: 0.0, overheatMilitaryShift: 0.0,
    attackWillingness: 0.0,
    threatMilitaryResponse: 0.05,
    reciprocitySensitivity: 0.1,
    postBankruptcyMaxLifestyle: 3,
    austerityDelay: 2,
  },
  banker: {
    id: 'banker', name: 'Valdris', color: '#9CA3AF',
    description: 'A nation that prizes stability and prudence',
    economyBase: 0.35, militaryBase: 0.10, lifestyleBase: 0.05,
    maxLifestyle: 1, minLifestyle: 0,
    bustEconomyShift: 0.05, bustMilitaryShift: 0.0, bustLifestyleShift: -0.05,
    boomEconomyShift: 0.05, overheatEconomyShift: -0.10, overheatMilitaryShift: 0.0,
    attackWillingness: 0.0,
    threatMilitaryResponse: 0.10,
    reciprocitySensitivity: 0.30,
    postBankruptcyMaxLifestyle: 0,
    austerityDelay: 0,
  },
  builder: {
    id: 'builder', name: 'Verdania', color: '#22C55E',
    description: 'A nation that invests in shared prosperity',
    economyBase: 0.55, militaryBase: 0.0, lifestyleBase: 0.15,
    maxLifestyle: 3, minLifestyle: 1,
    bustEconomyShift: 0.15, bustMilitaryShift: 0.0, bustLifestyleShift: -0.10,
    boomEconomyShift: 0.0, overheatEconomyShift: -0.25, overheatMilitaryShift: 0.05,
    attackWillingness: 0.0,
    threatMilitaryResponse: 0.20,
    reciprocitySensitivity: 0.15,
    postBankruptcyMaxLifestyle: 2,
    austerityDelay: 0,
  },
};

export function createReactiveState() {
  return {
    wasAttackedLastRound: false,
    attackedBy: null,
    threatLevel: 0,
    hasBankrupted: false,
    bankruptcyRound: null,
    roundsInBust: 0,
    roundsInOverheat: 0,
    cooperationMemory: [],
    grievance: {},
  };
}

export function updateReactiveState(agent, sentiment, lastRoundEvents, lastRoundAllocations) {
  const rs = agent.reactiveState;
  const attackOnMe = lastRoundEvents?.attacks?.find(a => a.defenderId === agent.id);
  rs.wasAttackedLastRound = !!attackOnMe;
  if (attackOnMe) {
    rs.attackedBy = attackOnMe.attackerId;
    rs.threatLevel = 3;
    rs.grievance[attackOnMe.attackerId] = (rs.grievance[attackOnMe.attackerId] || 0) + 1;
  }
  if (rs.threatLevel > 0 && !attackOnMe) rs.threatLevel--;

  if (sentiment === 'Depression' || sentiment === 'Recession') {
    rs.roundsInBust++;
    rs.roundsInOverheat = 0;
  } else if (sentiment === 'Overheating') {
    rs.roundsInOverheat++;
    rs.roundsInBust = 0;
  } else {
    rs.roundsInBust = 0;
    rs.roundsInOverheat = 0;
  }

  if (lastRoundAllocations && lastRoundAllocations.length > 0) {
    const avgEconPct = lastRoundAllocations.reduce((sum, p) => sum + (p.economyPct || 0), 0) / lastRoundAllocations.length;
    rs.cooperationMemory.push(avgEconPct);
    if (rs.cooperationMemory.length > 3) rs.cooperationMemory.shift();
  }
}

export function computeAgentDecision(agent, gameState, lastRoundEvents, allPlayers, rng = createMulberry32(1), config = DEFAULT_CONFIG) {
  updateReactiveState(agent, gameState.sentiment, lastRoundEvents, gameState.lastRoundAllocations);

  const available = agent.balance;
  if (available <= 0) return { economy: 0, military: 0, lifestyle: 0, reserves: 0, attackTarget: null, lifestyleAction: 'maintain' };

  const sentiment = gameState.sentiment;
  const isBust = sentiment === 'Depression' || sentiment === 'Recession';
  const isBoom = sentiment === 'Boom';
  const isOverheating = sentiment === 'Overheating';
  const rs = agent.reactiveState;
  const p = agent.profile;

  let econPct = p.economyBase;
  let milPct = p.militaryBase;
  let lifestylePct = p.lifestyleBase;

  if (isBust) {
    econPct += p.bustEconomyShift || 0;
    milPct += p.bustMilitaryShift || 0;
    lifestylePct += p.bustLifestyleShift || 0;
  }
  if (isBoom) {
    econPct += p.boomEconomyShift || 0;
    lifestylePct += p.boomLifestyleShift || 0;
  }
  if (isOverheating) {
    econPct += p.overheatEconomyShift || 0;
    milPct += p.overheatMilitaryShift || 0;
  }

  // Threat response
  if (rs.threatLevel > 0) {
    const boost = p.threatMilitaryResponse || 0.15;
    milPct += boost;
    econPct -= boost * 0.6;
  }

  // Reciprocity
  if (p.reciprocitySensitivity > 0 && rs.cooperationMemory.length >= 2) {
    const groupAvg = rs.cooperationMemory.reduce((a, b) => a + b, 0) / rs.cooperationMemory.length;
    const pull = (groupAvg - econPct) * p.reciprocitySensitivity;
    econPct += pull;
  }

  // Builder: betrayal memory
  if (p.id === 'builder') {
    const totalGrievances = Object.values(rs.grievance).reduce((a, b) => a + b, 0);
    if (totalGrievances >= 2) milPct = Math.max(milPct, 0.10);
    // Cooperation tracking
    if (rs.cooperationMemory.length >= 2) {
      const groupAvg = rs.cooperationMemory.reduce((a, b) => a + b, 0) / rs.cooperationMemory.length;
      if (groupAvg < 0.20) econPct = Math.min(econPct, 0.40);
      else if (groupAvg > 0.30) econPct = Math.max(econPct, 0.55);
    }
    // Overheating response
    if (isOverheating || rs.roundsInOverheat >= 1) {
      econPct = Math.min(econPct, 0.28);
      // build minimal deterrence if nobody has military
      const anyMilitary = allPlayers.some(p2 => p2.id !== agent.id && p2.military > 5);
      if (agent.military === 0 && anyMilitary) milPct = Math.max(milPct, 0.10);
    }
    // Post-crash deployment
    if (isBust && agent.balance > 15 && rs.roundsInBust <= 3) {
      econPct = Math.max(econPct, 0.70);
    }
  }

  // Spender: delayed austerity
  if (p.id === 'spender' && isBust) {
    if (rs.roundsInBust < 2 && agent.balance > 8) {
      lifestylePct = p.lifestyleBase;
    }
    if (agent.balance <= 8) {
      lifestylePct = -0.1;
    }
  }

  // Banker: post-crash opportunism
  if (p.id === 'banker') {
    if (isBust && agent.balance > 30) econPct = Math.max(econPct, 0.45);
    if (rs.roundsInOverheat >= 2) {
      econPct -= 0.15;
    }
  }

  // Hawk: threat escalation (arms race)
  if (p.id === 'hawk') {
    const maxEnemyMil = Math.max(...allPlayers.filter(p2 => p2.id !== agent.id).map(p2 => p2.military), 0);
    if (maxEnemyMil > agent.military * 0.60) milPct += 0.10;
    if (rs.hasBankrupted) {
      milPct = Math.min(milPct, 0.35);
    }
  }

  // Add noise
  econPct += (rng() - 0.5) * 0.10;
  milPct += (rng() - 0.5) * 0.05;
  lifestylePct += (rng() - 0.5) * 0.08;

  // Clamp
  econPct = Math.max(0, Math.min(0.80, econPct));
  milPct = Math.max(0, Math.min(0.70, milPct));
  lifestylePct = Math.max(-0.2, Math.min(0.50, lifestylePct));

  const total = econPct + milPct + Math.max(0, lifestylePct);
  if (total > 0.95) {
    const scale = 0.95 / total;
    econPct *= scale;
    milPct *= scale;
    lifestylePct *= scale;
  }

  let economy = Math.max(0, Math.round(available * econPct));
  let military = Math.max(0, Math.round(available * milPct));

  // Lifestyle action
  let lifestyleAction = 'maintain';
  let lifestyle = 0;
  const maxLifestyle = rs.hasBankrupted
    ? (p.postBankruptcyMaxLifestyle ?? p.maxLifestyle)
    : p.maxLifestyle;

  const shouldDowngrade = lifestylePct < 0 ||
    (isBust && (p.bustLifestyleShift ?? 0) < -0.1
      && agent.lifestyleLevel > (p.minLifestyle || 0)
      && (rs.roundsInBust >= (p.austerityDelay || 0) || agent.balance <= 8));

  if (shouldDowngrade && agent.lifestyleLevel > (p.minLifestyle || 0)) {
    lifestyleAction = 'downgrade';
    lifestyle = 0;
  } else {
    const nextCost = getUpgradeCost(agent.lifestyleLevel + 1, config);
    const lifestyleTokens = Math.round(available * Math.max(0, lifestylePct));
    if (lifestyleTokens >= nextCost && agent.lifestyleLevel < maxLifestyle) {
      lifestyleAction = 'upgrade';
      lifestyle = nextCost;
    }
  }

  let reserves = available - economy - military - lifestyle;
  if (reserves < 0) {
    economy = Math.max(0, economy + reserves);
    reserves = 0;
  }

  // Attack targeting
  let attackTarget = null;
  if (p.attackWillingness > 0 && agent.military > 3 && rng() < p.attackWillingness) {
    const restructuring = allPlayers.filter(p2 => p2.id !== agent.id && p2.restructuringRoundsLeft > 0);
    const rs2 = agent.reactiveState;
    const grudgeTargets = allPlayers.filter(p2 =>
      p2.id !== agent.id && (rs2.grievance[p2.id] || 0) >= 1 && p2.military < agent.military
    );
    const weakest = allPlayers
      .filter(p2 => p2.id !== agent.id && p2.military < agent.military)
      .sort((a, b) => a.military - b.military);

    if (config.punisherHawk && p.id === 'hawk') {
      const weakestContributor = allPlayers.filter(p2 => p2.id !== agent.id).sort((a,b) => (a.lastEconomyPct ?? 0) - (b.lastEconomyPct ?? 0) || a.totalEconomyContribution - b.totalEconomyContribution)[0];
      if (weakestContributor) attackTarget = weakestContributor.id;
    }
    if (attackTarget !== null) { /* configured hawk target is already selected */ }
    else if (restructuring.length > 0) attackTarget = restructuring[0].id;
    else if (grudgeTargets.length > 0 && (rs2.grievance[grudgeTargets[0].id] || 0) >= 2) attackTarget = grudgeTargets[0].id;
    else if (weakest.length > 0) attackTarget = weakest[0].id;
  }

  return { economy, military, lifestyle, reserves, attackTarget, lifestyleAction };
}

// ─── Player Colors ────────────────────────────────────────────────────────────
const PLAYER_COLOR = '#3B82F6';

// ─── Initial State ─────────────────────────────────────────────────────────────
export function createInitialState(playerName, nationName, seed = Date.now(), config = DEFAULT_CONFIG) {
  const rng = createMulberry32(seed);
  const crashThreshold = 8 + Math.floor(rng() * 5);
  return {
    round: 0, seed, rngState: rng.state, config: { ...DEFAULT_CONFIG, ...config },
    phase: 'allocation',
    multiplier: 2.5,
    instability: 0,
    crashThreshold,
    sentiment: 'Boom',
    crashed: false,
    lastCrashRound: null,
    players: [
      {
        id: 0, name: playerName, nationName, isHuman: true,
        balance: 10, military: 0, lifestyleLevel: 0,
        totalEconomyContribution: 0, totalVP: 0, lifestyleVP: 0,
        neverBankrupt: true, bankruptcyCount: 0, restructuringRoundsLeft: 0,
        profile: null, reactiveState: null,
      },
      {
        id: 1, name: 'Ironhold', nationName: 'Ironhold', isHuman: false,
        balance: 10, military: 0, lifestyleLevel: 0,
        totalEconomyContribution: 0, totalVP: 0, lifestyleVP: 0,
        neverBankrupt: true, bankruptcyCount: 0, restructuringRoundsLeft: 0,
        profile: AGENT_PROFILES.hawk, reactiveState: createReactiveState(),
      },
      {
        id: 2, name: 'Aurelia', nationName: 'Aurelia', isHuman: false,
        balance: 10, military: 0, lifestyleLevel: 0,
        totalEconomyContribution: 0, totalVP: 0, lifestyleVP: 0,
        neverBankrupt: true, bankruptcyCount: 0, restructuringRoundsLeft: 0,
        profile: AGENT_PROFILES.spender, reactiveState: createReactiveState(),
      },
      {
        id: 3, name: 'Valdris', nationName: 'Valdris', isHuman: false,
        balance: 10, military: 0, lifestyleLevel: 0,
        totalEconomyContribution: 0, totalVP: 0, lifestyleVP: 0,
        neverBankrupt: true, bankruptcyCount: 0, restructuringRoundsLeft: 0,
        profile: AGENT_PROFILES.banker, reactiveState: createReactiveState(),
      },
      {
        id: 4, name: 'Verdania', nationName: 'Verdania', isHuman: false,
        balance: 10, military: 0, lifestyleLevel: 0,
        totalEconomyContribution: 0, totalVP: 0, lifestyleVP: 0,
        neverBankrupt: true, bankruptcyCount: 0, restructuringRoundsLeft: 0,
        profile: AGENT_PROFILES.builder, reactiveState: createReactiveState(),
      },
    ],
    history: [],
    eventLog: [],
    lastRoundAllocations: null,
    lastRoundEvents: null,
    pendingHumanAllocation: null,
    debugLogs: [],
  };
}

function pn(num) { return typeof num === 'number' ? +num.toFixed(2) : num; }

export function processRound(state, humanAllocation, options = {}) {
  const gs = deepClone(state);
  const rng = options.rng || createMulberry32(gs.rngState ?? gs.seed ?? 1);
  const config = { ...DEFAULT_CONFIG, ...gs.config, ...options.config };
  const round = gs.round;
  const events = [];
  const attacks = [];
  const log = { round, phases: {} };

  // Phase 1: Income
  const preIncome = gs.players.map(p => ({ id: p.id, name: p.name, balance: pn(p.balance) }));
  gs.players.forEach(p => { p.balance += BASE_INCOME; });
  log.phases.income = {
    baseIncome: BASE_INCOME,
    before: preIncome,
    after: gs.players.map(p => ({ id: p.id, balance: pn(p.balance) })),
  };

  // Phase 2: Deductions
  const preDeduct = gs.players.map(p => ({ id: p.id, balance: pn(p.balance) }));
  gs.players.forEach(p => {
    const maintenance = getMaintenanceCost(p.lifestyleLevel, config);
    p.balance -= (SURVIVAL_TAX + maintenance);
  });
  log.phases.deductions = {
    before: preDeduct,
    deductions: gs.players.map(p => ({
      id: p.id, name: p.name,
      survivalTax: SURVIVAL_TAX,
      maintenance: getMaintenanceCost(p.lifestyleLevel, config),
      lifestyleLevel: p.lifestyleLevel,
      balanceAfter: pn(p.balance),
    })),
  };

  // Phase 3: Allocations
  const allAllocations = [];

  // Human
  const human = gs.players[0];
  let humanEcon, humanMil, humanLifestyle, humanReserves, humanLifestyleAction, humanAttackTarget;
  if (human.balance <= 0) {
    humanEcon = 0; humanMil = 0; humanLifestyle = 0; humanReserves = 0;
    humanLifestyleAction = 'maintain'; humanAttackTarget = null;
  } else {
    humanEcon = humanAllocation.economy;
    humanMil = humanAllocation.military;
    humanLifestyle = humanAllocation.lifestyle;
    humanReserves = Math.max(0, human.balance - humanEcon - humanMil - humanLifestyle);
    humanLifestyleAction = humanAllocation.lifestyleAction;
    humanAttackTarget = humanAllocation.attackTarget;
  }

  // Apply human lifestyle action
  if (humanLifestyleAction === 'upgrade' && human.lifestyleLevel < 5) {
    const cost = getUpgradeCost(human.lifestyleLevel + 1, config);
    if (humanLifestyle >= cost) {
      human.lifestyleLevel++;
      human.balance -= cost;
      events.push(`${human.name} upgraded to Lifestyle ${human.lifestyleLevel}`);
    }
  } else if (humanLifestyleAction === 'downgrade' && human.lifestyleLevel > 0) {
    const refund = getDowngradeRefund(human.lifestyleLevel, human.lifestyleLevel - 1, config);
    human.lifestyleLevel--;
    human.balance += refund;
    events.push(`${human.name} downgraded to Lifestyle ${human.lifestyleLevel}`);
  }

  human.balance -= humanMil;
  human.balance -= humanEcon;

  const humanAvailableStart = Math.max(0, human.balance + humanMil + humanEcon + (humanLifestyleAction === 'upgrade' ? getUpgradeCost(human.lifestyleLevel, config) : 0));

  allAllocations.push({
    playerId: 0,
    economy: humanEcon,
    military: humanMil,
    lifestyle: humanLifestyle,
    reserves: humanReserves,
    lifestyleAction: humanLifestyleAction,
    attackTarget: humanAttackTarget,
    economyPct: humanAvailableStart > 0 ? humanEcon / humanAvailableStart : 0,
    militaryPct: humanAvailableStart > 0 ? humanMil / humanAvailableStart : 0,
    lifestylePct: humanAvailableStart > 0 ? humanLifestyle / humanAvailableStart : 0,
  });
  if (humanAttackTarget !== null && humanAttackTarget !== undefined) {
    attacks.push({ attackerId: 0, defenderId: humanAttackTarget });
  }

  // AI agents
  for (let i = 1; i < gs.players.length; i++) {
    const agent = gs.players[i];
    if (agent.balance <= 0) {
      allAllocations.push({ playerId: agent.id, economy: 0, military: 0, lifestyle: 0, reserves: 0, lifestyleAction: 'maintain', attackTarget: null, economyPct: 0, militaryPct: 0, lifestylePct: 0 });
      continue;
    }
    const available = agent.balance;
    const decision = computeAgentDecision(agent, gs, gs.lastRoundEvents, gs.players, rng, config);

    // Apply lifestyle
    if (decision.lifestyleAction === 'upgrade' && agent.lifestyleLevel < 5) {
      const cost = getUpgradeCost(agent.lifestyleLevel + 1, config);
      agent.lifestyleLevel++;
      agent.balance -= cost;
      events.push(`${agent.name} upgraded to Lifestyle ${agent.lifestyleLevel}`);
    } else if (decision.lifestyleAction === 'downgrade' && agent.lifestyleLevel > 0) {
      const refund = getDowngradeRefund(agent.lifestyleLevel, agent.lifestyleLevel - 1, config);
      agent.lifestyleLevel--;
      agent.balance += refund;
      events.push(`${agent.name} downgraded to Lifestyle ${agent.lifestyleLevel}`);
    }

    agent.balance -= decision.military;
    agent.balance -= decision.economy;

    allAllocations.push({
      playerId: agent.id,
      economy: decision.economy,
      military: decision.military,
      lifestyle: decision.lifestyle,
      reserves: decision.reserves,
      lifestyleAction: decision.lifestyleAction,
      attackTarget: decision.attackTarget,
      economyPct: available > 0 ? decision.economy / available : 0,
      militaryPct: available > 0 ? decision.military / available : 0,
      lifestylePct: available > 0 ? decision.lifestyle / available : 0,
    });
    if (decision.attackTarget !== null && decision.attackTarget !== undefined) {
      attacks.push({ attackerId: agent.id, defenderId: decision.attackTarget });
    }
  }

  // Log Phase 3: Allocations
  log.phases.allocations = allAllocations.map(a => {
    const player = gs.players.find(p => p.id === a.playerId);
    const entry = {
      id: a.playerId,
      name: player?.name,
      isHuman: player?.isHuman,
      economy: a.economy,
      military: a.military,
      lifestyle: a.lifestyle,
      reserves: a.reserves,
      lifestyleAction: a.lifestyleAction,
      attackTarget: a.attackTarget,
      economyPct: pn(a.economyPct),
    };
    if (!player?.isHuman && player?.reactiveState) {
      const rs = player.reactiveState;
      entry.reactiveState = {
        threatLevel: rs.threatLevel,
        roundsInBust: rs.roundsInBust,
        roundsInOverheat: rs.roundsInOverheat,
        hasBankrupted: rs.hasBankrupted,
        cooperationMemory: rs.cooperationMemory.map(pn),
        grievance: rs.grievance,
      };
    }
    return entry;
  });

  // Phase 4: Economic Resolution
  const poolTotal = allAllocations.reduce((s, a) => s + a.economy, 0);
  const poolReturn = poolTotal * gs.multiplier;
  const perPlayerReturn = poolReturn / GROUP_SIZE;
  const multBefore = gs.multiplier;
  const instBefore = gs.instability;

  gs.players.forEach(p => {
    const alloc = allAllocations.find(a => a.playerId === p.id);
    if (alloc) p.totalEconomyContribution += alloc.economy;
    const ret = p.restructuringRoundsLeft > 0
      ? perPlayerReturn * BANKRUPTCY_EFFICIENCY_PENALTY
      : perPlayerReturn;
    p.balance += ret;
  });

  // Update multiplier
  const { multiplier: newMult, instability: newInst, crashed } = updateMultiplier(
    gs.multiplier, poolTotal, gs.instability, round, gs.crashThreshold, rng
  );
  gs.rngState = rng.state;
  gs.multiplier = newMult;
  gs.instability = newInst;
  gs.crashed = crashed;
  if (crashed) {
    gs.lastCrashRound = round;
    events.push('CRASH: Economy collapsed!');
  }
  gs.sentiment = getSentiment(newMult);

  log.phases.economy = {
    poolTotal,
    poolReturn: pn(poolReturn),
    perPlayerReturn: pn(perPlayerReturn),
    multiplierBefore: pn(multBefore),
    multiplierAfter: pn(newMult),
    instabilityBefore: pn(instBefore),
    instabilityAfter: pn(newInst),
    crashThreshold: gs.crashThreshold,
    crashed,
    sentiment: gs.sentiment,
    optimalBand: `${OPTIMAL_INVESTMENT_LOW}–${OPTIMAL_INVESTMENT_HIGH}`,
    returns: gs.players.map(p => ({
      id: p.id, name: p.name,
      inRestructuring: p.restructuringRoundsLeft > 0,
      returned: pn(p.restructuringRoundsLeft > 0 ? perPlayerReturn * BANKRUPTCY_EFFICIENCY_PENALTY : perPlayerReturn),
      balanceAfter: pn(p.balance),
    })),
  };

  if (round === 3) events.push('GLOBAL FINANCIAL CRISIS! Markets crash worldwide.');
  if (round === 5) events.push('The crisis has passed. Your nation\'s fate is now in your hands.');

  // Phase 5: Military
  const preMilitary = gs.players.map(p => ({ id: p.id, military: pn(p.military) }));
  gs.players.forEach(p => {
    const alloc = allAllocations.find(a => a.playerId === p.id);
    p.military = Math.max(0, p.military * (1 - MILITARY_DECAY_RATE));
    if (alloc) p.military += alloc.military;
  });

  // Sort attacks by attacker strength (strongest first)
  attacks.sort((a, b) => {
    const atA = gs.players.find(p => p.id === a.attackerId)?.military ?? 0;
    const atB = gs.players.find(p => p.id === b.attackerId)?.military ?? 0;
    return atB - atA;
  });

  const attackResults = [];
  attacks.forEach(atk => {
    const attacker = gs.players.find(p => p.id === atk.attackerId);
    const defender = gs.players.find(p => p.id === atk.defenderId);
    if (!attacker || !defender) return;
    const result = resolveAttack(attacker, defender, config);
    if (result.lifestyleLevelsLost > 0) {
      defender.lifestyleLevelsLost = (defender.lifestyleLevelsLost || 0) + result.lifestyleLevelsLost;
    }
    attackResults.push({ ...atk, ...result });
    events.push(`${attacker.name} attacked ${defender.name}! (ratio: ${result.ratio.toFixed(2)}, plunder: ${result.plunder.toFixed(1)})`);
  });

  log.phases.military = {
    decayRate: MILITARY_DECAY_RATE,
    beforeDecay: preMilitary,
    afterDecay: gs.players.map(p => ({ id: p.id, name: p.name, military: pn(p.military) })),
    attacks: attackResults.map(r => ({
      attacker: gs.players.find(p => p.id === r.attackerId)?.name,
      defender: gs.players.find(p => p.id === r.defenderId)?.name,
      ratio: pn(r.ratio),
      attackerAttrition: pn(r.attackerAttrition),
      defenderAttrition: pn(r.defenderAttrition),
      ...(r.lifestyleLevelsLost > 0 ? { lifestyleLevelsLost: r.lifestyleLevelsLost } : {}),
      plunder: pn(r.plunder),
    })),
  };

  // Phase 6: Bankruptcy
  const bankruptcies = [];
  gs.players.forEach(p => {
    if (p.restructuringRoundsLeft > 0) p.restructuringRoundsLeft--;
    if (p.balance <= 0) {
      bankruptcies.push({ id: p.id, name: p.name, balanceBefore: pn(p.balance) });
      resolveBankruptcy(p);
      events.push(`${p.name} went BANKRUPT and received bailout!`);
    }
  });
  log.phases.bankruptcy = bankruptcies.length > 0
    ? bankruptcies.map(b => ({ ...b, bailout: BANKRUPTCY_BAILOUT }))
    : 'none';

  // Phase 7: Reserve interest
  const interest = gs.players.map(p => {
    const earned = getReserveInterest(p.balance, config);
    p.balance += earned;
    if (earned > 0) p.interestEarned = (p.interestEarned || 0) + earned;
    return { id: p.id, balanceBefore: pn(p.balance - earned), interestEarned: pn(earned), balanceAfter: pn(p.balance) };
  });
  if (interest.some(entry => entry.interestEarned > 0)) log.phases.interest = interest;

  // Phase 8: VP
  gs.players.forEach(p => {
    const vp = getVpPerRound(p.lifestyleLevel, config);
    p.totalVP += vp;
    p.lifestyleVP = (p.lifestyleVP || 0) + vp;
  });

  log.phases.vp = gs.players.map(p => ({
    id: p.id, name: p.name,
    lifestyleLevel: p.lifestyleLevel,
    vpThisRound: getVpPerRound(p.lifestyleLevel, config),
    totalVP: p.totalVP,
  }));

  log.endState = gs.players.map(p => ({
    id: p.id, name: p.name,
    balance: pn(p.balance),
    military: pn(p.military),
    lifestyleLevel: p.lifestyleLevel,
    totalVP: p.totalVP,
    restructuringRoundsLeft: p.restructuringRoundsLeft,
    neverBankrupt: p.neverBankrupt,
    totalEconomyContribution: p.totalEconomyContribution,
  }));

  // Record allocations for next round
  gs.players.forEach(p => { p.lastEconomyPct = allAllocations.find(a => a.playerId === p.id)?.economyPct ?? 0; });
  gs.lastRoundAllocations = allAllocations.map(a => ({
    playerId: a.playerId,
    economyPct: a.economyPct,
  }));
  gs.lastRoundEvents = { attacks: attackResults };

  // History entry
  gs.history.push({
    round,
    multiplier: gs.multiplier,
    sentiment: gs.sentiment,
    instability: gs.instability,
    crashed,
    poolTotal,
    allocations: allAllocations,
    playerSnapshots: gs.players.map(p => ({
      id: p.id,
      balance: p.balance,
      military: p.military,
      lifestyleLevel: p.lifestyleLevel,
      totalVP: p.totalVP,
      restructuringRoundsLeft: p.restructuringRoundsLeft,
    })),
  });

  // Event log (keep last 20)
  gs.eventLog = [...gs.eventLog, ...events].slice(-20);

  // Debug log
  log.events = events;
  gs.debugLogs = [...(gs.debugLogs || []), log];

  return gs;
}

// ─── End Game VP Calculation ──────────────────────────────────────────────────
export function computeFinalVP(players, history, config = DEFAULT_CONFIG) {
  const effectiveConfig = { ...DEFAULT_CONFIG, ...config };
  const result = players.map(p => {
    const lifestyleVP = p.lifestyleVP || 0;
    const reserveVP = Math.floor(Math.max(0, p.balance));
    const survivalBonus = p.neverBankrupt ? SURVIVAL_BONUS_VP : 0;
    const contributionVP = Math.floor(p.totalEconomyContribution * effectiveConfig.vpPerContribution);
    return {
      id: p.id, name: p.name,
      lifestyleVP, reserveVP, survivalBonus, contributionVP,
      econLeadershipVP: 0, milSupremacyVP: 0,
      totalEconomyContribution: p.totalEconomyContribution,
      military: p.military,
      baseVP: lifestyleVP,
    };
  });

  // Economic leadership
  const byEcon = [...result].sort((a, b) => b.totalEconomyContribution - a.totalEconomyContribution);
  const econPrize = effectiveConfig.econPrize;
  if (byEcon[0]) byEcon[0].econLeadershipVP = econPrize[0];
  if (byEcon[1]) byEcon[1].econLeadershipVP = econPrize[1];

  // Military supremacy
  const byMil = [...result].sort((a, b) => b.military - a.military);
  if (byMil[0]) byMil[0].milSupremacyVP = effectiveConfig.milPrize[0];
  if (byMil[1]) byMil[1].milSupremacyVP = effectiveConfig.milPrize[1];

  result.forEach(r => {
    r.totalVP = r.lifestyleVP + r.reserveVP + r.survivalBonus + r.contributionVP + r.econLeadershipVP + r.milSupremacyVP;
  });

  return result.sort((a, b) => b.totalVP - a.totalVP);
}

// ─── UI Components ─────────────────────────────────────────────────────────────

