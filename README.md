# Prototype Card Game

Prototype Card Game is a web application built with React that allows you to customize game setup and import cards. It provides a drag-and-drop interface for managing different zones of cards, such as deck, hand, play area, and discard pile.

You may customize the Droppable Zones between 
- Stacks 
    - Single Card Face up or Down
- Bar
    - Row of Cards that can default to portrait or landscape
    - Sortable, move cards to different slots
- Shared area
    - Built in: the whole canvas. Drag and drop anywhere; the last card dropped is on top

Card Actions
- Click and Hold to drag cards
- Left Click to turn counter clockwise
- Right Click to turn clockwise
- Card controls: Ctrl/Cmd + click to flip; click to rotate, if switched on in **Settings**
- Hover a card to make it active, then use ← / → (or Q / E) to turn it, ↑ (or W) to reverse it,
  ↓ (or S) to reset its rotation, F to flip it, and A / D to nudge it earlier/later in its zone

Import
- Cards CSV (several may be picked at once), GameSetup, Card Templates, Scenario
- Invalid JSON is ignored and logged to the console. Anything else is taken as is, so a file
  of the wrong shape may leave the table blank

Collaboration
- Create a room and share its code or invite link; everyone in it shares the game and table.
  See [Playing Together](#playing-together)

Data sets
- The app starts with the sandbox: two players, each with a shuffled deck, three cards in hand and
  a discard. Pick another set from **Load**, or link to one with `?data=<name>`, which loads
  `public/data/<name>/`.

View @ [boydbuchanan.github.io/prototype-card-game](https://boydbuchanan.github.io/prototype-card-game/)
---

## Table of Contents

- [Getting Started](#getting-started)
- [Available Scripts](#available-scripts)
- [GameSetup Structure](#gamesetup-structure)
- [How it Works](#how-it-works)
- [Example](#example)
- [Customizing](#customizing)
- [Card Controls](#card-controls)
- [Table Controls](#table-controls)
- [Cards, Zones and Saves](#cards-zones-and-saves)
- [Playing Together](#playing-together)
- [Learn More](#learn-more)

---

## Getting Started

1. **Install dependencies:**
   ```sh
   npm install
   ```

2. **Run the development server** (rooms included):
   ```sh
   npm run dev
   ```
   Open [http://localhost:5173/](http://localhost:5173/) to view it in your browser.

3. **Build and serve for real:**
   ```sh
   npm run build
   npm start
   ```
   One process serves the built site and runs the rooms, on `PORT` (8080).

4. **Run tests:**
   ```sh
   npm test
   ```

Node 22 or newer.

---

## Available Scripts

- `npm run dev` — Runs the Vite dev server, with rooms.
- `npm test` — Runs the Vitest suite.
- `npm run build` — Type-checks, then builds for production into `build/`.
- `npm start` — Serves the build and runs the rooms.
- `npm run preview` — Serves the build alone, without rooms.
- `npm run deploy` — Builds for GitHub Pages (`npm run build:pages`, which serves from
  `/prototype-card-game/`) and publishes `build/`. Pages is static, so rooms do not work there.

---

## GameSetup Structure

A game is described in files that each own one thing. The first three define things; nothing is on
the table until the scenario makes cards of them.

| File | Owns |
|---|---|
| `gameSetup.json` | Zones, deck names, fewest and most players |
| `<deck>.csv` | The cards of one deck |
| `cardTemplates.json` | How a card looks, by `cardType` |
| `scenario.json` | How the table is set up for play |

### gameSetup.json

```ts
interface GameSetup {
  MinPlayers?: number;        // Default 1
  MaxPlayers?: number;        // Default none
  Decks?: string[];           // Each is read from <name>.csv
  SharedZones: RowSetup[];    // Zones in the middle of the table
  PlayerZones: RowSetup[];    // Zones every player is given
  FloatingZones?: RowSetup[]; // Screen-fixed zones, off the table entirely
}

interface RowSetup {
  RowName: string;           // Name of the row (e.g., "Shared", "Player")
  Zones: ZoneSetup[];        // Array of zones in this row
  OnTable?: boolean;         // False hangs the row off the table edge. Default true
}

interface ZoneSetup {
  Name: string;              // Name of the zone (e.g., "Deck", "Hand")
  CardDisplay: CardFace;     // How cards are displayed (FaceUp, FaceDown, Both)
  ZoneType: CardZoneType;    // Stack, Row or Column
  TextPosition?: Position;   // Optional: where the zone label appears
}
```

A zone's id is `RowName-Name` if shared and `Name-playerNumber` if a player's, so player zone
names must be unique across player rows.

### Decks

Each row of a deck's CSV is one card of that deck; repeat a row to have it twice. Only `id`,
`cardName` and `cardType` are fixed, and each deck keeps only its own other columns. Uploading
a CSV replaces the deck of that name.

### scenario.json

`setup` runs, then `start`. In each, `shared` steps run once and then `player` steps run for
every player, with that player's zones.

```json
{
  "name": "Market",
  "players": 2,
  "setup": {
    "shared": [ { "instance": "market", "into": "Market1.Deck" },
                { "instance": "actions", "into": "Shared.Actions" } ],
    "player": [ { "instance": "starter", "into": "Deck" } ]
  },
  "start": {
    "shared": [ { "shuffle": "Market1.Deck" },
                { "move": 3, "from": "Market1.Deck", "to": "Market1.Row" },
                { "shuffle": "Shared.Actions" } ],
    "player": [ { "shuffle": "Deck" },
                { "move": 3, "from": "Deck", "to": "Player.Hand" },
                { "move": 2, "from": "Shared.Actions", "to": "Hand" } ]
  }
}
```

| Step | Does |
|---|---|
| `{ "instance": deck, "into": zone }` | Makes a card of everything in the deck, in that zone |
| `{ "shuffle": zone }` | Shuffles the zone |
| `{ "move": n, "from": zone, "to": zone }` | Takes n cards from the top of one zone to another |

A zone is named by `Name`, `Row.Name`, `Shared.Name` or `Player.Name`; a player's steps look at
their own zones first, and `SharedArea` is the middle of the table. A card takes the face of the
zone it arrives in. A step naming a zone or deck that isn't there is skipped and logged to the
console. `players` is how many play unless the room says otherwise.

---

### Cards are pixels; the table is real

**A card never scales.** It is authored in pixels and always renders at those pixels, whatever
unit the table uses — switching the table from inches to centimetres does not touch it.

**The table is a real measurement**, converted at 100px per inch, so a centimetre is 39.37px
and a 150cm table renders 5906px. Choosing the card's pixel size is therefore what decides how
big a real table looks next to it: at the shipped 250×350px card, a 150cm table is 23 cards
across.

**Size comes from a chart of real dining tables** keyed by shape and seat count, so picking a
shape and the seats is enough — the table steps up as seats are added. Past the largest charted
table it keeps growing the same way: longer but no deeper for a rectangle, wider all round for a
square, a bigger circle for a round table.

Tick **Custom size** to enter your own table. The size is then yours and adding a seat stops
resizing it; clearing the tick hands it back to the chart.

Sizes are whole units, in centimetres by default. Inches are the coarser option, since a whole
inch is a bigger step. Switching unit restates the same table rather than resizing it, give or
take the rounding to whole units.

### On the table, or off it

`OnTable` says whether a row takes up table space. A hand is held rather than laid down, so
`"OnTable": false` hangs that row off the table edge in front of the player, where it occupies
no surface. On-table rows stack inward onto the table from the same edge. `FloatingZones` are off
the table *and* fixed to the screen, for things like a token supply.

---

## Customizing

- Add or remove zones and rows to fit your game’s needs.
- Use **CardDisplay** to control if cards are face up, face down, or both.
- Use **ZoneType** to control how cards are arranged (stacked, in a row, etc).
- **CardRotation** and **TextPosition** are optional for layout tweaks.

---

## Card Controls

Cards are driven by the pointer, with a few keyboard equivalents for whichever card is hovered:

- **Drag** to move a card into a zone, or onto the canvas to put it in the shared area.
- With **Settings > Click to turn cards** on, **left click** rotates counter-clockwise and
  **right click** rotates clockwise. It is off by default, and is your own setting: others in a
  room keep theirs.
- **Ctrl/Cmd + click** flips the card over.
- **Hover** a card to make it active, then **← / →** (or **Q / E**) rotate it the same way the
  mouse does, **↑** (or **W**) reverses it (180°), **↓** (or **S**) resets its rotation to
  upright, **F** flips it, and **A / D** nudge it one slot earlier or later within its own zone.

Rotation is unbounded on purpose — turning a card left from upright animates a quarter turn
rather than three quarters the other way. Rotation, face and position belong to the card's
board state, so a card keeps its orientation when it moves, and **Save > Board** records it.

---

## Table Controls

The table belongs to the room, not to a game: everyone in a room sees the same one, and loading a
game leaves its shape, size and seats alone. It starts as a rectangle. Which seat you view from,
your zoom and your pan are your own.

The panel is at the bottom left. Setting the table up is rare, so it collapses behind
**▸ Table**; **View from** is not, so it stays out:

- **Table** — square, round or rectangle. Anyone may change it.
- **Size − / +** — step to the next smaller or larger table in the chart (`TABLE_CHART` in
  `src/components/Game/units.ts`). It holds until the seats change, which sizes the table for the
  seats again.
- **Custom size** — off by default. Tick it to pick **in / cm** and enter the table's width ×
  length yourself; it then stays that size.
- **Seats** (host) — places to look from. Never fewer than the players.
- **View from** — turn the board so a given seat faces you.

Players take seats in order, so four seats and two players leaves two empty. Seats fill the way
people actually sit down. On a square or round table, one per side before any side doubles up.
On a rectangle, the long sides take two apiece first — so 1–4 sit two and two facing each
other — then the two ends, then the long sides keep growing, with 7 and 8 making it three a
side. An end never takes more than one seat.

The player count starts at the scenario's `players`, or `MinPlayers` if it names none.

**Moving around:** drag the background to pan, or use the wheel. Ctrl/Cmd + wheel zooms, and
**Fit** frames the whole table.

---

## Cards, Zones and Saves

- Every card is in exactly one zone, and a zone's array order is the card order. The shared
  area is the zone with id `SharedArea`; its cards also carry `x`/`y` from the table centre.
- The shared area is the table itself and catches everything: a card being dragged is in it,
  a drag that stops without a drop leaves the card there, and a saved card with no zone, or
  a zone that no longer exists, ends up there.
- A card definition is a row of a deck; a card on the table is an instance of one, with its own id.
  A deck instanced for two players gives each their own cards.
- **Save > Board** writes what is on the table to `board.json`, which **Config > Saved board**
  puts back, with the same game loaded.
- **Save** also hands back the files currently loaded.
- All lasting state lives in `src/store/game.ts` and changes only through its actions.

---

## Playing Together

**Room > Create room** opens a room with your current game and table. Others join with the code
or invite link; anyone who has it can. Joining downloads the room, replacing your own game.

- Anyone can move, turn, flip and shuffle cards, change the table's shape and size, and save.
- A card being dragged answers only to whoever has it.
- **Room > Players** (host, or on your own) sets who is dealt in, within the game's
  `MinPlayers` and `MaxPlayers`. A player added mid-game is set up by the scenario's `player`
  steps and play goes on; a player removed leaves their cards in the shared area, exactly where
  they were.
- Only the host uploads files, uses **Load**, sets **Seats** and **Players**, or uses
  **Room > Reset game**, which runs the loaded scenario again. If the host leaves, someone else becomes host.
- Players are numbered as they arrive and given a colour; change either from the **Room** menu.
- Leaving just ends the connection. Keep playing alone, open a new room, or upload changes.

### Server settings (`.env`)

| Setting | Default | Meaning |
|---|---|---|
| `STUN_URL` | Google's public STUN | Helps browsers connect directly. Comma separated; may be empty |
| `RELAY` | `off` | `on` forwards traffic through the server for players who can't connect directly |
| `PORT` | `8080` | Port for `npm start` |
| `MAX_ROOM_MB` | `10` | Most game files a room may hold |

The server will not start with neither STUN nor relay. Environment variables override `.env`.
For play over the internet, serve it over HTTPS (a hosting platform or reverse proxy), and make
sure the proxy passes WebSocket upgrades on `/ws`.

---

## Learn More

- [Vite documentation](https://vite.dev/guide/)
- [React documentation](https://react.dev/)
