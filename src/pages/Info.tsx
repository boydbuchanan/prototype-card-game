import React from "react";

const InfoPage: React.FC = () => (
  <div className="info-container">
    <h1>Prototype Card Game</h1>
    <p>
      Drag-and-drop card prototyping. Four files describe a game, and each owns a different
      concern — so you can change the board without touching the cards, or restyle the cards
      without touching either.
    </p>

    <h2>The four files</h2>
    <table className="info-table">
      <thead>
        <tr><th>File</th><th>Owns</th><th>Upload as</th></tr>
      </thead>
      <tbody>
        <tr><td><code>gameSetup.json</code></td><td>Zones, deck names, fewest and most players</td><td>GameSetup JSON</td></tr>
        <tr><td><code>cardTemplates.json</code></td><td>How a card looks</td><td>Card Templates</td></tr>
        <tr><td><code>&lt;deck&gt;.csv</code></td><td>What cards each deck holds</td><td>Cards CSV</td></tr>
        <tr><td><code>scenario.json</code></td><td>How the table is set up for play</td><td>Scenario</td></tr>
      </tbody>
    </table>
    <p>
      The table starts with a deck each to play with: pick another set from <b>Load</b> or upload
      your own files. Files are read in your browser; in a room they go to the other players. The
      first two files define things; nothing is on the table until the scenario makes cards of them.
    </p>

    <h2>gameSetup.json</h2>
    <pre className="info-pre">{`{
  "MinPlayers": 1,
  "MaxPlayers": 4,
  "Decks": ["starter", "market", "actions"],
  "SharedZones": [
    { "RowName": "Shared", "Zones": [
      { "Name": "Play", "CardDisplay": "both",     "ZoneType": 1, "TextPosition": "top" },
      { "Name": "Deck", "CardDisplay": "faceDown", "ZoneType": 0, "TextPosition": "top" }
    ]}
  ],
  "PlayerZones": [
    { "RowName": "Player", "OnTable": false, "Zones": [
      { "Name": "Hand", "CardDisplay": "both", "ZoneType": 1, "TextPosition": "left" }
    ]}
  ]
}`}</pre>
    <p>
      <b>A card never scales:</b> it is authored in pixels and always renders at those pixels,
      so choosing the card's size is what decides how large a real table looks beside it. The
      table itself is not part of the setup; see <b>Table controls</b> below.
    </p>
    <p>
      <b><code>OnTable</code> says whether a row takes up table space.</b> A hand is held, not
      laid down, so <code>"OnTable": false</code> hangs that row off the table edge in front of
      the player where it occupies no surface — its top edge sits exactly on the table's edge.
      On-table rows stack inward from that same edge, held an inch clear of it so they rest on
      the surface rather than the rim, which matters most on a round table. A row is on
      the table unless it says otherwise.
    </p>
    <p>
      <b>ZoneType is a number:</b> <code>0</code> Stack (shows the top card only),{" "}
      <code>1</code> Row (ordered left to right), <code>2</code> Column (ordered top to
      bottom). To place a card anywhere, drop it on the canvas outside these zones: that is
      the built-in <b>shared area</b> (id <code>SharedArea</code>), where the last card dropped
      is on top. <b>CardDisplay</b> is <code>"faceUp"</code>, <code>"faceDown"</code>{" "}
      or <code>"both"</code>, and sets which way up a card starts.
    </p>
    <p>
      <b>Zone ids.</b> A shared zone's id is <code>RowName-Name</code>; a player zone's is{" "}
      <code>Name-playerNumber</code>, so player zone
      names must be unique across all player rows.
    </p>

    <h2>Decks</h2>
    <p>
      Each name in <code>Decks</code> is a CSV of the same name: <code>starter</code> is{" "}
      <code>starter.csv</code>. Uploading a CSV replaces the deck of that name.
    </p>
    <pre className="info-pre">{`id,cardName,cardType,state,left,right,explain
1,Hammer,Item,Inactive,Equip,Swing,3 damage to one target`}</pre>
    <p>
      Only <code>id</code>, <code>cardName</code> and <code>cardType</code> are fixed. Every other
      column is yours, and each deck carries only its own: a card template pulls a column by name.
      Each row is one card of the deck, so repeat a row to have it twice. Cards carry no styling
      and no position — those live in the template and the scenario.
    </p>

    <h2>cardTemplates.json</h2>
    <p>
      Templates are keyed by <code>cardType</code>, with <code>default</code> used for any type
      that has none. A template is a list of regions; a region is a rect on the card that draws
      a background and, optionally, text from one column.
    </p>
    <pre className="info-pre">{`{
  "card": { "width": 146, "height": 220, "radius": 8 },
  "styles": { "active": { "bg": "#E8791A", "color": "#1A0F04", "weight": 600 } },
  "templates": {
    "Item": {
      "frame": "frames/item.svg",
      "regions": [
        { "rect": [12, 0, 76, 8], "rotate": 180, "column": "state", "style": "active" },
        { "rect": [0, 8, 13, 62], "rotate": 90,  "column": "left",  "style": "active" }
      ]
    }
  }
}`}</pre>
    <p>
      <code>rect</code> is <code>[x, y, w, h]</code> as a percentage of the card. Regions draw
      in order, so later ones paint over earlier ones. Style properties — <code>bg</code>,{" "}
      <code>color</code>, <code>size</code>, <code>weight</code>, <code>align</code>,{" "}
      <code>radius</code> (corner radius in px) — can be
      named in <code>styles</code>, written inline, or set on the region to override it. Text
      always wraps.
    </p>
    <p>
      <b>Choosing a style per card.</b> A style name may contain <code>{"{column}"}</code>, which
      becomes that card's cell in the column: <code>"style": "{"{t1}"}"</code> uses the style
      named by the card's <code>t1</code> value. An empty or unknown value finds no style.
    </p>
    <p>
      <b>Shapes.</b> A style with <code>shape</code> draws a built-in shape as the region's
      background, fitted and centred without stretching: <code>circle</code>,{" "}
      <code>square</code>, <code>triangle</code>, <code>diamond</code>, <code>pentagon</code>,{" "}
      <code>hexagon</code>, <code>octagon</code>, <code>heart</code>, <code>star4</code>,{" "}
      <code>star5</code>, <code>star6</code>, <code>chevron</code>, <code>arrow</code>,{" "}
      <code>gonfalon</code> and <code>pennon</code>. Add <code>fill</code>, <code>stroke</code>{" "}
      (defaults to <code>color</code>), <code>strokeWidth</code>, and <code>orientation</code>{" "}
      (<code>up</code>, <code>right</code>, <code>down</code>, <code>left</code>). Any other{" "}
      <code>bg</code> is an image or colour that loads as is.
    </p>
    <p>
      <b>The template draws the whole card.</b> Nothing is painted underneath it — no border,
      no background, no rounded corner unless <code>card.radius</code> asks for one. A{" "}
      <code>bg</code> (and the card <code>frame</code>) is either an image URL or a CSS colour
      or gradient; an SVG is linked like any other image, so put it in <code>public/</code> and
      reference it by path.
    </p>
    <p>
      <b>Border.</b> <code>card.stroke</code> (a colour) draws a line round the outside of every
      card, face up or down, so overlapping cards can be told apart.{" "}
      <code>card.strokeWidth</code> is its width in px, 1 unless said:{" "}
      <code>{`"card": { "width": 250, "height": 350, "stroke": "#000", "strokeWidth": 2 }`}</code>
    </p>
    <p>
      <b><code>rotate</code> is where the region is printed</b>, fixed at authoring time — a
      printed card's ink doesn't move when you turn the card. A region reads upright when{" "}
      <code>cardRotation + rotate ≡ 0°</code>, so one card face can carry a different ruleset
      on each edge.
    </p>

    <h2>scenario.json</h2>
    <pre className="info-pre">{`{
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
}`}</pre>
    <p>
      <code>setup</code> runs, then <code>start</code>. In each, <code>shared</code> steps run once
      and then <code>player</code> steps run for every player, with that player's zones.
    </p>
    <ul>
      <li><code>instance</code> makes a card of everything in a deck, <code>into</code> a zone.</li>
      <li><code>shuffle</code> shuffles a zone.</li>
      <li><code>move</code> takes that many cards from the top of one zone to another.</li>
    </ul>
    <p>
      A step names a zone by <code>Name</code>, or <code>Row.Name</code>, <code>Shared.Name</code>{" "}
      or <code>Player.Name</code>. A player's steps look at their own zones first.{" "}
      <code>SharedArea</code> is the middle of the table. A card takes the face of the zone it
      arrives in. A step naming a zone or deck that isn't there is skipped, and logged to the
      console.
    </p>
    <p>
      <code>players</code> is how many play unless the room says otherwise, kept within{" "}
      <code>MinPlayers</code> and <code>MaxPlayers</code>.
    </p>
    <p>
      <b>Saving.</b> <b>Save &gt; Board</b> writes what is on the table, and where, to{" "}
      <code>board.json</code>; <b>Config &gt; Saved board</b> puts it back, with the same game
      loaded.
    </p>

    <h2>Playing together</h2>
    <p>
      <b>Room &gt; Create room</b> shares your game and table; others join with the code or
      invite link. Everyone sees each other's cursor and dragged cards. Anyone can do anything,
      except touch a card someone else is dragging. Only the host uploads or loads files, sets the
      seats, changes <b>Room &gt; Players</b>, or uses <b>Room &gt; Reset game</b> to run the
      scenario again. If
      the host leaves, someone else takes over. Leaving only ends the connection: you keep the
      game.
    </p>

    <h2>Table controls</h2>
    <p>
      The bar at the bottom of the play area sets up the table. Shape, size and seats are the
      same for everyone in the room. Your viewing seat, zoom and pan are your own. Setting the table up happens rarely, so it collapses behind <b>▸ Table</b> at the bottom
      left; changing whose seat you look from happens often, so <b>View from</b> always stays out.
      The size comes from a chart of real tables by shape and seat count, and changes with the
      seats; <b>Size − / +</b> steps to a smaller or larger one until the seats next change.
      Ticking <b>Custom size</b> reveals the unit and the table's dimensions; switching unit
      restates the same table rather than resizing it.
    </p>
    <p>
      <b>Seats and players are separate.</b> Seats belong to the table: places to look from, never
      fewer than one per player. The player count belongs to the room, under{" "}
      <b>Room &gt; Players</b>. Players get zones, in seat order: a table can have four seats and
      two players. A player added mid-game is set up as the others were, by the scenario's{" "}
      <code>player</code> steps, and play goes on. A player removed leaves their cards in the
      shared area, exactly where they were. <b>Reset game</b> deals it all again.
    </p>
    <p>
      Once you set a size yourself the table stops growing with the seats. Add enough and their
      boards will overlap, and that is the point: it is how you see that a layout does not fit the
      table you actually own. Seats fill the way people sit down — one per side before any side
      doubles up on a square or round table; on a rectangle the long sides take two apiece first,
      then the ends, then the long sides keep growing.
    </p>
    <p>
      <b>Moving around:</b> drag the background to pan, or use the wheel. Ctrl/Cmd + wheel zooms,
      as do the controls in the bottom right.
    </p>

    <h2>Card controls</h2>
    <ul>
      <li><b>Drag</b> to move a card into a zone, or onto the canvas to put it in the shared area.</li>
      <li>
        With <b>Settings &gt; Click to turn cards</b> on (it is off to begin with), <b>left click</b>{" "}
        rotates counter-clockwise and <b>right click</b> clockwise.
      </li>
      <li><b>Ctrl/Cmd + click</b> flips the card over.</li>
      <li>
        <b>Hover a card</b> to make it active, then <b>← / →</b> (or <b>Q / E</b>) turn it 90°
        at a time, <b>↑</b> (or <b>W</b>) reverses it (180°), <b>↓</b> (or <b>S</b>) resets its
        rotation, <b>F</b> flips it, and <b>A / D</b> nudge it one slot earlier or later within
        its own zone.
      </li>
    </ul>
    <p>
      Rotation, face and position belong to the card's board state rather than to the zone it
      sits in — though moving it by a scenario step turns it to the zone's face. <b>Save &gt; Board</b>{" "}
      records all three.
    </p>
  </div>
);

export default InfoPage;
