# LORELOOP LUDO

**Roll. Race. Reach home.** LORELOOP is a colourful, mobile-friendly Ludo-style board game for 2–4 people sharing one device. The first version focuses on a familiar race around the board: roll a six to enter, move tokens, capture rivals on unprotected squares, and bring all four tokens home first.

**Play:** [Open LORELOOP LUDO](https://prapulinet.github.io/loreloop-live/)

**Repositories:** [Public browser deployment](https://github.com/prapulinet/loreloop-live) · [Private source repository](https://github.com/prapulinet/loreloop-game)

## Play

Choose 2, 3, or 4 players, set names, and pass the same phone or computer around. The game saves the current match in that browser/device. On Android, use the debug APK in `outputs/LORELOOP-debug.apk` or install the PWA from a compatible browser.

## Rules in this build

- Each player has four tokens. The 2-player option seats players opposite one another.
- Roll a 6 to bring a token from the yard onto its start square.
- Select a highlighted token to move clockwise. A token must land exactly in the centre.
- Landing on a single rival token on a non-star square sends it back to its yard.
- Star squares are safe. A 6 or a capture grants another roll.
- Three sixes in a row pass the turn. The first player to bring all four tokens home wins.

## Current scope and limits

This is local pass-and-play. It has no online multiplayer, AI opponent, accounts, payments, or analytics. A saved match belongs to the browser/device where it was started. The public deployment repository contains the browser source, which visitors can inspect and copy. The Android package is a debug sideload build, not a Play Store signed release.

## Run locally

Use Node.js and npm, then run:

```bash
npm run build
```

Serve the project directory over HTTP (needed for PWA service-worker behavior), for example:

```bash
python -m http.server 8080
```

Open `http://localhost:8080`.

## Documentation

- [Gameplay and rules](docs/GAME_DESIGN.md)
- [Architecture and local data](docs/ARCHITECTURE.md)
- [Android APK build](docs/ANDROID.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Roadmap and known limits](docs/ROADMAP.md)

## Cost and backend

The current gameplay runs entirely in the browser and stores a match in localStorage. It does not need Supabase or paid AI services. Supabase room/migration work from the earlier prototype is not used by this Ludo build. The free static host is a public GitHub Pages repository. Provider quotas or plan terms can change, so recheck them before scaling.

## License

No open-source license has been selected. All rights are reserved by the repository owner unless a license is added.

