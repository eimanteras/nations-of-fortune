# Nations of Fortune: simulations

## Headless simulator

Run seeded games and write one CSV row per player per game. By default, the `original` preset reproduces the original game balance:

```sh
node scripts/simulate.js --games 1000 --seed 42 --p0 freerider_lifestyle --preset original --out results/example.csv
```

`--games` sets the number of games and `--seed` their starting seed (each game increments it by one). Player 0 strategies are `freerider`, `freerider_lifestyle`, and `cooperator`. `--punisher` enables the hawk target rule. `--preset` accepts `original`, `bausme`, or `v2`. Use `--set key=JSON_VALUE` to override any config key; for example, `--set milPrize=[100,20]`. `--econ-prize 100,50` sets first- and second-place economic leadership awards. `--out` selects a CSV path; its parent folder is created automatically and an existing file is replaced.

Each per-player CSV row includes the game seed, preset and prize conditions, strategy/profile, total VP and components (lifestyle, reserve, survival, contribution, economic leadership, military supremacy), win status, total fund contribution, final military, bankruptcies, received plunder, military lost while attacking, earned interest, and lifestyle levels lost to attacks.

The console summary reports tied-game count and each player's win percentage, mean VP, population VP standard deviation across games, mean contribution, and mean lifestyle levels lost. It also reports:

- `vpRange`: highest minus lowest mean VP among the five players.
- `vpCV`: population standard deviation of the five players' mean VPs divided by their mean.

Each simulation appends its parameters, seed, preset, changed config keys and values, `vpRange`, `vpCV`, and output filename to `results/zurnalas.csv`. The `results/` folder is created automatically. For a sweep, the journal contains a row per prize condition.

Preset balances:

- `original`: default config and original game balance.
- `bausme`: original balance with attacks removing a lifestyle level when the attack ratio is at least 1.5.
- `v2`: increased lifestyle costs and maintenance, modified prizes and VP, reserve interest, and the same attack penalty.

## Economic prize sweep

Compare first place economic leadership prizes using the same seeds for every condition. The second place prize is `Math.floor(first prize / 2)`:

```sh
node scripts/sweep.js --games 1000 --seed 42 --sweep-econ 20,50,100,150,200
```

The sweep prints each prize's five player win percentages, `vpRange`, and `vpCV`, then writes the table to `results/sweep_econ.csv`. The output is replaced on each sweep. To set the prizes directly in a single simulation, use `--econ-prize`, for example `--econ-prize 100,50`.

## Preset ablation

Compare the original and v2 presets with each individual balance group added or removed:

```sh
node scripts/ablation.js --games 1000 --seed 42 --p0 freerider_lifestyle
```

The command runs all 12 variants with the same seeds and writes each player's win percentage and average VP, plus `vpCV`, to `results/ablation.csv`.

## Tests

Run the engine and regression tests with:

```sh
node --test
```

The default-config regression test compares 20 seeded games against the original `master` game logic with the same Mulberry32 random sequence.
