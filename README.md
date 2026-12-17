# Nations of Fortune: simulations

## Headless simulator

Run seeded games and write one CSV row per player per game:

```sh
node scripts/simulate.js --games 1000 --seed 42 --p0 freerider_lifestyle --punisher --econ-prize 100,50 --out results/example.csv
```

Supported player 0 strategies are `freerider`, `freerider_lifestyle`, and `cooperator`. `--punisher` enables the hawk target rule; `--econ-prize 100,50` sets the first and second place economic leadership awards. Each run appends its command and parameters to `results/zurnalas.csv`.

## Tests

Run the engine tests with:

```sh
node --test
```
