# Nations of Fortune: simulations

## Headless simulator

Run seeded games and write one CSV row per player per game:

```sh
node scripts/simulate.js --games 1000 --seed 42 --p0 freerider_lifestyle --punisher --econ-prize 100,50 --out results/example.csv
```

`--games` sets the number of games and `--seed` their starting seed (each game increments it by one). Player 0 strategies are `freerider`, `freerider_lifestyle`, and `cooperator`. `--punisher` enables the hawk target rule. `--econ-prize 100,50` sets the first and second place economic leadership awards. `--out` selects a CSV path; its parent folder is created automatically and an existing file is replaced.

Each per-player CSV row includes the game seed and conditions, strategy/profile, total VP and components (lifestyle, reserve, survival, economic leadership, military supremacy), win status, total fund contribution, final military, bankruptcies, received plunder, and military lost while attacking.

The console summary reports each player's win percentage, mean VP, population VP standard deviation across games, and mean contribution. It also reports:

- `vpRange`: highest minus lowest mean VP among the five players.
- `vpCV`: population standard deviation of the five players' mean VPs divided by their mean.

Each simulation appends its parameters, seed, `vpRange`, `vpCV`, and output filename to `results/zurnalas.csv`. The `results/` folder is created automatically. For a sweep, the journal contains a row per prize condition.

## Economic prize sweep

Compare first place economic leadership prizes using the same seeds for every condition. The second place prize remains at its default value of 10:

```sh
node scripts/sweep.js --games 1000 --seed 42 --sweep-econ 20,50,100,150,200
```

The sweep prints each prize's five player win percentages, `vpRange`, and `vpCV`, then writes the table to `results/sweep_econ.csv`. The output is replaced on each sweep.

## Tests

Run the engine and regression tests with:

```sh
node --test
```

The default-config regression test compares 20 seeded games against the original `master` game logic with the same Mulberry32 random sequence.
