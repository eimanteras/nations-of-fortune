import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const PLAYER_NAMES = ['Laisvasis keleivis', 'Vanagas', 'Išlaidautojas', 'Bankininkas', 'Statytojas'];
const MAIN_CONDITIONS = [
  { key: 'original', label: 'Originalas' },
  { key: 'bausme', label: 'Bausmė' },
  { key: 'v2', label: 'V2' },
];
const ABLATION_ORDER = [
  'original', 'v2',
  'original+A', 'original+B', 'original+C', 'original+D', 'original+E',
  'v2-A', 'v2-B', 'v2-C', 'v2-D', 'v2-E',
];
const OUT_DIR = 'kursinis';
const RESULTS_DIR = 'results';

function parseCsvLine(line) {
  const cells = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const character = line[i];
    if (quoted && character === '"' && line[i + 1] === '"') {
      value += '"';
      i++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      cells.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  cells.push(value);
  return cells;
}

async function readCsv(file) {
  const content = await readFile(file, 'utf8');
  const [headerLine, ...lines] = content.trimEnd().split(/\r?\n/);
  const headers = parseCsvLine(headerLine);
  return lines.map(line => Object.fromEntries(parseCsvLine(line).map((value, index) => [headers[index], value])));
}

function number(row, field) {
  const value = Number(row[field]);
  assert.ok(Number.isFinite(value), `Invalid number in ${field}: ${row[field]}`);
  return value;
}

function rounded(value, digits = 1) {
  const scale = 10 ** digits;
  return Math.round(Number(value) * scale + 1e-9) / scale;
}

function formatNumber(value, digits = 1) {
  return rounded(value, digits).toFixed(digits).replace('.', ',');
}

function formatPercent(value) {
  return formatNumber(value, 1);
}

function formatCv(value) {
  return formatNumber(value, 2);
}

function formatPlotNumber(value) {
  return rounded(value, 1).toFixed(1);
}

function generatedComment(command, commit) {
  return `% Generavimo komanda: ${command}\n% Kodo commit: ${commit} (generatoriaus pakeitimai darbinėje kopijoje, necommitinti)\n`;
}

function tableFile({ command, commit, caption, label, columnSpec, header, rows, extra = '' }) {
  return `${generatedComment(command, commit)}${extra}\\begin{table}[h]\n\\centering\n\\caption{${caption}}\n\\label{${label}}\n\\begin{tabular}{${columnSpec}}\n\\hline\n${header}\\hline\n${rows.map(row => `${row} \\\\\n\\hline`).join('\n')}\n\\end{tabular}\n\\end{table}\n`;
}

export async function exportLatex() {
  const conditions = await readCsv(path.join(RESULTS_DIR, 'final_conditions.csv'));
  const ablation = await readCsv(path.join(RESULTS_DIR, 'final_ablation.csv'));
  const robustness = await readCsv(path.join(RESULTS_DIR, 'final_robustness.csv'));
  assert.equal(conditions.length, 15, 'Expected 3 conditions x 5 players');
  assert.equal(ablation.length, 60, 'Expected 12 ablation variants x 5 players');
  assert.equal(robustness.length, 10, 'Expected 2 robustness seeds x 5 players');

  const conditionsByName = new Map(MAIN_CONDITIONS.map(({ key }) => [
    key,
    conditions.filter(row => row.condition === key).sort((a, b) => number(a, 'playerId') - number(b, 'playerId')),
  ]));
  for (const [condition, rows] of conditionsByName) assert.equal(rows.length, 5, `${condition}: expected 5 players`);

  const conditionHeader = [
    ` & ${MAIN_CONDITIONS.map(({ key }) => `\\multicolumn{2}{|c|}{\\texttt{${key}}}`).join(' & ')} \\\\`,
    `\\textbf{Žaidėjas} & ${MAIN_CONDITIONS.flatMap(() => ['\\textbf{Laim., \\%}', '\\textbf{Vid. VP (×3)}']).join(' & ')} \\\\`,
  ].join('\n') + '\n';
  const conditionRows = PLAYER_NAMES.map((name, playerId) => [
    `\\textbf{${name}}`,
    ...MAIN_CONDITIONS.flatMap(({ key }) => {
      const row = conditionsByName.get(key)[playerId];
      return [formatPercent(number(row, 'winsPct')), formatNumber(number(row, 'averageVP'))];
    }),
  ].join(' & '));
  const metricRows = [
    ['VP imties plotis', 'vpRange'],
    ['CV', 'vpCV'],
    ['Lygiosios, partijų sk.', 'drawGames'],
  ].map(([label, field]) => [
    `\\multicolumn{1}{|l|}{\\textbf{${label}}}`,
    ...MAIN_CONDITIONS.flatMap(({ key }) => {
      const value = number(conditionsByName.get(key)[0], field);
      return [`\\multicolumn{2}{c|}{${field === 'drawGames' ? String(value) : field === 'vpCV' ? formatCv(value) : formatNumber(value)}}`];
    }),
  ].join(' & '));
  const conditionsTex = tableFile({
    command: 'node scripts/export-latex.js',
    commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(),
    caption: 'Žaidėjų rezultatai pagal sąlygą',
    label: 'tab:rezultatai',
    columnSpec: '|l|r|r|r|r|r|r|',
    header: conditionHeader,
    rows: [...conditionRows, ...metricRows],
  });

  const ablationByName = new Map(ablation.map(row => [row.condition, row]));
  for (const variant of ABLATION_ORDER) assert.ok(ablationByName.has(variant), `Missing ablation variant: ${variant}`);
  const ablationHeader = [
    '\\textbf{Variantas}',
    ...PLAYER_NAMES.map(name => `\\multicolumn{1}{|c|}{\\shortstack{\\textbf{${name}}\\\\\\textbf{laim., \\%}}}`),
    '\\textbf{CV}',
  ].join(' & ') + ' \\\\\n';
  const ablationRows = ABLATION_ORDER.map(variant => {
    const rows = ablation.filter(row => row.condition === variant).sort((a, b) => number(a, 'playerId') - number(b, 'playerId'));
    assert.equal(rows.length, 5, `${variant}: expected 5 players`);
    const condition = rows[0];
    return [
      `\\texttt{${variant}}`,
      ...rows.map(row => formatPercent(number(row, 'winsPct'))),
      formatCv(number(condition, 'vpCV')),
    ].join(' & ');
  });
  const ablationTex = tableFile({
    command: 'node scripts/export-latex.js',
    commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(),
    caption: 'Balanso grupių abliacijos rezultatai',
    label: 'tab:abliacija',
    columnSpec: '|l|>{\\centering\\arraybackslash}p{1.7cm}|>{\\centering\\arraybackslash}p{1.7cm}|>{\\centering\\arraybackslash}p{1.7cm}|>{\\centering\\arraybackslash}p{1.7cm}|>{\\centering\\arraybackslash}p{1.7cm}|r|',
    header: ablationHeader,
    rows: ablationRows,
    extra: '% Reikalinga \\usepackage{array}.\n',
  });

  const allRows = [...conditions, ...ablation, ...robustness];
  const detailRows = allRows.map(row => {
    const playerId = number(row, 'playerId');
    return [
      `\\texttt{${row.condition}}`,
      PLAYER_NAMES[playerId],
      formatNumber(number(row, 'vpStdDev')),
      formatNumber(number(row, 'averageContribution')),
      formatNumber(number(row, 'averageLifestyleLevelsLost')),
      formatNumber(number(row, 'averagePlunderReceived')),
    ].join(' & ');
  });
  const detailHeader = ['\\textbf{Sąlyga}', '\\textbf{Žaidėjas}', '\\textbf{VP SD}', '\\textbf{Vid. įnašas}', '\\textbf{Prarasti lygiai}', '\\textbf{Vid. grobis}'].join(' & ') + ' \\\\\n';
  const appendixTex = tableFile({
    command: 'node scripts/export-latex.js',
    commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(),
    caption: 'Papildomi žaidėjų rezultatų rodikliai',
    label: 'tab:priedas',
    columnSpec: '|l|l|r|r|r|r|',
    header: detailHeader,
    rows: detailRows,
  });

  const robustnessConditions = [
    { seed: 42, rows: conditionsByName.get('v2') },
    ...[123, 7].map(seed => ({
      seed,
      rows: robustness.filter(row => number(row, 'seed') === seed)
        .sort((a, b) => number(a, 'playerId') - number(b, 'playerId')),
    })),
  ];
  const robustnessHeader = [
    '\\textbf{Seed}',
    ...PLAYER_NAMES.map(name => `\\shortstack{\\textbf{${name}}\\\\\\textbf{laim., \\%}}`),
    '\\textbf{VP imties plotis}',
    '\\textbf{CV}',
  ].join(' & ') + ' \\\\\n';
  const robustnessRows = robustnessConditions.map(({ seed, rows }) => {
    assert.equal(rows.length, 5, `Seed ${seed}: expected 5 players`);
    const first = rows[0];
    return [
      `\\texttt{${seed}}`,
      ...rows.map(row => formatPercent(number(row, 'winsPct'))),
      formatNumber(number(first, 'vpRange')),
      formatCv(number(first, 'vpCV')),
    ].join(' & ');
  });
  const robustnessTex = tableFile({
    command: 'node scripts/export-latex.js',
    commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(),
    caption: 'V2 rezultatų patvarumas pagal pradinį seed',
    label: 'tab:patvarumas',
    columnSpec: '|l|r|r|r|r|r|r|r|',
    header: robustnessHeader,
    rows: robustnessRows,
  });

  const playerSeries = PLAYER_NAMES.map((name, playerId) => {
    const points = MAIN_CONDITIONS.map(({ key }) => {
      const row = conditionsByName.get(key)[playerId];
      return `(${key},${formatPlotNumber(number(row, 'winsPct'))})`;
    });
    return `\\addplot coordinates { ${points.join(' ')} };\n\\addlegendentry{${name}}\n`;
  }).join('');
  const figureTex = `${generatedComment('node scripts/export-latex.js', execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim())}% Reikalinga \\usepackage{pgfplots}; \\pgfplotsset{compat=1.18}.\n\\begin{figure}[h]\n\\centering\n\\begin{tikzpicture}\n\\begin{axis}[\nybar,\nbar width=10pt,\nwidth=15.5cm,\nheight=8cm,\nymin=0,\nymax=100,\n  ylabel={Laimėjimai, \\%},\nxlabel={Sąlyga},\nsymbolic x coords={original,bausme,v2},\nxticklabels={\\texttt{original},\\texttt{bausme},\\texttt{v2}},\nxtick=data,\nenlarge x limits=0.25,\nlegend columns=3,\nlegend style={at={(0.5,1.02)},anchor=south},\nymajorgrids=true,\n]\n${playerSeries}\\end{axis}\n\\end{tikzpicture}\n\\caption{Žaidėjų laimėjimų dalis pagal sąlygą}\n\\label{fig:laimejimai}\n\\end{figure}\n`;

  await mkdir(OUT_DIR, { recursive: true });
  const outputs = [
    ['lentele_salygos.tex', conditionsTex],
    ['lentele_abliacija.tex', ablationTex],
    ['lentele_priedas.tex', appendixTex],
    ['lentele_patvarumas.tex', robustnessTex],
    ['paveikslas_laimejimai.tex', figureTex],
  ];
  for (const [file, contents] of outputs) {
    await writeFile(path.join(OUT_DIR, file), contents, 'utf8');
    console.log(`Wrote ${path.join(OUT_DIR, file)} (${contents.length} chars)`);
  }
  return outputs.map(([file]) => path.join(OUT_DIR, file));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await exportLatex(); } catch (error) { console.error(error); process.exitCode = 1; }
}
