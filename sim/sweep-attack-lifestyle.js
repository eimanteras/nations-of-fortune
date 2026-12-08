import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const GAMES = 1000;
const SEED = 42;
const RATIOS = [0, 1.5, 2, 3];
const LEVELS_LOST = [1, 2];
const STRATEGIES = ['spender', 'builder', 'freerider_lifestyle', 'hawk', 'banker'];
const CSV_COLUMNS = [
  'attackLifestyleRatio',
  'attackLifestyleLevelsLost',
  'strategy',
  'winRate',
  'balanceScore',
  'avgLifestyleLevelsLostToAttacks',
  'avgTimesAttacked',
];

function parseCsvRow(line) {
  const fields = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') {
      value += '"';
      index++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      fields.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  fields.push(value);
  return fields;
}

function csvValue(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function average(total, count) {
  return count ? total / count : 0;
}

async function main() {
  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'attack-lifestyle-sweep-'));
  const resultRows = [];
  try {
    for (const attackLifestyleRatio of RATIOS) {
      for (const attackLifestyleLevelsLost of LEVELS_LOST) {
        const label = `attack_lifestyle_${attackLifestyleRatio}_${attackLifestyleLevelsLost}`;
        const detailPath = path.join(tempDirectory, `${label}.csv`);
        const run = spawnSync(process.execPath, [
          'sim/simulate.js',
          '--games', String(GAMES),
          '--seed', String(SEED),
          '--preset', 'original',
          '--p0', 'freerider_lifestyle',
          '--label', label,
          '--set', `ATTACK_LIFESTYLE_RATIO=${attackLifestyleRatio}`,
          '--set', `ATTACK_LIFESTYLE_LEVELS_LOST=${attackLifestyleLevelsLost}`,
          '--out', detailPath,
        ], { encoding: 'utf8' });
        if (run.error) throw run.error;
        if (run.status !== 0) {
          throw new Error(`Sweep run failed for ${label}:\n${run.stderr || run.stdout}`);
        }

        const lines = (await readFile(detailPath, 'utf8')).trimEnd().split(/\r?\n/);
        const columns = parseCsvRow(lines.shift());
        const playerRows = lines.map(line => {
          const values = parseCsvRow(line);
          return Object.fromEntries(columns.map((column, index) => [column, values[index]]));
        });
        const statsByStrategy = new Map(STRATEGIES.map(strategy => [strategy, {
          wins: 0,
          lifestyleLevelsLost: 0,
          timesAttacked: 0,
          players: 0,
        }]));

        for (const player of playerRows) {
          const stats = statsByStrategy.get(player.strategy);
          if (!stats) throw new Error(`Unexpected strategy in simulation output: ${player.strategy}`);
          stats.wins += player.isWinner === 'true' ? 1 : 0;
          stats.lifestyleLevelsLost += Number(player.lifestyleLevelsLostToAttacks);
          stats.timesAttacked += Number(player.timesAttacked);
          stats.players++;
        }

        const winRates = STRATEGIES.map(strategy => {
          const stats = statsByStrategy.get(strategy);
          if (stats.players !== GAMES) {
            throw new Error(`Expected ${GAMES} players for ${strategy}, found ${stats.players}`);
          }
          return (stats.wins / GAMES) * 100;
        });
        const balanceScore = 100 - (Math.max(...winRates) - Math.min(...winRates));

        STRATEGIES.forEach((strategy, index) => {
          const stats = statsByStrategy.get(strategy);
          resultRows.push({
            attackLifestyleRatio,
            attackLifestyleLevelsLost,
            strategy,
            winRate: winRates[index].toFixed(2),
            balanceScore: balanceScore.toFixed(2),
            avgLifestyleLevelsLostToAttacks: average(
              stats.lifestyleLevelsLost,
              stats.players,
            ).toFixed(2),
            avgTimesAttacked: average(stats.timesAttacked, stats.players).toFixed(2),
          });
        });
      }
    }
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }

  const outputPath = path.resolve('results', 'sweep_attack_lifestyle.csv');
  await writeFile(outputPath, [
    CSV_COLUMNS.join(','),
    ...resultRows.map(row => CSV_COLUMNS.map(column => csvValue(row[column])).join(',')),
    '',
  ].join('\n'), 'utf8');
  console.log(`Sweep CSV written to ${outputPath}`);
  console.table(resultRows);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
