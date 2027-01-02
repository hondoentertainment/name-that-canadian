# Name That Canadian 🍁

Guess famous Canadians (and Canadian icons) from four progressive hints. Play today's puzzle, play a pack on your own, or host a game night on a big screen.

Live at <https://name-that-canadian.vercel.app>.

## Ways to play

| Page | What it is |
|------|------------|
| `solo.html?daily` | **Today's Canadian.** One puzzle a day, the same for everyone, with a streak and a shareable result |
| `solo.html` | **Solo packs.** Type your guess; a wrong guess opens the next hint. 10, 7, 4 or 2 points by hint, double on the final |
| `host.html` | **Host controls** for a live game with teams (`admin.html` redirects here) |
| `join.html` | **Join from a phone** with the code on the big screen, type guesses and score automatically |
| `index.html` | Start page, which becomes the **audience display** when host controls are open |

### Hosting a game

1. Open `host.html` on a laptop connected to a TV or projector.
2. Press **Open display window** and drag that window to the big screen.
3. Add teams, press **Start Question**, and award points after each reveal.

The two windows talk through the browser's `BroadcastChannel`, so they must be in the same browser on the same computer. For a display on another device, turn on phone play and use **Copy link for a display elsewhere**.

### Playing from phones

1. Press **Let phones join** in the host controls. The display shows a QR code and a five-letter code.
2. Players scan it, or open `join.html` and type the code and a name.
3. Each player gets one guess per hint. Right answers score 10, 7, 4 or 2 by the hints showing, double on the final. The answer shows as soon as every connected phone has it.

Phones keep their score if they refresh or lose signal, and the room survives a refresh of the host page. Up to 30 phones can join. Teams without a phone still work, and the host awards their points by hand.

Browsers connect to the host page directly over WebRTC. [PeerJS](https://peerjs.com)'s free public server introduces them, so there is no account, key or backend to run. It is a shared service with no guarantee: if it is down, new phones cannot join, and everything else still works. Some strict office or school networks block these connections. To use your own [PeerServer](https://github.com/peers/peerjs-server), pass its address in `newPeer` in `js/room.js`.

## Development

```bash
npm install
npm start          # http://localhost:3000
npm test           # game rules and question data
npm run test:e2e   # browser tests, including real phone connections through a local server; set CHROME_PATH to use an installed Chrome
```

There is no build step. `js/game-logic.js` holds the rules (scoring, guess matching, daily pick, pack checks) and `js/room-logic.js` the phone rules; both are shared by the pages and the tests. `js/room.js` handles connections. `vendor/` holds the two third-party files.

## Game Structure

Each category pack has **11 questions**:
- Round 1: 5 questions
- Round 2: 5 questions
- Final Showstopper: 1 question

## Category Packs

| Pack | Key |
|------|-----|
| Celebrity Stars | `celebrities` |
| Historical Legends | `historical_legends` |
| Culture & Landmarks | `culture_geography` |
| Sports Heroes | `sports_heroes` |
| Science & Innovation | `science_innovation` |

Questions live in [`data/categories.json`](data/categories.json) — edit that file to add or change content.

## Host Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Start / pause timer |
| `N` | Next hint |
| `R` | Reveal answer |
| `←` `→` | Previous / next question |
| `1`–`4` | Soundboard |
| `Enter` | Dismiss round overlay |

## Features

- Separate show and host URLs
- Live sync between host controls and audience display
- Phone play with a QR code, typed guesses and automatic scoring
- Solo packs and a daily puzzle with typed guesses
- Configurable timer (30 / 40 / 60 s)
- Team scoreboard with quick award buttons
- Round transition screens + final podium
- Shuffle question order per round
- Three visual themes + large text mode
- Installable, and works offline after the first visit (portraits need a connection)
- Web Audio soundboard (plays on the display)

## Deploy to Vercel

```bash
vercel
```

Static files only, with no backend to run. Show and host must be on the **same origin** for sync to work.

## Adding Questions

Edit `data/categories.json`. Each question:

```json
{
  "id": 1,
  "roundName": "Round 1: Cultural Icons",
  "roundNum": 1,
  "qNum": 1,
  "canadian": "Terry Fox",
  "facts": ["Fact 1…", "Fact 2…", "Fact 3…", "Fact 4…"],
  "notes": "Host talking points…",
  "accept": ["Fox"]
}
```

`accept` lists other answers solo play should take, such as a surname. Small typos and missing accents are already forgiven. `npm test` checks that packs are complete, that nobody appears twice and that no hint contains its own answer.

Optional `imageUrl` overrides Wikipedia lookup for the reveal screen.
