import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const POOL_EQUAL_SHARES = [1.0, 0.75, 0.5, 0.25, 0.0];
const PLAYER_ZERO_POLICIES = ['freerider', 'freerider_lifestyle'];
const STRATEGIES = ['spender', 'builder', 'freerider', 'freerider_lifestyle', 'hawk', 'banker'];
const CSV_COLUMNS = [
  'poolEqualShare',
  'p0Policy',
  'strategy',
  'winRate',
  'avgVP',
  'avgRank',
  'avgBankruptcies',
  'avgTimesAttacked',
  'avgPlunderLost',
  'avgPoolTotal',
  'avgCrashes',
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
  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'nations-sweep-'));
  const resultRows = [];
  try {
    for (const poolEqualShare of POOL_EQUAL_SHARES) {
      for (const p0Policy of PLAYER_ZERO_POLICIES) {
        const label = `sweep_${poolEqualShare}_${p0Policy}`;
        const detailPath = path.join(tempDirectory, `${label}.csv`);
        const run = spawnSync(process.execPath, [
          'sim/simulate.js',
          '--games', '1000',
          '--seed', '42',
          '--p0', p0Policy,
          '--label', label,
          '--set', `POOL_EQUAL_SHARE=${poolEqualShare}`,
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
        const statsByStrategy = new Map();
        const gameMetrics = new Map();
        for (const player of playerRows) {
          const stats = statsByStrategy.get(player.strategy) || {
            wins: 0,
            totalVP: 0,
            totalRank: 0,
            bankruptcies: 0,
            timesAttacked: 0,
            plunderLost: 0,
            players: 0,
          };
          stats.wins += player.isWinner === 'true' ? 1 : 0;
          stats.totalVP += Number(player.totalVP);
          stats.totalRank += Number(player.rank);
          stats.bankruptcies += Number(player.bankruptcyCount);
          stats.timesAttacked += Number(player.timesAttacked);
          stats.plunderLost += Number(player.totalPlunderLost);
          stats.players++;
          statsByStrategy.set(player.strategy, stats);

          if (!gameMetrics.has(player.game)) {
            gameMetrics.set(player.game, {
              poolTotal: Number(player.averagePoolTotal),
              crashes: Number(player.crashes),
            });
          }
        }
        const averagePoolTotal = average(
          [...gameMetrics.values()].reduce((sum, game) => sum + game.poolTotal, 0),
          gameMetrics.size,
        );
        const averageCrashes = average(
          [...gameMetrics.values()].reduce((sum, game) => sum + game.crashes, 0),
          gameMetrics.size,
        );
        for (const strategy of STRATEGIES) {
          const stats = statsByStrategy.get(strategy);
          if (!stats) continue;
          resultRows.push({
            poolEqualShare,
            p0Policy,
            strategy,
            winRate: (stats.wins / 1000 * 100).toFixed(2),
            avgVP: average(stats.totalVP, stats.players).toFixed(2),
            avgRank: average(stats.totalRank, stats.players).toFixed(2),
            avgBankruptcies: average(stats.bankruptcies, stats.players).toFixed(2),
            avgTimesAttacked: average(stats.timesAttacked, stats.players).toFixed(2),
            avgPlunderLost: average(stats.plunderLost, stats.players).toFixed(2),
            avgPoolTotal: averagePoolTotal.toFixed(2),
            avgCrashes: averageCrashes.toFixed(2),
          });
        }
      }
    }
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }

  const outputPath = path.resolve('results', 'sweep_pool_equal_share.csv');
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
