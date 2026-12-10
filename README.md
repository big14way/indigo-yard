# Indigo Yard

Indigo Yard is a browser game where you fold, tie and dip cloth in an indigo vat the way Yoruba adire dyers do, then unfold it to see the pattern your folds made and match what each customer ordered.

Play it: https://opengame.io/g/zp3bsm4jes

It is an entry in OpenGame Game Jam #1, in the Puzzle & casual track.

## How it plays

1. **Fold** the cloth: drag one side across. It folds in half side to side, top to bottom, or corner to corner, and every fold doubles the layers.
2. **Resist** the dye. Whatever is covered stays light.
   - **Knot** and **big knot**: a pebble tied into the cloth. It marks every layer under it.
   - **Cord**: raffia bound right across the packet. It leaves a stripe on every layer.
   - **Stitch**: a sewn line pulled tight. It leaves a thin track between two points.
   - **Paste**: cassava starch brushed on the face you can see. It stays on that one spot of the cloth, so it marks one corner and not its mirror images.
3. **Dip** in the vat. Four dips give the deepest blue. Untie something between dips and that spot comes out pale blue, not white.
4. **Unfold**. The cloth opens fold by fold and is compared with the order. A cloth turned or flipped counts as the same cloth.

There are thirteen orders that introduce the tools one at a time, then walk-in customers who never run out and give no recipe, a cloth of the day that is the same for everyone on a given date, and a free mode with every tool out. Finished cloths hang on the drying line. Progress is kept in the browser.

Keys: `1` to `6` pick a tool, `D` dip, `U` unfold, `Z` undo, `N` new cloth, `B` day book, `M` sound.

## The craft behind it

Adire is indigo resist-dyed cloth made by Yoruba women in south-west Nigeria. The game's tools follow three of its methods: *oniko* (cloth tied or bound with raffia), *alabere* (cloth stitched before dyeing) and *eleko* (starch paste painted or stencilled on one side). The order names and patterns in the game are our own; they are not copies of named traditional designs.

Sources: [Adire (textile art), Wikipedia](https://en.wikipedia.org/wiki/Adire_(textile_art)), [Adire: the Art of Tie and Dye, Google Arts & Culture](https://artsandculture.google.com/story/_QVxsVP8AxQtIw).

## Run it

```sh
npm install
npm run dev     # play at the address it prints
npm test        # folding, dye and order tests
npm run build   # static files in dist/
```

It is plain static files with no server and no login. Away from OpenGame it makes no network calls. On OpenGame it uses the platform's SDK to follow the page's pause and mute buttons and to post the player's earnings to a leaderboard and mark achievements.

## How it is made

- `src/fold.js`: the folding maths. A fold is a mirror line; a point's place in the packet and its layer come from applying each fold in turn.
- `src/dye.js`: what the indigo does. For each point of the cloth, each dip adds dye unless a resist covers it. Also the scoring.
- `src/orders.js`: the orders, each stored as a recipe so the cloth shown is one the yard can really make, and the cloth of the day.
- `src/yard.js`: the yard, built in Three.js.
- `src/sound.js`: all sound, made with the Web Audio API.
- `src/platform.js`: the link to the OpenGame page (pause, mute, leaderboard, achievements). It does nothing anywhere else.
- `src/feats.js`: the ten achievements and when each is earned.
- `src/main.js`: the cloth mesh, the tools and the interface.

Every texture, model and sound is generated in code. There are no image, model or audio files.

Built with [Three.js](https://threejs.org) and [Vite](https://vite.dev). Code written with Claude (Anthropic).
