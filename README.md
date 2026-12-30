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
| GameMaker Studio 1.x games | [gmrunner-retro-go-sd](https://github.com/julenvitoria/gmrunner-retro-go-sd) | the game as it comes (`.zip`, Android `.apk`, Windows `.exe`), or its `data.win` with the files beside it | `/roms/gmr/<name>.gmr` + `<name>.keys` |
| TIC-80 carts | [tic80-retro-go-sd](https://github.com/julenvitoria/tic80-retro-go-sd) | `.tic`, `.png` carts or `.lua` / `.fnl` / `.moon` projects, one or many, or in a `.zip` | `/roms/tic80/<name>.tic` + `/covers/tic80/<name>.img` |
| OpenBOR games | [openbor-retro-go-sd](https://github.com/julenvitoria/openbor-retro-go-sd) | the game's `.pak`, or a `.zip` or `.7z` with it (320x240, 8-bit colour; not `.spk`) | `/roms/openbor/<name>.pak` + `<name>.gnw` + `/covers/openbor/<name>.img` |
| Mega-CD / Sega CD discs | [megacd-retro-go-sd](https://github.com/julenvitoria/megacd-retro-go-sd) | the disc's `.cue` together with all its files (`.bin`, `.iso`, `.wav` or `.mp3`), or a `.zip` or `.7z` of them, or a `.chd` | `/roms/megacd/<name>.chd` |
| MS-DOS games | [DosAT-retro-go-sd](https://github.com/julenvitoria/DosAT-retro-go-sd) | the installed game: its folder, or a `.zip` or `.7z` of it | `/dos/<name>/` + `/roms/dos/<name>.dos` |

## How to use it

1. Install the port from its release (e.g. `/homebrews/Super Mario World.bin`).
2. Open the page and drop your ROM or the game's files on it, loose, in their folder or in a
   `.zip` or `.7z` (even a `.zip` inside another one): it finds in it what each game needs, and
   tells the game from it. A `.7z` may be in parts (`.7z.001`…: choose them all); one with a
   password, or a `.rar`, has to be extracted first.
3. Press the button, wait (seconds; the first time the browser also downloads Python,
   about 17 MB) and download the file. After that first time, it also works offline.
4. Copy it where the page says on the SD card. The ROM itself is not needed there.

**C64 ROMs.** The [Commodore 64 core](https://github.com/julenvitoria/c64-retro-go-sd)
needs the C64's own ROMs in `/bios/c64`. The page's *C64 ROMs* section checks yours: it
tells which ROM each file is, whether the core can use it and the name it needs on the card,
and offers them to save with those names (a C64C's combined chip split, the 1541's two halves
joined). Nothing is converted and nothing is uploaded.

**Mega-CD BIOS.** The [Mega-CD core](https://github.com/julenvitoria/megacd-retro-go-sd) needs
a BIOS for each region in `/bios/megacd`. The *Mega-CD BIOS* section checks yours, loose or in a
`.zip` or `.7z`: it tells which one each file is by what is in it, not by its name (the names are
often wrong), whether it works, and which of `bios_CD_U.bin`, `bios_CD_E.bin` and `bios_CD_J.bin`
it has to be, and offers the best one of each region to save with that name. No BIOS is included.

## MS-DOS games (DosAT)

[DosAT](https://github.com/julenvitoria/DosAT-retro-go-sd), the PC core, takes a game as it is: its
files in a folder, and a text file that starts it. The page makes both, in a `.zip` to unzip at the
root of the card, for version 0.6.0 or later. Nothing in the game is changed.

- **What to choose.** The folder of the game already installed (dragged, or with *Choose folder*),
  or a `.zip` or `.7z` of it. If it plays with its CD, the image (`.iso`, or `.cue` + `.bin`) goes in
  that folder. An installer alone, floppy images and a CD alone are told apart, and the page says
  what to do with each.
- **Games it knows.** Some 40, by the name and size of their program, start with the settings
  DosAT has for them. Any other gets a starting point, and the page says so.
- **Doom, Doom II, Heretic, Hexen and Dark Forces (CD)** go with DosAT's translator on, which makes
  them much faster. Only the editions it was measured with are recognised.
- **Games with a port of their own** (Doom, Wolfenstein 3D, Prince of Persia, Flashback, Jazz
  Jackrabbit, Tyrian, Another World): the port goes first, and *Play it with* changes to DosAT.
- **Options.** Name, program, speed and buttons in view, and the rest under *Advanced*, with the
  text of the `.dos` as it will be. It can be edited on the card later.
- **Names.** Those DOS cannot take (longer than 8.3) are shortened, and listed.
- **If it is not recognised,** *It is an MS-DOS game* prepares it all the same. Programs for Windows
  do not run.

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
- **TIC-80:** the port's `tic_prep.py` turns each cart into the `.tic` the core reads (its Lua
  compiled; Fennel and MoonScript turned into Lua first) and writes its cover, in a `.zip` to
  unzip at the root of the card. Several carts at once; one that cannot be made is named on the
  page and the rest still come out.
- **GameMaker Studio 1.x:** the port's `gmr_prep.py` makes the `.gmr` pack and a `.keys` file
  (the console's buttons, plain text you can edit), in a `.zip` to unzip at the root of the
  card. The game as it comes, or its folder dragged onto the page (subfolders and all: many
  games read texts and fonts from there, or keep their music in files of its own); a `data.win`
  alone gets a warning saying so, and the sounds that are not found are named. GameMaker
  Studio 2 games (bytecode 17) are refused, as the core does not run them. A large game takes a
  few minutes, and the first time the browser also downloads numpy (12 MB).
- **OpenBOR:** the port's `prepare.py` makes the game's `.pak` as the console wants it, its image
  (`.gnw`) and its cover, in a `.zip` to unzip at the root of the card, for version 0.1.11 or later
  of the core. The games tried on the console are recognised, and the menu starts with what each
  was prepared with; for any other it starts with the choice that saves memory, and the page says
  that it was not tried. Games with 16 or 32-bit colour or a bigger screen, `.spk` packs and
  scripts for a newer OpenBOR are refused, with the reason. A big one (100 MB or more) takes a few
  minutes and is better made on a computer than on a phone.
- **Mega-CD / Sega CD:** the whole disc in one `.chd` of about half the size, for version 0.3.0
  or later of the core. The `.chd` that `chdman` makes by itself is refused by the core: its
  blocks are too large for the console's memory. These are the ones of `chdman createcd -hs 4896
  -c cdzl,cdfl`. Choose one disc at a time, its `.cue` and everything it names; or a `.chd` of
  `chdman`'s, which is made again with the small blocks (the same file as from its `.cue`). Music in `.mp3`
  (44.1 kHz) is turned back into the disc's, so the `.chd` is some three times the size of those
  files; OGG is not taken. It needs no Python. A disc takes under a minute on a laptop of 2015,
  and one in a `.7z` up to another minute to open. They are put together on the device's own
  disk, which needs room for them, and it takes some 300 MB of memory.
- **Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback and Jazz Jackrabbit:** the
  page offers the music options of the ports' scripts. VVVVVV's pack must match the
  `VVVVVV.bin` you use: take the port's latest release. Prince of Persia: no mods or SDLPoP
  folders; without recorded music the console plays it live, more slowly. Jazz Jackrabbit
  needs a browser from 2025 on (Chrome 137, Firefox 131, Safari 18.4).

## More

- [How it works](docs/how-it-works.md): how the page runs each port's own tool, per game,
  and how it is kept up to date.
- [Credits and licence](docs/credits.md). This page's own code is MIT. Not affiliated with
  Nintendo or id Software; use games you own.
