# <img src="public/logo.png" alt="DinkyDonk logo" width="180">
> A fully-functional, easy-to-use, free and open-source desktop poker tournament manager and timer built with Tauri, React, Rust and Vite

## Screenshots

<p>
    <img src="docs/img/portfolio/mocksnap-Multiple Browser Support.jpg" alt="Multiple Displays Support" width="220">
    <img src="docs/img/portfolio/mocksnap-Dedicated Tournament Director Screen.jpg" alt="Dedicated Tournament Director Screen" width="220">
    <img src="docs/img/portfolio/mocksnap-Color Shift.jpg" alt="Timer Color Shift" width="220">
    <img src="docs/img/portfolio/mocksnap-Chips Display.jpg" alt="Timer Chips Display" width="220">
    <img src="docs/img/portfolio/mocksnap-Rotating Mystery Bounty Messages.jpg" alt="Supports Mystery Bounty Format" width="220">
    <img src="docs/img/portfolio/mocksnap-Print or Export.jpg" alt="Print or Export Setup, Results or Seating Chart" width="220">
  </p>


## Features

- **FREE AND OPEN-SOURCE FOREVER:** This program is 100% free to use and even modify
  1. No cost to use...ever
  2. No limits...ever
  3. No signup required...ever
  4. As open-source software, you are free to view the source code and even edit it for your own use or for distribution as a modified version as long as your modification is offered under the same license as the original (copy-left, AGPL3 or later)
  
  The only way I make any money on this project is by users voluntarily [buying me a coffee](https://buymeacoffee.com/briansayles). I have a small QR code on the timer to publicize this request, which I think is very reasonable

- **Local network timer viewer:** Open a tournament's live timer in a browser on another device, without installing the desktop app on that device. Display the timer on as many screens as you want. Players can even open it on their phones if they're connected to the local network. Each timer can enable sounds and set its own, independent volume level. Browser and device speech support can vary. On iOS, keep the viewer visible and check the device volume and silent switch; backgrounding or locking the device can interrupt audio. 

- **Local tournament director:** Control a tournament from a browser on the same network. Use its tournament list button, append `/td` to its ID-scoped timer URL (for example, `/tournament/ID/td`), or scan the director's "Open on Mobile" QR code. The director controls the tournament's timer, entries, bustouts, tables, and payouts. Print summary opens a snapshot of the tournament's status, entries, scheduled payouts, bustouts, and revealed mystery bounties in a separate window for printing or saving as PDF.  New bustouts record their blind level; older records show an inferred level only when their blinds match a single level in the current schedule. When payout overrides are enabled, "Round values to" sets a persistent increment for calculated payouts; any remainder goes to first place. Manual payouts are unchanged. Apply a blank value or reset payouts to restore automatic rounding. **The ID is not a password. The director uses unencrypted HTTP. Anyone who can reach the port can control tournaments and read their participant records.** Use it only on a trusted network and restrict access with firewall rules.

- **Guided Tournament Creation:** Create a new, **logical tournament structure** in seconds, by entering 
  1. Your smallest chip denomination,
  2. The number of players you expect, and
  3. Your desired tournament length

  Unlike many other apps, this one uses a curated list of blinds as its starting point, so you won't see levels like 32/64 or 48/96. The curated list will create a gradually increasing structure, if possible based on your inputs. If it can't, it will smartly remove certain levels to try to produce a tournament that meets your specifications.

- **Tournament Editor:** Every aspect of the generated tournament structure is easily configurable:
  1. Buyins, Rebuys, Addons available,
  2. Blinds schedule (edit the small blind and the big blind will auto-populate with 2x the small blind, although you can over-ride it),
  3. Chips available (typical chip colors and denominations will be pre-populated, but edit to your heart's content, including the color, denomination, text color, edge spot color and even the number of edge spots), and
  4. Payout calculation parameters

- **Blinds Schedule Analysis:** In edit mode, you'll see statistics and an evaluation of the blinds schedule:
  1. Starting stack as a multiple of the first level's big blind
  2. The number of players the schedule should be expected to support (assuming no rebuys, addons, etc...)
  3. Average percent big blind increase per level
  4. Average duration per level
  5. Aggressiveness, defined as average percent big blind increase per minute, and
  6. Aggressiveness evaluation: Slow, Balanced or Fast

- **Bounties:** Enable bounties in a tournament's editor and set a separate cost. Mandatory bounties count once per buy-in; optional bounties are counted manually in the director. Set a mystery bounty trigger at the end of a blind level, at a remaining player count, or when in the money; once reached, the bounty prize pool pulses while the timer is running. The app generates and saves a bounty for each remaining place except the winner, using the configured minimum, maximum, and skew. After the trigger, each saved knockout reveals its bounty in the director and displays it on timers for ten seconds. Timer sounds follow each viewer's sound and volume controls. Resetting entries clears those generated amounts. The timer displays the total collected separately from the main prize pool. Bounties add no chips and do not affect standard payouts.

- **Local tournament manager:** Open `/tournaments` on the same network to create, edit, copy, delete, and export tournament structures, or open their timers and directors in new browser tabs without changing the active tournament. The print action opens a tournament's setup in a separate window, where you can print it or save it as a PDF. Editor saves preserve concurrent director updates; conflicting edits to the same setting are rejected. **There is no password or encryption: anyone who can reach the port can view and modify all tournaments and participant records, including deleting tournaments.** Use it only on a trusted network and restrict access with firewall rules. CSV exports download through the browser.

- **Network app:** The desktop app shows its startup page with links and QR codes for opening `/app` in a browser on the local network. All tournament management, settings, and timer screens are browser-based; keep the desktop app running to host them. Opening the server address without a path redirects to `/app`. Settings changes affect all viewers; alarm tests play on the browser device. **Anyone who can reach the port can view and change global settings, see the host database path, and view, change, or delete tournaments and participant records. There is no password or encryption.** Use only on a trusted network and restrict access with firewall rules.

- **Alarms and announcements:** Configure level-change, countdown-warning, regular-payout, mystery-bounty, timer-start, and timer-pause sounds, optional speech for the first four, plus speech speed. Start and pause sounds are off by default and play on timers with sound enabled. Each sound can use an imported WAV or MP3 file (up to 5 MB); use the test buttons to check playback. Payout speech reads the displayed payout message after the sound. The app copies imported files into the `audio` folder alongside its database, so back up that folder as well as the database. Network viewers can download selected audio and must enable sound individually; format support varies by browser. Imported files are accessible to network users on the trusted network.

- **Your Data is Private:** All settings and tournament data are stored in a SQLite database on your local machine, meaning:
  1. The program does not need an internet connection to run,
  2. The program is not dependent on a remote server/database
  3. Your data is yours and yours alone...nothing gets shared outside of your control
  4. There is nothing you need to log into
  5. The read-only network viewer can display the timer on other devices without sharing the database file.

- **Tournament Timer / Manager:** 
  1. Run timed blind levels and breaks (play/pause, restart level, jump back/forward a level, and reset controls on screen),
  2. Shows current and upcoming blinds that are nicely animated when they change,
  3. Shows countdown progress along with animated hours/minutes/seconds progress circles,
  4. Shows a rotating message including:
      - Tournament name,
      - Staring players,
      - Total payout,
      - Players to be paid,
      - Players remaining, and
      - Average chipstack (actual and as a multiple of the big blind)
  5. Shows chips in play with animation to show when a chips will no longer be needed in the next level (they fade in and out) and animation when the chips in play change
  6. The timer screen runs in full screen mode for a more professional look
  7. The timer's background color and text color continuously and gradually changes
      - The background changes between 4 typical poker table cloth colors
      - The text color changes simultaneously using a calculated complimentary color
  8. When the timer is paused, the background color is set to grey and a 'timer paused' banner is displayed over the current blinds
 
- **Buyin Management** Use the tournament director to enter buyins, rebuys, addons, and other prize pool or chips in play additions via spinner controls.

- **Payouts Management** The paytable is automatically created based on your entries in the structure editor:
  1. Percent of players to be paid, and
  2. Paytable shape (flat, balanced or top heavy)
Calculated payouts use the same rounding increments as mystery bounties, based on the average payout, with any remaining cents distributed to match the prize pool. When a paid finish is recorded, including the winner, the director shows a payout dialog and timers show a notification. Prize and bounty notifications are queued for ten seconds each; the winner's message remains until the timer is reset or restarted. If the paytable is allowed to be over-ridden, it can be edited in the tournament director via spinners for number to be paid and for each place's payout.

- **Player Tracking and Table Management:** Manage every player from a unified Players card in the tournament director. Add one or multiple players at once, including unnamed placeholders, and track buy-ins, rebuys, add-ons, bounties, chips, bustouts, payouts, and stable player IDs independently of names. The responsive player list groups seated players by table, identifies vacant seats, and separates unassigned and busted players.

  - Generate random seating at the configured maximum players per table while preserving locked seats and moving previously seated unlocked players.
  - Edit assignments manually, move a player to the most recently vacated seat, and clear or print the current seating without regenerating it.
  - Busted players are sorted by their finish place.
  - Bustouts trigger table-balance warnings, including a suggested neighboring donor table; when a table can be eliminated, the director can randomly redistribute only that table's players.
  - Breaking-table dialogs suggest the highest-numbered least-populated table, can pause the timer, validate available capacity, and show every player's new assignment afterward.

- **Tournament Tracking:** All entries and bustouts are timestamped and recorded with pertinent details such as the elapsed tournament time and blinds at the time of bustout

- **CSV export:** Use **Export CSVs** on a tournament structure to create separate structure and results files that can be imported into 3rd party programs or services

- **Updates:** At startup, the app checks GitHub for a newer published release.

## History

This program's developer initially created SimpleTourneyManager back in 2007. That was developed as an Excel Add-In. Although that 'program' is known to still be in use by some, it's development ceased many years ago due to the complications of running Add-Ins for many.

Since then, a handful of other timer/manager programs were developed using a variety of technologies, but none were offered to the public.

Fast forward to 2026. Tools like React, Tauri, Vite, AI-assisted programming using GitHub Copilot, and remote builds using GitHub Actions make developing and delivering a cross-platform desktop program much simpler.

Tinkering that started in early November, 2026 led to full-fledged development and the initial release of DinkyDonk a few days later, and subsequent releases since.

## What's in a Name?

This program's developer plays poker (shocking, I know) with a  group of friends and acquaintances  who were mostly brought together by one person. Sadly, he left us way earlier than he should have. In our games, when our old tournament timer's alarm would go off, he would say "Dinky Donk! Dinky to the Donkey! The blinds are up, _____". Why? Not really sure. But it stuck and we all still say it today. So this program is named in his honor. We all miss you, Mike!

## Installation

Visit the [Releases Page](https://github.com/briansayles/DinkyDonk/releases) to find and download the compiled version for your operating system.

## Running on Windows and macOS

### Windows

DinkyDonk is not yet code-signed on Windows so it will likely show a warning when you open the app for the first time. 

You will likely see a Windows Defender SmartScreen warning. Click "More info" → "Run anyway" to proceed.

You will also likely see a message warning about network access. If you want to use the network functions, including viewing the timer screen and/or operating the tournament controls on a device other than the host, you will need to allow incoming connections. It is strongly recommended that you **ONLY enable this for private networks...never public networks!**

### MacOS

DinkyDonk is not yet notarized by Apple on macOS, so it will likely block the app the first time you open it. You can allow it in one of two ways:

1. Go to System Settings → Privacy & Security, scroll down and click "Open Anyway" next to the DinkyDonk message. Then open the app again and confirm.
2. Run this command in the Terminal:

       xattr -dr com.apple.quarantine /Applications/DinkyDonk.app
       
## Support Future Development

If you find DinkyDonk useful, please consider supporting its author on [Buy Me a Coffee](https://www.buymeacoffee.com/briansayles). Any donation would be greatly appreciated and would help to fuel continued development.

<p align="center">
  <a href="https://www.buymeacoffee.com/briansayles">
    <img src="public/qr-buymecoffee.png" alt="Scan to support DinkyDonk on Buy Me a Coffee" width="220">
  </a>
</p>

## License

Copyright (C) 2026 Brian Sayles.

DinkyDonk is licensed under the [GNU Affero General assets License, version 3 or later](public/LICENSE) (AGPL-3.0-or-later).

## Development

Install dependencies, then run both the frontend and backend in development mode:

```sh
yarn install
yarn tauri dev
```

See the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for the platform-specific tools needed to build desktop packages.

## Built with

<p align="center">
  <a href="https://tauri.app/">
    <img src="public/tauri.svg" alt="Tauri" height="48">
  </a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://react.dev/">
    <img src="public/react.svg" alt="React" height="48">
  </a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://vite.dev/">
    <img src="public/vite.svg" alt="Vite" height="48">
  </a>
</p>
