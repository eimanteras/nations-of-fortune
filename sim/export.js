import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const STRATEGY_NAMES = {
  hawk: 'Hawk',
  spender: 'Spender',
  banker: 'Banker',
  builder: 'Builder',
  freerider: 'Free rider',
  freerider_lifestyle: 'Free rider (su gyvenimo lygiu)',
};
const SWEEP_METRICS = new Set([
  'winRate',
  'avgVP',
  'avgRank',
  'avgBankruptcies',
  'avgTimesAttacked',
  'avgPlunderLost',
  'avgPoolTotal',
  'avgCrashes',
  'balanceScore',
  'avgLifestyleLevelsLostToAttacks',
]);

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      value += '"';
      index++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(value);
      value = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index++;
      row.push(value);
      if (row.some(field => field !== '')) rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error('Input CSV contains an unclosed quoted field.');
  if (value !== '' || row.length > 0) {
    row.push(value);
    if (row.some(field => field !== '')) rows.push(row);
  }
  if (rows.length < 2) throw new Error('Input CSV must contain a header and at least one data row.');

  const headers = rows[0];
  if (new Set(headers).size !== headers.length) throw new Error('Input CSV has duplicate column names.');
  return rows.slice(1).map((fields, rowIndex) => {
    if (fields.length !== headers.length) {
      throw new Error(`CSV row ${rowIndex + 2} has ${fields.length} fields; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, index) => [header, fields[index]]));
  });
}

function parseArguments(args) {
  let input;
  let xColumn;
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--x') {
      xColumn = args[index + 1];
      if (!xColumn || xColumn.startsWith('--')) throw new Error('--x requires a sweep parameter column name.');
      index++;
    } else if (argument.startsWith('--')) {
      throw new Error(`Unknown option: ${argument}`);
    } else if (!input) {
      input = argument;
    } else {
      throw new Error(`Unexpected argument: ${argument}`);
    }
  }
  if (!input) throw new Error('Usage: npm run export -- <results.csv> [--x parameterColumn]');
  return { input: path.resolve(input), xColumn };
}

function requiredNumber(value, column) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`Expected a number in CSV column "${column}", received "${value}".`);
  return number;
}

function displayStrategy(strategy) {
  if (STRATEGY_NAMES[strategy]) return STRATEGY_NAMES[strategy];
  const match = strategy.match(/^cooperator_lifestyle_(\d+(?:\.\d+)?)$/);
  if (match) {
    const contribution = (Number(match[1]) * 100).toFixed(0).replace('.', ',');
    return `Bendradarbiautojas (su gyvenimo lygiu, ${contribution} % įnašas)`;
  }
  return strategy;
}

function escapeLatex(text) {
  return String(text).replace(/[\\&%$#_{}~^]/g, character => ({
    '\\': '\\textbackslash{}',
    '&': '\\&',
    '%': '\\%',
    '$': '\\$',
    '#': '\\#',
    '_': '\\_',
    '{': '\\{',
    '}': '\\}',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}',
  })[character]);
}

function decimalComma(value) {
  return requiredNumber(value, 'numeric result').toFixed(1).replace('.', ',');
}

function makeTable(rows) {
  return [
    '\\begin{tabular}{lrrrr}',
    '\\hline',
    'Strategija & Laimėjimai (\\%) & Vid. VP & Vid. vieta & Vid. bankrotai \\\\',
    '\\hline',
    ...rows.map(row => [
      escapeLatex(row.strategy),
      decimalComma(row.winRate),
      decimalComma(row.avgVP),
      decimalComma(row.avgRank),
      decimalComma(row.avgBankruptcies),
    ].join(' & ') + ' \\\\'),
    '\\hline',
    '\\end{tabular}',
    '',
  ].join('\n');
}

function sortStrategies(strategies) {
  const order = ['hawk', 'spender', 'banker', 'builder', 'freerider', 'freerider_lifestyle'];
  return strategies.sort((left, right) => {
    const leftIndex = order.indexOf(left);
    const rightIndex = order.indexOf(right);
    if (leftIndex >= 0 || rightIndex >= 0) {
      return (leftIndex < 0 ? order.length : leftIndex) - (rightIndex < 0 ? order.length : rightIndex);
    }
    return left.localeCompare(right);
  });
}

function singleRunRows(records) {
  const games = new Set();
  const stats = new Map();
  for (const record of records) {
    for (const column of ['game', 'strategy', 'rank', 'totalVP', 'bankruptcyCount', 'isWinner']) {
      if (record[column] === undefined) throw new Error(`Single-run CSV is missing the "${column}" column.`);
    }
    games.add(record.game);
    const current = stats.get(record.strategy) || {
      wins: 0,
      totalVP: 0,
      totalRank: 0,
      bankruptcies: 0,
      players: 0,
    };
    current.wins += record.isWinner.toLowerCase() === 'true' ? 1 : 0;
    current.totalVP += requiredNumber(record.totalVP, 'totalVP');
    current.totalRank += requiredNumber(record.rank, 'rank');
    current.bankruptcies += requiredNumber(record.bankruptcyCount, 'bankruptcyCount');
    current.players++;
    stats.set(record.strategy, current);
  }
  return sortStrategies([...stats.keys()]).map(strategy => {
    const current = stats.get(strategy);
    return {
      strategy: displayStrategy(strategy),
      winRate: (current.wins / games.size) * 100,
      avgVP: current.totalVP / current.players,
      avgRank: current.totalRank / current.players,
      avgBankruptcies: current.bankruptcies / current.players,
    };
  });
}

function getSweepXColumn(records, headers, requestedColumn) {
  if (requestedColumn) {
    if (!headers.includes(requestedColumn)) {
      throw new Error(`Sweep CSV does not contain the requested x-axis column "${requestedColumn}".`);
    }
    return requestedColumn;
  }

  const candidates = headers.filter(header => (
    header !== 'strategy'
    && header !== 'p0Policy'
    && !SWEEP_METRICS.has(header)
    && records.every(record => record[header] !== '' && Number.isFinite(Number(record[header])))
  ));
  if (candidates.length !== 1) {
    throw new Error(
      `Could not choose one sweep parameter for the x-axis. Use --x with one of: ${candidates.join(', ') || 'none found'}.`,
    );
  }
  return candidates[0];
}

function getPolicyLabel(policy) {
  return policy ? `_${policy.replace(/[^a-zA-Z0-9_-]/g, '_')}` : '';
}

function sweepGroups(records, xColumn) {
  const policies = [...new Set(records.map(record => record.p0Policy || ''))];
  return policies.map(policy => {
    const policyRecords = records.filter(record => (record.p0Policy || '') === policy);
    const xValues = [...new Set(policyRecords.map(record => (
      requiredNumber(record[xColumn], xColumn)
    )))].sort((left, right) => left - right);
    const grouped = new Map();
    for (const record of policyRecords) {
      for (const column of ['strategy', 'winRate', 'avgVP', 'avgRank', 'avgBankruptcies']) {
        if (record[column] === undefined) throw new Error(`Sweep CSV is missing the "${column}" column.`);
      }
      const key = `${record[xColumn]}\0${record.strategy}`;
      const current = grouped.get(key) || {
        strategy: record.strategy,
        x: requiredNumber(record[xColumn], xColumn),
        winRate: 0,
        avgVP: 0,
        avgRank: 0,
        avgBankruptcies: 0,
        rows: 0,
      };
      for (const column of ['winRate', 'avgVP', 'avgRank', 'avgBankruptcies']) {
        current[column] += requiredNumber(record[column], column);
      }
      current.rows++;
      grouped.set(key, current);
    }
    const points = [...grouped.values()].map(point => ({
      ...point,
      winRate: point.winRate / point.rows,
      avgVP: point.avgVP / point.rows,
      avgRank: point.avgRank / point.rows,
      avgBankruptcies: point.avgBankruptcies / point.rows,
    }));
    return { policy, xValues, points };
  });
}

function sweepTableRows(group, xColumn) {
  return group.points
    .sort((left, right) => (
      left.x - right.x || sortStrategies([left.strategy, right.strategy]).indexOf(left.strategy)
        - sortStrategies([left.strategy, right.strategy]).indexOf(right.strategy)
    ))
    .map(point => ({
      ...point,
      strategy: `${displayStrategy(point.strategy)} (${xColumn}=${String(point.x).replace('.', ',')})`,
    }));
}

function makeChartPayload(group, xColumn) {
  const strategies = sortStrategies([...new Set(group.points.map(point => point.strategy))]);
  return {
    xLabel: xColumn === 'poolEqualShare'
      ? 'POOL_EQUAL_SHARE reikšmė'
      : `${xColumn.replace(/([a-z])([A-Z])/g, '$1 $2')} reikšmė`,
    series: strategies.map(strategy => ({
      name: displayStrategy(strategy),
      points: group.points
        .filter(point => point.strategy === strategy)
        .map(point => ({ x: point.x, y: point.winRate }))
        .sort((left, right) => left.x - right.x),
    })),
  };
}

async function writeChart(payload, outputPath) {
  const scriptPath = fileURLToPath(new URL('./export-chart.py', import.meta.url));
  const result = spawnSync('python', [scriptPath, outputPath], {
    encoding: 'utf8',
    input: JSON.stringify(payload),
  });
  if (result.error) {
    throw new Error(`Could not start Python. Install Python and matplotlib with "python -m pip install matplotlib". ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `Could not create the chart. Install matplotlib with "python -m pip install matplotlib".\n${result.stderr || result.stdout}`,
    );
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const contents = await readFile(options.input, 'utf8');
  const lines = contents.split(/\r?\n/);
  const headers = lines[0].split(',');
  const records = parseCsv(contents);
  const baseName = path.basename(options.input, path.extname(options.input));
  const tableDirectory = path.resolve('kursinis', 'lenteles');
  await mkdir(tableDirectory, { recursive: true });

  if (headers.includes('game')) {
    const tablePath = path.join(tableDirectory, `${baseName}.tex`);
    await writeFile(tablePath, makeTable(singleRunRows(records)), 'utf8');
    console.log(`LaTeX table written to ${tablePath}`);
    return;
  }

  if (!headers.includes('strategy') || !headers.includes('winRate')) {
    throw new Error('Input CSV is neither a detailed single-run CSV nor a sweep CSV.');
  }
  const xColumn = getSweepXColumn(records, headers, options.xColumn);
  const groups = sweepGroups(records, xColumn);
  const chartDirectory = path.resolve('kursinis', 'paveikslai');
  await mkdir(chartDirectory, { recursive: true });

  for (const group of groups) {
    const suffix = getPolicyLabel(group.policy);
    const tablePath = path.join(tableDirectory, `${baseName}${suffix}.tex`);
    const chartPath = path.join(chartDirectory, `${baseName}${suffix}.pdf`);
    await writeFile(tablePath, makeTable(sweepTableRows(group, xColumn)), 'utf8');
    await writeChart(makeChartPayload(group, xColumn), chartPath);
    console.log(`LaTeX table written to ${tablePath}`);
    console.log(`Chart written to ${chartPath}`);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
