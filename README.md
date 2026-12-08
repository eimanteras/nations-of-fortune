# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Eksperimentų žurnalas ir eksportas

Kiekvienas sėkmingas simuliatoriaus paleidimas prideda eilutę į `results/zurnalas.csv`. Šlavimo bandymai įrašo eilutę kiekvienam parametrų rinkiniui.

PDF diagramoms įdiekite Python biblioteką:

```sh
python -m pip install matplotlib
```

Vieno bandymo lentelę sukurkite taip:

```sh
npm run export -- results/bandymas.csv
```

Šlavimo lentelės ir diagramos sukuriamos taip:

```sh
npm run export -- results/sweep_pool_equal_share.csv
```

Eksportai įrašomi į `kursinis/lenteles` ir `kursinis/paveikslai`. Jei šlavimo faile yra keli skaitiniai parametrai, nurodykite diagramos horizontalios ašies stulpelį naudodami `--x stulpelis`. Jei faile yra `p0Policy`, kiekvienai jo reikšmei sukuriamas atskiras lentelės ir diagramos failas.

## Balanso premijos

`BONUS_MODE` nustato, kada skiriamos ekonomikos ir kariuomenės premijos. Reikšmė `end` palieka ankstesnį elgesį ir premijas skiria žaidimo pabaigoje. Reikšmė `round` jas skiria kiekvieno turo VP etape. Ekonomikos premija priklauso nuo šio turo įnašo, o kariuomenės premija nuo kariuomenės dydžio po mūšių. Nulinė reikšmė premijos negauna. Jei keli žaidėjai užima tą pačią vietą, visi gauna tos vietos premiją.

`ECONOMIC_LEADERSHIP_VP_ROUND` ir `MILITARY_SUPREMACY_VP_ROUND` nustato pirmos ir antros vietos premijas. `v3` naudoja `round` režimą su ekonomikos premijomis `[4, 2]` ir kariuomenės premijomis `[5, 1]`. Turo premijų sumos matomos galutinėje lentelėje ir simuliatoriaus CSV faile.
