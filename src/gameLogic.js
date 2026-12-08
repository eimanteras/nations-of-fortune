let random = Math.random;
function setRandom(fn) { random = fn; }

// ─── Constants ─────────────────────────────────────────────────────────────
const BALANCE_PRESETS = {
  original: {
    GROUP_SIZE: 5,
    POOL_EQUAL_SHARE: 1.0,
    BONUS_MODE: 'end',
    ECONOMIC_LEADERSHIP_VP: [20, 10],
    MILITARY_SUPREMACY_VP: [20, 10],
    ECONOMIC_LEADERSHIP_VP_ROUND: [4, 2],
    MILITARY_SUPREMACY_VP_ROUND: [5, 1],
    SURVIVAL_BONUS_VP: 10,
    LIFESTYLE_LEVELS: [
      { level: 0, upgradeCost: 0, maintenance: 0, vpPerRound: 0 },
      { level: 1, upgradeCost: 2, maintenance: 1, vpPerRound: 3 },
      { level: 2, upgradeCost: 3, maintenance: 2, vpPerRound: 6 },
      { level: 3, upgradeCost: 4, maintenance: 3, vpPerRound: 9 },
      { level: 4, upgradeCost: 5, maintenance: 5, vpPerRound: 12 },
      { level: 5, upgradeCost: 7, maintenance: 7, vpPerRound: 15 },
    ],
    LIFESTYLE_MAINTENANCE_MULTIPLIER: 1.0,
    LIFESTYLE_UPGRADE_COST_MULTIPLIER: 1.0,
    LIFESTYLE_VP_MULTIPLIER: 1.0,
    CONTRIBUTION_VP_PER_TOKEN: 0,
    RESERVE_INTEREST_RATE: 0,
    RESERVE_INTEREST_CAP: 5,
    OPTIMAL_INVESTMENT_LOW: 15,
    OPTIMAL_INVESTMENT_HIGH: 25,
    PLUNDER_DESTRUCTION: 0.30,
    MILITARY_DECAY_RATE: 0.25,
    ATTACK_LIFESTYLE_RATIO: 0,
    ATTACK_LIFESTYLE_LEVELS_LOST: 1,
    AI_PROFILE_MAX_LIFESTYLE: {
      hawk: 2,
      spender: 5,
      banker: 1,
      builder: 3,
    },
  },
};
BALANCE_PRESETS.v1 = {
  ...deepClone(BALANCE_PRESETS.original),
  POOL_EQUAL_SHARE: 1.0,
};
BALANCE_PRESETS.v2 = {
  ...deepClone(BALANCE_PRESETS.original),
  LIFESTYLE_MAINTENANCE_MULTIPLIER: 3,
  LIFESTYLE_UPGRADE_COST_MULTIPLIER: 2,
  LIFESTYLE_VP_MULTIPLIER: 0.6,
  ECONOMIC_LEADERSHIP_VP: [80, 40],
  MILITARY_SUPREMACY_VP: [100, 20],
  CONTRIBUTION_VP_PER_TOKEN: 0.2,
  RESERVE_INTEREST_RATE: 0.1,
  RESERVE_INTEREST_CAP: 30,
  ATTACK_LIFESTYLE_RATIO: 1.5,
  ATTACK_LIFESTYLE_LEVELS_LOST: 1,
};
BALANCE_PRESETS.v3 = {
  ...deepClone(BALANCE_PRESETS.v2),
  BONUS_MODE: 'round',
  ECONOMIC_LEADERSHIP_VP_ROUND: [4, 2],
  MILITARY_SUPREMACY_VP_ROUND: [5, 1],
};
const ACTIVE_PRESET = 'v3';
let currentBalance = deepClone(BALANCE_PRESETS[ACTIVE_PRESET]);
let GROUP_SIZE = currentBalance.GROUP_SIZE;
const TOTAL_ROUNDS = 22;
const BASE_INCOME = 10;
const SURVIVAL_TAX = 3;
let OPTIMAL_INVESTMENT_LOW = currentBalance.OPTIMAL_INVESTMENT_LOW;
let OPTIMAL_INVESTMENT_HIGH = currentBalance.OPTIMAL_INVESTMENT_HIGH;
const MULTIPLIER_START = 2.5;
const MULTIPLIER_FLOOR = 1.0;
const MULTIPLIER_STABLE_CAP = 3.0;
let MILITARY_DECAY_RATE = currentBalance.MILITARY_DECAY_RATE;
let PLUNDER_DESTRUCTION = currentBalance.PLUNDER_DESTRUCTION;
const BANKRUPTCY_BAILOUT = 5;
const BANKRUPTCY_LIFESTYLE_PENALTY = 0.50;
const BANKRUPTCY_MILITARY_PENALTY = 0.50;
const BANKRUPTCY_EFFICIENCY_PENALTY = 0.75;
const BANKRUPTCY_PENALTY_DURATION = 3;
let SURVIVAL_BONUS_VP = currentBalance.SURVIVAL_BONUS_VP;
let ECONOMIC_LEADERSHIP_VP = currentBalance.ECONOMIC_LEADERSHIP_VP;
let MILITARY_SUPREMACY_VP = currentBalance.MILITARY_SUPREMACY_VP;
const TIMER_DURATION = 45;
let LIFESTYLE_LEVELS = currentBalance.LIFESTYLE_LEVELS;

