# G&W Game Prep · Retro-Go SD

*[Leer en español](README.es.md)*

**Open it: <https://julenvitoria.github.io/game-prep-retro-go-sd/>**

Some Game & Watch ports for sylverb's Retro-Go SD firmware need a file made from the
original game's ROM or WAD. This page makes it from **your own** file, in your browser: it is
never uploaded, stored or sent anywhere, and no game data is included here.

| Game | Port | ROM it takes | File it makes |
|---|---|---|---|
| Super Mario World | [smw-retro-go-sd](https://github.com/sylverb/smw-retro-go-sd) | Super Mario World (USA) | `/homebrews/smw_assets.dat` |
| The Legend of Zelda: A Link to the Past | [zelda3-retro-go-sd](https://github.com/sylverb/zelda3-retro-go-sd) | A Link to the Past (USA) | `/homebrews/zelda3_assets.dat` |
| Doom / Doom II | [doom-retro-go-sd](https://github.com/sylverb/doom-retro-go-sd) | a Doom IWAD (`doom1.wad`, `doom.wad`, `doom2.wad`…) | `/roms/doom/<name>.whd` |
| Neo Geo | [gngeo-retro-go-sd](https://github.com/sylverb/gngeo-retro-go-sd) | a GnGeo dump (`.gno`, from `gngeo --dump`) | `/roms/neogeo/<name>.gno` |
| Another World | [another-world-gnw](https://github.com/landsat77/another-world-gnw) | the PC DOS version's `MEMLIST.BIN` + `BANK01`…`BANK0D` (together, or a `.zip`) | `/homebrews/AnotherWorld.aw` |
| Tomb Raider (OpenLara) | [openlara-retro-go-sd](https://github.com/sylverb/openlara-retro-go-sd) | Tomb Raider 1 PC levels, `*.PHD` (the `DATA` folder, or a `.zip`) | `/homebrews/openlara/*.PKD` |
| Wolfenstein 3D | [wolf3d-gnw](https://github.com/landsat77/wolf3d-gnw) | the full version's 8 `*.WL6` files (together, or a `.zip`; not the shareware `*.WL1`) | `/homebrews/Wolf3D.wf` |
| VVVVVV | [vvvvvv-gnw](https://github.com/landsat77/vvvvvv-gnw) | the `data.zip` of VVVVVV 2.x, as it is | `/homebrews/VVVVVV.vvv` |
| Tyrian 2.1 | [tyrian-gnw](https://github.com/landsat77/tyrian-gnw) | the freeware `tyrian21.zip`, as it is (or its files) | `/homebrews/Tyrian.ty` |
| Prince of Persia | [prince-of-persia-gnw](https://github.com/landsat77/prince-of-persia-gnw) | the DOS game's files (`PRINCE.DAT`, `KID.DAT`, `LEVELS.DAT`…; together, or a `.zip`) | `/homebrews/PrinceOfPersia.pop` |
| Flashback | [flashback-gnw](https://github.com/landsat77/flashback-gnw) | the DOS game's `DATA` folder (its files, or the game's `.zip`: only its `DATA` folder is taken) | `/homebrews/Flashback.fb` |
| Jazz Jackrabbit | [jazz-jackrabbit-gnw](https://github.com/landsat77/jazz-jackrabbit-gnw) | the DOS game's files (full game, shareware or Holiday Hare; together, or a `.zip`) | `/homebrews/Jazz.jj` |
| EarthBound | [retro-go-sd-earthbound](https://github.com/BrianPugh/retro-go-sd-earthbound) | EarthBound (USA) | `/homebrews/earthbound_assets.dat` |
| Mega-CD / Sega CD BIOS | [megacd-retro-go-sd](https://github.com/julenvitoria/megacd-retro-go-sd) | your BIOS: one, or the three regions at once | `/bios/megacd/bios_CD_U.bin`, `bios_CD_E.bin`, `bios_CD_J.bin` |

## How to use it

1. Install the port from its release (e.g. `/homebrews/Super Mario World.bin`).
2. Open the page and drop your ROM or the game's files on it, loose or in a `.zip` (even a
   `.zip` inside another one): it finds in it what each game needs, and tells the game from
   it.
3. Press the button, wait (seconds; the first time the browser also downloads Python,
   about 17 MB) and download the file. After that first time, it also works offline.
4. Copy it where the page says on the SD card. The ROM itself is not needed there.

## Notes per game

- **EarthBound:** made by the port's own converter, so the `.dat` matches the port's latest
  release. The port's page, <https://brianpugh.github.io/retro-go-sd-earthbound/>, does the
  same and is linked from the game's card.
- **Zelda 3 in more languages:** choose the USA ROM **and** translated ROMs (or their `.ips` /
  `.bps` / `.ups` patches) together. The `.dat` then holds every language, and you switch in
  the game's PAUSE/SET menu. German, French, French (Canada), English (Europe), and the
  romhacking.net Spanish, Polish, Portuguese, Dutch, Swedish and English Redux translations.
- **Doom:** the WAD on its own, or a `.zip` of the game's folder (the WAD is taken out of
  it). The file keeps the WAD's name (`doom2.wad` → `doom2.whd`). An IWAD the port does
  not list is converted with a warning; mods (PWADs) are refused. Plutonia and TNT don't
  convert, natively either.
- **Neo Geo:** only for `gngeo --dump` files. Unencrypted MAME `.zip` sets and `.neo` files go
  to `/roms/neogeo/` as they are; encrypted sets are not supported yet. The BIOS goes in
  `/bios/neogeo/`.
- **Another World:** choose the files together, or the game's `.zip`. `AnotherWorld.aw` goes
  next to `AnotherWorld.bin`.
- **Tomb Raider:** you get a `.zip` with an `openlara/` folder of levels. Cutscenes,
  `TITLE.SCR` and `TRACKS.AD4` are not made here (see the port's README).
- **Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback and Jazz Jackrabbit:** the
  page offers the music options of the ports' scripts. VVVVVV's pack must match the
  `VVVVVV.bin` you use: take the port's latest release. Prince of Persia: no mods or SDLPoP
  folders; without recorded music the console plays it live, more slowly. Jazz Jackrabbit
  needs a browser from 2025 on (Chrome 137, Firefox 131, Safari 18.4).

## Mega-CD / Sega CD BIOS

The Mega-CD core (`megacd.bin`) needs the console's BIOS, which is not included anywhere: use
your own. Drop your BIOS on the page (one, several at once, or a `.zip` of them): it is told
by its contents, whatever its name, and handed back with the name the core looks for, by its
region. Several come in a `.zip` to unzip at the root of the card.

The page follows the core's own rules: a 128 KB file with `SEGA` in its header is a BIOS; if
its CRC32 is in the core's list (MAME's: every region, Model 1 and 2, CDX, Multi-Mega,
Wondermega, LaserActive, X'Eye) it is known; if not, it is taken with the same warning the
core gives when it starts. Anything else is refused. The ones tested with the core:

| File on the SD card | BIOS | MD5 | CRC32 |
|---|---|---|---|
| `/bios/megacd/bios_CD_U.bin` | Sega CD (USA), Model 1, v1.10 | `2efd74e3232ff260e371b99f84024f7f` | `c6d10268` |
| `/bios/megacd/bios_CD_E.bin` | Mega-CD (Europe), Model 1, v1.00 | `e66fa1dc5820d254611fdcdba0662372` | `529ac15a` |
| `/bios/megacd/bios_CD_J.bin` | Mega-CD (Japan), Model 1, v1.00p | `278a9397d192149e84e820ac621a8edd` | `9d2da8f2` |

These are the same ones Genesis Plus GX asks for in RetroArch under those names. One is
enough: the core uses the one for the disc's region, or another one if that is missing.

## GameMaker Studio 1.x games (gmrunner)

The gmrunner core (`gmr.bin`) plays GameMaker Studio 1.x games, Maldita Castilla first. Drop
the game as you downloaded it (its `.zip`, `.apk` or self-extracting `.exe`; or its `data.win`
with the folder's other files): the page runs gmrunner's own converter (`gmr_prep.py`, from
gmrunner's release v0.2.0) and gives a `.zip` to unzip at the root of the SD card, with
`roms/gmr/NAME.gmr` and `NAME.keys` (the console's buttons, yours to edit). Maldita Castilla
takes under a minute: its 67 minutes of music are re-encoded. `gmr.bin`, from the same gmrunner
release, goes to `/cores/`. The pack is for you only: Maldita Castilla is CC BY-NC-ND 4.0,
never share it. A `.7z` cannot be opened on the page: extract it, or use the same converter on
your computer:

```bash
pip install -r games/gmr/tools/requirements.txt     # numpy, Pillow, soundfile (py7zr for a .7z)
tools/gmr.py maldita-castilla.zip                   # -> out/gmr/maldita-castilla.gmr + .keys
```

## More

- [How it works](docs/how-it-works.md): how the page runs each port's own tool, per game,
  and how it is kept up to date.
- [Credits and licence](docs/credits.md). This page's own code is MIT. Not affiliated with
  Nintendo or id Software; use games you own.
