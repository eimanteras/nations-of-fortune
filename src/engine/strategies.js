import { BASE_INCOME, SURVIVAL_TAX, DEFAULT_CONFIG, getMaintenanceCost, getUpgradeCost } from './gameLogic.js';

export function getAvailableResources(player, config = DEFAULT_CONFIG) {
  return player.balance + BASE_INCOME - SURVIVAL_TAX - getMaintenanceCost(player.lifestyleLevel, config);
}

function noResources() {
  return { economy: 0, military: 0, lifestyle: 0, reserves: 0, attackTarget: null, lifestyleAction: 'maintain' };
}

// Freerider keeps every available token in reserve, contributes nothing, buys no lifestyle, and never attacks.
export function freerider(player, config = DEFAULT_CONFIG) {
  const available = getAvailableResources(player, config);
  if (available <= 0) return noResources();
  return { economy: 0, military: 0, lifestyle: 0, reserves: available, attackTarget: null, lifestyleAction: 'maintain' };
}

// Freerider lifestyle keeps contributions and military at zero, never attacks, and buys one lifestyle level when the upgrade and upkeep are affordable.
export function freerider_lifestyle(player, config = DEFAULT_CONFIG) {
  const available = getAvailableResources(player, config);
  if (available <= 0) return noResources();
  const cost = getUpgradeCost(player.lifestyleLevel + 1, config);
  const canUpgrade = player.lifestyleLevel < 5 && available >= cost;
  return { economy: 0, military: 0, lifestyle: canUpgrade ? cost : 0, reserves: available - (canUpgrade ? cost : 0), attackTarget: null, lifestyleAction: canUpgrade ? 'upgrade' : 'maintain' };
}

// Cooperator contributes half of available tokens to the common fund, keeps the rest from military spending, upgrades lifestyle when affordable, and never attacks.
export function cooperator(player, config = DEFAULT_CONFIG) {
  const cost = getUpgradeCost(player.lifestyleLevel + 1, config);
  const available = getAvailableResources(player, config);
  if (available <= 0) return noResources();
  const economy = Math.floor(available * 0.5);
  const canUpgrade = player.lifestyleLevel < 5 && available - economy >= cost;
  const lifestyle = canUpgrade ? cost : 0;
  return { economy, military: 0, lifestyle, reserves: available - economy - lifestyle, attackTarget: null, lifestyleAction: canUpgrade ? 'upgrade' : 'maintain' };
}

export const STRATEGIES = { freerider, freerider_lifestyle, cooperator };