// ─── Lifestyle Data ─────────────────────────────────────────────────────────
function getUpgradeCost(level) {
  if (level < 0 || level > 5) return Infinity;
  return Math.ceil(
    LIFESTYLE_LEVELS[level].upgradeCost * currentBalance.LIFESTYLE_UPGRADE_COST_MULTIPLIER,
  );
}
function getMaintenanceCost(level) {
  const original = LIFESTYLE_LEVELS[level]?.maintenance ?? 0;
  return Math.ceil(original * currentBalance.LIFESTYLE_MAINTENANCE_MULTIPLIER);
}
function getDowngradeRefund(currentLevel, targetLevel) {
  if (targetLevel >= currentLevel) return 0;
  const diff = getUpgradeCost(currentLevel) - getUpgradeCost(targetLevel);
  return Math.floor(diff * 0.5);
}
function getVpPerRound(level) {
  const original = LIFESTYLE_LEVELS[level]?.vpPerRound ?? 0;
  return Math.round(original * currentBalance.LIFESTYLE_VP_MULTIPLIER);
}

function getBalance() {
  return deepClone(currentBalance);
}

function setBalance(presetNameOrObject) {
  const nextBalance = typeof presetNameOrObject === 'string'
    ? BALANCE_PRESETS[presetNameOrObject]
    : presetNameOrObject;
  if (!nextBalance || typeof nextBalance !== 'object') {
    throw new Error(`Unknown balance preset: ${presetNameOrObject}`);
  }
  const requiredKeys = Object.keys(BALANCE_PRESETS.original);
  if (requiredKeys.some(key => !Object.prototype.hasOwnProperty.call(nextBalance, key))) {
    throw new Error('Balance object must include every balance setting');
  }
  if (Object.keys(nextBalance).some(key => !requiredKeys.includes(key))) {
    throw new Error('Balance object contains an unknown setting');
  }
  if (!Number.isFinite(nextBalance.POOL_EQUAL_SHARE)
      || nextBalance.POOL_EQUAL_SHARE < 0
      || nextBalance.POOL_EQUAL_SHARE > 1) {
    throw new Error('POOL_EQUAL_SHARE must be a number from 0 to 1');
  }
  const numericKeys = [
    'OPTIMAL_INVESTMENT_LOW',
    'OPTIMAL_INVESTMENT_HIGH',
    'PLUNDER_DESTRUCTION',
    'MILITARY_DECAY_RATE',
    'ATTACK_LIFESTYLE_RATIO',
    'LIFESTYLE_MAINTENANCE_MULTIPLIER',
    'LIFESTYLE_UPGRADE_COST_MULTIPLIER',
    'LIFESTYLE_VP_MULTIPLIER',
    'CONTRIBUTION_VP_PER_TOKEN',
    'RESERVE_INTEREST_RATE',
    'RESERVE_INTEREST_CAP',
    'SURVIVAL_BONUS_VP',
  ];
  if (!Number.isInteger(nextBalance.GROUP_SIZE) || nextBalance.GROUP_SIZE < 1
      || numericKeys.some(key => !Number.isFinite(nextBalance[key]))
      || nextBalance.OPTIMAL_INVESTMENT_LOW < 0
      || nextBalance.OPTIMAL_INVESTMENT_HIGH < nextBalance.OPTIMAL_INVESTMENT_LOW
      || nextBalance.PLUNDER_DESTRUCTION < 0
      || nextBalance.PLUNDER_DESTRUCTION >= 1
      || nextBalance.MILITARY_DECAY_RATE < 0
      || nextBalance.MILITARY_DECAY_RATE > 1
      || nextBalance.ATTACK_LIFESTYLE_RATIO < 0
      || nextBalance.LIFESTYLE_MAINTENANCE_MULTIPLIER < 0
      || nextBalance.LIFESTYLE_UPGRADE_COST_MULTIPLIER < 0
      || nextBalance.LIFESTYLE_VP_MULTIPLIER < 0
      || nextBalance.CONTRIBUTION_VP_PER_TOKEN < 0
      || nextBalance.RESERVE_INTEREST_RATE < 0
      || nextBalance.RESERVE_INTEREST_CAP < 0
      || !Number.isInteger(nextBalance.ATTACK_LIFESTYLE_LEVELS_LOST)
      || nextBalance.ATTACK_LIFESTYLE_LEVELS_LOST < 1
      || nextBalance.SURVIVAL_BONUS_VP < 0) {
    throw new Error('Balance settings must contain valid numeric values');
  }
  for (const key of ['ECONOMIC_LEADERSHIP_VP', 'MILITARY_SUPREMACY_VP']) {
    if (!Array.isArray(nextBalance[key]) || nextBalance[key].length !== 2
        || nextBalance[key].some(value => !Number.isFinite(value))) {
      throw new Error(`${key} must contain two numeric values`);
    }
  }
  if (!['end', 'round'].includes(nextBalance.BONUS_MODE)) {
    throw new Error('BONUS_MODE must be "end" or "round"');
  }
  for (const key of ['ECONOMIC_LEADERSHIP_VP_ROUND', 'MILITARY_SUPREMACY_VP_ROUND']) {
    if (!Array.isArray(nextBalance[key]) || nextBalance[key].length !== 2
        || nextBalance[key].some(value => !Number.isFinite(value))) {
      throw new Error(`${key} must contain two numeric values`);
    }
  }
  const profileIds = Object.keys(BALANCE_PRESETS.original.AI_PROFILE_MAX_LIFESTYLE);
  if (!nextBalance.AI_PROFILE_MAX_LIFESTYLE
      || profileIds.some(profileId => (
        !Number.isInteger(nextBalance.AI_PROFILE_MAX_LIFESTYLE[profileId])
        || nextBalance.AI_PROFILE_MAX_LIFESTYLE[profileId] < 0
        || nextBalance.AI_PROFILE_MAX_LIFESTYLE[profileId] > 5
      ))
      || Object.keys(nextBalance.AI_PROFILE_MAX_LIFESTYLE).some(profileId => !profileIds.includes(profileId))) {
    throw new Error('AI_PROFILE_MAX_LIFESTYLE must contain an integer for each AI profile');
  }
  if (!Array.isArray(nextBalance.LIFESTYLE_LEVELS)
      || nextBalance.LIFESTYLE_LEVELS.length !== 6
      || nextBalance.LIFESTYLE_LEVELS.some(level => (
        !level
        || !Number.isInteger(level.level)
        || !Number.isFinite(level.upgradeCost)
        || !Number.isFinite(level.maintenance)
        || !Number.isFinite(level.vpPerRound)
      ))) {
    throw new Error('LIFESTYLE_LEVELS must contain six complete numeric entries');
  }

  currentBalance = deepClone(nextBalance);
  GROUP_SIZE = currentBalance.GROUP_SIZE;
  OPTIMAL_INVESTMENT_LOW = currentBalance.OPTIMAL_INVESTMENT_LOW;
  OPTIMAL_INVESTMENT_HIGH = currentBalance.OPTIMAL_INVESTMENT_HIGH;
  MILITARY_DECAY_RATE = currentBalance.MILITARY_DECAY_RATE;
  PLUNDER_DESTRUCTION = currentBalance.PLUNDER_DESTRUCTION;
  SURVIVAL_BONUS_VP = currentBalance.SURVIVAL_BONUS_VP;
  ECONOMIC_LEADERSHIP_VP = currentBalance.ECONOMIC_LEADERSHIP_VP;
  MILITARY_SUPREMACY_VP = currentBalance.MILITARY_SUPREMACY_VP;
  LIFESTYLE_LEVELS = currentBalance.LIFESTYLE_LEVELS;
  for (const [profileId, maxLifestyle] of Object.entries(currentBalance.AI_PROFILE_MAX_LIFESTYLE)) {
    AGENT_PROFILES[profileId].maxLifestyle = maxLifestyle;
  }
  return getBalance();
}

