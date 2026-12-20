import { DEFAULT_CONFIG } from './gameLogic.js';

const original = {
  ...DEFAULT_CONFIG,
  econPrize: [...DEFAULT_CONFIG.econPrize],
  milPrize: [...DEFAULT_CONFIG.milPrize],
};

export const PRESETS = {
  original,
  bausme: { ...original, attackLifestyleRatio: 1.5 },
  v2: {
    ...original,
    lifestyleCostMult: 2,
    lifestyleMaintMult: 3,
    lifestyleVpMult: 0.6,
    econPrize: [80, 40],
    milPrize: [100, 20],
    vpPerContribution: 0.2,
    reserveInterestRate: 0.1,
    reserveInterestCap: 30,
    attackLifestyleRatio: 1.5,
  },
};