function getPlayerPoolReturn(poolReturn, poolTotal, contribution) {
  if (poolTotal === 0) return 0;
  const equalReturn = poolReturn * currentBalance.POOL_EQUAL_SHARE / GROUP_SIZE;
  const proportionalReturn = poolReturn * (1 - currentBalance.POOL_EQUAL_SHARE)
    * (contribution / poolTotal);
  // Return = poolReturn * (equalShare / players + (1 - equalShare) * contribution share).
  return equalReturn + proportionalReturn;
}

// ─── Sentiment ──────────────────────────────────────────────────────────────
function getSentiment(multiplier) {
  if (multiplier <= 1.3) return 'Depression';
  if (multiplier <= 1.7) return 'Recession';
  if (multiplier <= 2.3) return 'Stable Growth';
  if (multiplier <= 2.8) return 'Boom';
  return 'Overheating';
}
const SENTIMENT_COLORS = {
  Depression: '#ef4444',
  Recession: '#f97316',
  'Stable Growth': '#22c55e',
  Boom: '#3b82f6',
  Overheating: '#a855f7',
};

// ─── Economic Engine ─────────────────────────────────────────────────────────
function updateMultiplier(currentMultiplier, aggregateInvestment, instability, roundNumber, crashThreshold) {
  if (roundNumber <= 2) return { multiplier: 2.5, instability: 0, crashed: false };
  if (roundNumber === 3) return { multiplier: 1.0, instability: 0, crashed: true };
  if (roundNumber === 4) return { multiplier: 1.2, instability: 0, crashed: false };
  if (roundNumber === 5) return { multiplier: 2.0, instability: 0, crashed: false };

  let newMultiplier = currentMultiplier;
  let newInstability = instability;
  let crashed = false;
  const randomShock = (random() - 0.5) * 0.30;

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
function resolveAttack(attacker, defender) {
  const ratio = attacker.military / Math.max(defender.military, 0.1);
  const t = Math.min(1, Math.max(0, (ratio - 0.5) / 1.5));
  const attackerAttrition = attacker.military * (0.40 - 0.30 * t);
  const defenderAttrition = defender.military * (0.10 + 0.30 * t);
  attacker.military = Math.max(0, attacker.military - attackerAttrition);
  defender.military = Math.max(0, defender.military - defenderAttrition);
  let lifestyleLevelsLost = 0;
  if (currentBalance.ATTACK_LIFESTYLE_RATIO > 0
      && ratio >= currentBalance.ATTACK_LIFESTYLE_RATIO) {
    const previousLifestyleLevel = defender.lifestyleLevel;
    defender.lifestyleLevel = Math.max(
      0,
      defender.lifestyleLevel - currentBalance.ATTACK_LIFESTYLE_LEVELS_LOST,
    );
    lifestyleLevelsLost = previousLifestyleLevel - defender.lifestyleLevel;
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
function resolveBankruptcy(player) {
  player.balance = BANKRUPTCY_BAILOUT;
  player.lifestyleLevel = Math.floor(player.lifestyleLevel * (1 - BANKRUPTCY_LIFESTYLE_PENALTY));
  player.military = Math.max(0, player.military * (1 - BANKRUPTCY_MILITARY_PENALTY));
  player.restructuringRoundsLeft = BANKRUPTCY_PENALTY_DURATION;
  player.bankruptcyCount += 1;
  player.neverBankrupt = false;
  if (player.reactiveState) player.reactiveState.hasBankrupted = true;
}

// ─── AI Profiles ─────────────────────────────────────────────────────────────
const AGENT_PROFILES = {
  hawk: {
    id: 'hawk', name: 'Ironhold', color: '#DC2626',
    description: 'A nation that values strength above all',
    economyBase: 0.15, militaryBase: 0.50, lifestyleBase: 0.10,
    maxLifestyle: currentBalance.AI_PROFILE_MAX_LIFESTYLE.hawk, minLifestyle: 0,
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
    maxLifestyle: currentBalance.AI_PROFILE_MAX_LIFESTYLE.spender, minLifestyle: 1,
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
    maxLifestyle: currentBalance.AI_PROFILE_MAX_LIFESTYLE.banker, minLifestyle: 0,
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
    maxLifestyle: currentBalance.AI_PROFILE_MAX_LIFESTYLE.builder, minLifestyle: 1,
    bustEconomyShift: 0.15, bustMilitaryShift: 0.0, bustLifestyleShift: -0.10,
    boomEconomyShift: 0.0, overheatEconomyShift: -0.25, overheatMilitaryShift: 0.05,
    attackWillingness: 0.0,
    threatMilitaryResponse: 0.20,
    reciprocitySensitivity: 0.15,
    postBankruptcyMaxLifestyle: 2,
    austerityDelay: 0,
  },
};

function createReactiveState() {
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

function updateReactiveState(agent, sentiment, lastRoundEvents, lastRoundAllocations) {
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

function computeAgentDecision(agent, gameState, lastRoundEvents, allPlayers) {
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
  econPct += (random() - 0.5) * 0.10;
  milPct += (random() - 0.5) * 0.05;
  lifestylePct += (random() - 0.5) * 0.08;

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
    const nextCost = getUpgradeCost(agent.lifestyleLevel + 1);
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
  if (p.attackWillingness > 0 && agent.military > 3 && random() < p.attackWillingness) {
    const restructuring = allPlayers.filter(p2 => p2.id !== agent.id && p2.restructuringRoundsLeft > 0);
    const rs2 = agent.reactiveState;
    const grudgeTargets = allPlayers.filter(p2 =>
      p2.id !== agent.id && (rs2.grievance[p2.id] || 0) >= 1 && p2.military < agent.military
    );
    const weakest = allPlayers
      .filter(p2 => p2.id !== agent.id && p2.military < agent.military)
      .sort((a, b) => a.military - b.military);

    if (restructuring.length > 0) attackTarget = restructuring[0].id;
    else if (grudgeTargets.length > 0 && (rs2.grievance[grudgeTargets[0].id] || 0) >= 2) attackTarget = grudgeTargets[0].id;
    else if (weakest.length > 0) attackTarget = weakest[0].id;
  }

  return { economy, military, lifestyle, reserves, attackTarget, lifestyleAction };
}

// ─── Player Colors ────────────────────────────────────────────────────────────
const PLAYER_COLOR = '#3B82F6';

// ─── Initial State ─────────────────────────────────────────────────────────────
function createInitialState(playerName, nationName) {
  const crashThreshold = 8 + Math.floor(random() * 5);
  return {
    round: 0,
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
        econBonusVP: 0, milBonusVP: 0,
        neverBankrupt: true, bankruptcyCount: 0, restructuringRoundsLeft: 0,
        profile: null, reactiveState: null,
      },
      {
        id: 1, name: 'Ironhold', nationName: 'Ironhold', isHuman: false,
        balance: 10, military: 0, lifestyleLevel: 0,
        totalEconomyContribution: 0, totalVP: 0, lifestyleVP: 0,
        econBonusVP: 0, milBonusVP: 0,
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

function getPlayerColor(player) {
  if (player.isHuman) return PLAYER_COLOR;
  return player.profile?.color || '#9CA3AF';
}

function getArchetype(humanPlayer, history) {
  const myHistory = history.map(r => r.allocations?.find(a => a.playerId === 0)).filter(Boolean);
  if (myHistory.length === 0) return 'Neutral';
  const avgEcon = myHistory.reduce((s, a) => s + (a.economyPct || 0), 0) / myHistory.length;
  const avgMil = myHistory.reduce((s, a) => s + (a.militaryPct || 0), 0) / myHistory.length;
  const avgLife = myHistory.reduce((s, a) => s + (a.lifestylePct || 0), 0) / myHistory.length;

  if (avgMil > 0.30) return 'Hawk';
  if (avgLife > 0.30) return 'Spender';
  if (avgEcon > 0.45) return 'Builder';
  return 'Banker';
}

// ─── Deep Clone Helper ─────────────────────────────────────────────────────────
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// ─── Main Game Logic ──────────────────────────────────────────────────────────
function pn(num) { return typeof num === 'number' ? +num.toFixed(2) : num; } // pretty number

function awardRoundBonuses(players, getValue, bonuses) {
  const places = [...new Set(players.map(getValue).filter(value => value > 0))]
    .sort((a, b) => b - a)
    .slice(0, 2);
  const awards = new Map(players.map(player => [player.id, 0]));

  // Every player tied at a place receives that place's bonus.
  places.forEach((value, place) => {
    players.filter(player => getValue(player) === value).forEach(player => {
      awards.set(player.id, awards.get(player.id) + bonuses[place]);
    });
  });
  return awards;
}

function processRound(state, humanAllocation) {
  const gs = deepClone(state);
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
    const maintenance = getMaintenanceCost(p.lifestyleLevel);
    p.balance -= (SURVIVAL_TAX + maintenance);
  });
  log.phases.deductions = {
    before: preDeduct,
    deductions: gs.players.map(p => ({
      id: p.id, name: p.name,
      survivalTax: SURVIVAL_TAX,
      maintenance: getMaintenanceCost(p.lifestyleLevel),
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
    const cost = getUpgradeCost(human.lifestyleLevel + 1);
    if (humanLifestyle >= cost) {
      human.lifestyleLevel++;
      human.balance -= cost;
      events.push(`${human.name} upgraded to Lifestyle ${human.lifestyleLevel}`);
    }
  } else if (humanLifestyleAction === 'downgrade' && human.lifestyleLevel > 0) {
    const refund = getDowngradeRefund(human.lifestyleLevel, human.lifestyleLevel - 1);
    human.lifestyleLevel--;
    human.balance += refund;
    events.push(`${human.name} downgraded to Lifestyle ${human.lifestyleLevel}`);
  }

  human.balance -= humanMil;
  human.balance -= humanEcon;

  const humanAvailableStart = Math.max(0, human.balance + humanMil + humanEcon + (humanLifestyleAction === 'upgrade' ? getUpgradeCost(human.lifestyleLevel) : 0));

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
    const decision = computeAgentDecision(agent, gs, gs.lastRoundEvents, gs.players);

    // Apply lifestyle
    if (decision.lifestyleAction === 'upgrade' && agent.lifestyleLevel < 5) {
      const cost = getUpgradeCost(agent.lifestyleLevel + 1);
      agent.lifestyleLevel++;
      agent.balance -= cost;
      events.push(`${agent.name} upgraded to Lifestyle ${agent.lifestyleLevel}`);
    } else if (decision.lifestyleAction === 'downgrade' && agent.lifestyleLevel > 0) {
      const refund = getDowngradeRefund(agent.lifestyleLevel, agent.lifestyleLevel - 1);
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
  const playerReturns = new Map();

  gs.players.forEach(p => {
    const alloc = allAllocations.find(a => a.playerId === p.id);
    const contribution = alloc?.economy ?? 0;
    if (alloc) p.totalEconomyContribution += contribution;
    const playerReturn = getPlayerPoolReturn(poolReturn, poolTotal, contribution);
    playerReturns.set(p.id, playerReturn);
    const ret = p.restructuringRoundsLeft > 0
      ? playerReturn * BANKRUPTCY_EFFICIENCY_PENALTY
      : playerReturn;
    p.balance += ret;
  });

  // Update multiplier
  const { multiplier: newMult, instability: newInst, crashed } = updateMultiplier(
    gs.multiplier, poolTotal, gs.instability, round, gs.crashThreshold
  );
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
      returned: pn(playerReturns.get(p.id) * (p.restructuringRoundsLeft > 0
        ? BANKRUPTCY_EFFICIENCY_PENALTY
        : 1)),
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
    const result = resolveAttack(attacker, defender);
    attackResults.push({ ...atk, ...result });
    const lifestyleDamage = result.lifestyleLevelsLost > 0
      ? `, lifestyle levels lost: ${result.lifestyleLevelsLost}`
      : '';
    events.push(`${attacker.name} attacked ${defender.name}! (ratio: ${result.ratio.toFixed(2)}, plunder: ${result.plunder.toFixed(1)}${lifestyleDamage})`);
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
      lifestyleLevelsLost: r.lifestyleLevelsLost,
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

  log.phases.reserveInterest = {
    rate: currentBalance.RESERVE_INTEREST_RATE,
    cap: currentBalance.RESERVE_INTEREST_CAP,
    players: gs.players.map(p => {
      const balanceBefore = p.balance;
      const interestEarned = balanceBefore > 0
        ? Math.min(balanceBefore * currentBalance.RESERVE_INTEREST_RATE, currentBalance.RESERVE_INTEREST_CAP)
        : 0;
      p.balance += interestEarned;
      return {
        id: p.id,
        name: p.name,
        balanceBefore: pn(balanceBefore),
        interestEarned,
        balanceAfter: pn(p.balance),
      };
    }),
  };

  // Phase 7: VP
  const roundEconBonus = currentBalance.BONUS_MODE === 'round'
    ? awardRoundBonuses(
      gs.players,
      player => allAllocations.find(allocation => allocation.playerId === player.id)?.economy ?? 0,
      currentBalance.ECONOMIC_LEADERSHIP_VP_ROUND,
    )
    : new Map(gs.players.map(player => [player.id, 0]));
  const roundMilBonus = currentBalance.BONUS_MODE === 'round'
    ? awardRoundBonuses(
      gs.players,
      player => player.military,
      currentBalance.MILITARY_SUPREMACY_VP_ROUND,
    )
    : new Map(gs.players.map(player => [player.id, 0]));
  gs.players.forEach(p => {
    const vp = getVpPerRound(p.lifestyleLevel);
    p.totalVP += vp;
    p.lifestyleVP = (p.lifestyleVP || 0) + vp;
    const econBonusVP = roundEconBonus.get(p.id) || 0;
    const milBonusVP = roundMilBonus.get(p.id) || 0;
    p.econBonusVP = (p.econBonusVP || 0) + econBonusVP;
    p.milBonusVP = (p.milBonusVP || 0) + milBonusVP;
    p.totalVP += econBonusVP + milBonusVP;
  });

  log.phases.vp = gs.players.map(p => ({
    id: p.id, name: p.name,
    lifestyleLevel: p.lifestyleLevel,
    vpThisRound: getVpPerRound(p.lifestyleLevel),
    econBonusVPThisRound: roundEconBonus.get(p.id) || 0,
    milBonusVPThisRound: roundMilBonus.get(p.id) || 0,
    totalVP: p.totalVP,
  }));

  log.endState = gs.players.map(p => ({
    id: p.id, name: p.name,
    balance: pn(p.balance),
    military: pn(p.military),
    lifestyleLevel: p.lifestyleLevel,
    totalVP: p.totalVP,
    econBonusVP: p.econBonusVP || 0,
    milBonusVP: p.milBonusVP || 0,
    restructuringRoundsLeft: p.restructuringRoundsLeft,
    neverBankrupt: p.neverBankrupt,
    totalEconomyContribution: p.totalEconomyContribution,
  }));

  // Record allocations for next round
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
      econBonusVP: p.econBonusVP || 0,
      milBonusVP: p.milBonusVP || 0,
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
function computeFinalVP(players) {
  const result = players.map(p => {
    const lifestyleVP = p.lifestyleVP || 0;
    const reserveVP = Math.floor(Math.max(0, p.balance));
    const survivalBonus = p.neverBankrupt ? SURVIVAL_BONUS_VP : 0;
    return {
      id: p.id, name: p.name,
      lifestyleVP, reserveVP, survivalBonus,
      econLeadershipVP: 0, milSupremacyVP: 0, contributionVP: 0,
      econBonusVP: p.econBonusVP || 0,
      milBonusVP: p.milBonusVP || 0,
      totalEconomyContribution: p.totalEconomyContribution,
      military: p.military,
    };
  });

  result.forEach(r => {
    r.contributionVP = Math.floor(
      r.totalEconomyContribution * currentBalance.CONTRIBUTION_VP_PER_TOKEN,
    );
  });

  if (currentBalance.BONUS_MODE === 'end') {
    // Economic leadership
    const byEcon = [...result].sort((a, b) => b.totalEconomyContribution - a.totalEconomyContribution);
    if (byEcon[0]) byEcon[0].econLeadershipVP = ECONOMIC_LEADERSHIP_VP[0];
    if (byEcon[1]) byEcon[1].econLeadershipVP = ECONOMIC_LEADERSHIP_VP[1];

    // Military supremacy
    const byMil = [...result].sort((a, b) => b.military - a.military);
    if (byMil[0]) byMil[0].milSupremacyVP = MILITARY_SUPREMACY_VP[0];
    if (byMil[1]) byMil[1].milSupremacyVP = MILITARY_SUPREMACY_VP[1];
  }

  result.forEach(r => {
    r.totalVP = r.lifestyleVP + r.reserveVP + r.survivalBonus + r.econLeadershipVP
      + r.milSupremacyVP + r.contributionVP + r.econBonusVP + r.milBonusVP;
  });

  return result.sort((a, b) => b.totalVP - a.totalVP);
}


export {
  ACTIVE_PRESET, AGENT_PROFILES, BALANCE_PRESETS, BASE_INCOME, BANKRUPTCY_EFFICIENCY_PENALTY,
  OPTIMAL_INVESTMENT_HIGH, OPTIMAL_INVESTMENT_LOW, SENTIMENT_COLORS,
  SURVIVAL_TAX, TOTAL_ROUNDS, computeFinalVP, createInitialState, deepClone,
  getArchetype, getBalance, getDowngradeRefund, getMaintenanceCost, getPlayerColor,
  getUpgradeCost, getVpPerRound, processRound, setRandom,
  setBalance,
};
