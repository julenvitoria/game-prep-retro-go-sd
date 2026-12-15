# G&W Game Prep · Retro-Go SD

*[Read in English](README.md)*

**Ábrelo: <https://julenvitoria.github.io/game-prep-retro-go-sd/>**

Algunos ports de la Game & Watch para el firmware Retro-Go SD de sylverb necesitan un
archivo sacado de la ROM o el WAD del juego original. Esta página lo genera a partir de **tu
propio** archivo, en tu navegador: no se sube, guarda ni envía a ningún sitio, y aquí no se
incluye ningún dato de los juegos.

| Juego | Port | ROM que admite | Archivo que genera |
|---|---|---|---|
| Super Mario World | [smw-retro-go-sd](https://github.com/sylverb/smw-retro-go-sd) | Super Mario World (USA) | `/homebrews/smw_assets.dat` |
| The Legend of Zelda: A Link to the Past | [zelda3-retro-go-sd](https://github.com/sylverb/zelda3-retro-go-sd) | A Link to the Past (USA) | `/homebrews/zelda3_assets.dat` |
| Doom / Doom II | [doom-retro-go-sd](https://github.com/sylverb/doom-retro-go-sd) | un IWAD de Doom (`doom1.wad`, `doom.wad`, `doom2.wad`…) | `/roms/doom/<nombre>.whd` |
| Neo Geo | [gngeo-retro-go-sd](https://github.com/sylverb/gngeo-retro-go-sd) | un volcado de GnGeo (`.gno`, de `gngeo --dump`) | `/roms/neogeo/<nombre>.gno` |
| Another World | [another-world-gnw](https://github.com/landsat77/another-world-gnw) | `MEMLIST.BIN` + `BANK01`…`BANK0D` de la versión DOS (a la vez, o en un `.zip`) | `/homebrews/AnotherWorld.aw` |
| Tomb Raider (OpenLara) | [openlara-retro-go-sd](https://github.com/sylverb/openlara-retro-go-sd) | los niveles de Tomb Raider 1 para PC, `*.PHD` (la carpeta `DATA`, o un `.zip`) | `/homebrews/openlara/*.PKD` |
| Wolfenstein 3D | [wolf3d-gnw](https://github.com/landsat77/wolf3d-gnw) | los 8 archivos `*.WL6` de la versión completa (a la vez, o en un `.zip`; la shareware `*.WL1` no vale) | `/homebrews/Wolf3D.wf` |
| VVVVVV | [vvvvvv-gnw](https://github.com/landsat77/vvvvvv-gnw) | el `data.zip` de VVVVVV 2.x, tal cual | `/homebrews/VVVVVV.vvv` |
| Tyrian 2.1 | [tyrian-gnw](https://github.com/landsat77/tyrian-gnw) | el `tyrian21.zip` gratuito, tal cual (o sus archivos) | `/homebrews/Tyrian.ty` |
| Prince of Persia | [prince-of-persia-gnw](https://github.com/landsat77/prince-of-persia-gnw) | los archivos del juego DOS (`PRINCE.DAT`, `KID.DAT`, `LEVELS.DAT`…; a la vez, o en un `.zip`) | `/homebrews/PrinceOfPersia.pop` |
| Flashback | [flashback-gnw](https://github.com/landsat77/flashback-gnw) | la carpeta `DATA` del juego DOS (sus archivos, o el `.zip` del juego: solo se toma su carpeta `DATA`) | `/homebrews/Flashback.fb` |
| Jazz Jackrabbit | [jazz-jackrabbit-gnw](https://github.com/landsat77/jazz-jackrabbit-gnw) | los archivos del juego DOS (completo, shareware o Holiday Hare; a la vez, o en un `.zip`) | `/homebrews/Jazz.jj` |
| EarthBound | [retro-go-sd-earthbound](https://github.com/BrianPugh/retro-go-sd-earthbound) | EarthBound (USA) | `/homebrews/earthbound_assets.dat` |
| BIOS de Mega-CD / Sega CD | [megacd-retro-go-sd](https://github.com/julenvitoria/megacd-retro-go-sd) | tu BIOS: una, o las tres regiones a la vez | `/bios/megacd/bios_CD_U.bin`, `bios_CD_E.bin`, `bios_CD_J.bin` |

## Cómo usarla

1. Instala el port desde su release (por ejemplo `/homebrews/Super Mario World.bin`).
2. Abre la página y arrastra tu ROM o los archivos del juego, sueltos o en un `.zip` (incluso
   un `.zip` dentro de otro): busca dentro lo que necesita cada juego y reconoce el juego por
   ello.
3. Pulsa el botón, espera (unos segundos; la primera vez el navegador además descarga
   Python, unos 17 MB) y descarga el archivo. Después de esa primera vez, funciona también
   sin conexión.
4. Cópialo donde indica la página en la tarjeta SD. La ROM no hace falta en la tarjeta.

## Notas por juego

- **EarthBound:** lo genera el conversor del propio port, así que el `.dat` va con la última
  release del port. La página del port, <https://brianpugh.github.io/retro-go-sd-earthbound/>,
  hace lo mismo y está enlazada desde la ficha del juego.
- **Zelda 3 en más idiomas:** elige a la vez la ROM USA **y** las ROMs traducidas (o sus
  parches `.ips` / `.bps` / `.ups`). El `.dat` lleva entonces todos los idiomas, y se cambia
  en el menú PAUSE/SET del juego. Alemán, francés, francés de Canadá, inglés europeo, y las
  traducciones de romhacking.net al español, polaco, portugués, neerlandés, sueco y English Redux.
- **Doom:** el WAD suelto, o un `.zip` de la carpeta del juego (se saca el WAD de dentro).
  El archivo mantiene el nombre del WAD (`doom2.wad` → `doom2.whd`). Un IWAD que el
  port no tiene en su lista se convierte con un aviso; los mods (PWAD) se rechazan. Plutonia y
  TNT no se convierten, tampoco en nativo.
- **Neo Geo:** solo para archivos de `gngeo --dump`. Los `.zip` de MAME sin cifrar y los
  `.neo` van tal cual en `/roms/neogeo/`; los juegos cifrados aún no se admiten. La BIOS va en
  `/bios/neogeo/`.
- **Another World:** elige los archivos a la vez, o el `.zip` del juego. `AnotherWorld.aw` va
  junto a `AnotherWorld.bin`.
- **Tomb Raider:** sale un `.zip` con una carpeta `openlara/` de niveles. Las cinemáticas,
  `TITLE.SCR` y `TRACKS.AD4` no se crean aquí (mira el README del port).
- **Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback y Jazz Jackrabbit:** la página
  ofrece las opciones de música de los scripts de cada port. El pack de VVVVVV tiene que ir con
  el `VVVVVV.bin` que uses: coge la última release del port. Prince of Persia: no se admiten
  mods ni carpetas de SDLPoP; sin música grabada, la consola la sintetiza en directo, más
  lento. Jazz Jackrabbit necesita un navegador de 2025 en adelante (Chrome 137, Firefox 131,
  Safari 18.4).

## BIOS de Mega-CD / Sega CD

El core de Mega-CD (`megacd.bin`) necesita la BIOS de la consola, que no se incluye en
ninguna parte: cada uno usa la suya. Suelta tu BIOS en la página (una, varias a la vez o un
`.zip` con ellas): la reconoce por su contenido, sea cual sea su nombre, y te la da con el
nombre que busca el core según su región. Varias salen en un `.zip` para descomprimir en la
raíz de la tarjeta.

La página sigue las mismas reglas que el core: un archivo de 128 KB con `SEGA` en su cabecera
es una BIOS; si su CRC32 está en la lista del core (la de MAME: todas las regiones, Model 1 y
2, CDX, Multi-Mega, Wondermega, LaserActive, X'Eye) es conocida; si no, se acepta con el
mismo aviso que da el core al arrancar. Lo demás se rechaza. Las probadas con el core son:

| Archivo en la SD | BIOS | MD5 | CRC32 |
|---|---|---|---|
| `/bios/megacd/bios_CD_U.bin` | Sega CD (USA), Model 1, v1.10 | `2efd74e3232ff260e371b99f84024f7f` | `c6d10268` |
| `/bios/megacd/bios_CD_E.bin` | Mega-CD (Europa), Model 1, v1.00 | `e66fa1dc5820d254611fdcdba0662372` | `529ac15a` |
| `/bios/megacd/bios_CD_J.bin` | Mega-CD (Japón), Model 1, v1.00p | `278a9397d192149e84e820ac621a8edd` | `9d2da8f2` |

Son las mismas que pide Genesis Plus GX en RetroArch con esos nombres. Con una basta: el
core usa la de la región del disco y, si no está, otra de las que haya.

## Juegos de GameMaker Studio 1.x (gmrunner)

El núcleo gmrunner (`gmr.bin`) juega a juegos de GameMaker Studio 1.x, el primero Maldita
Castilla. Suelta el juego tal como lo descargaste (su `.zip`, `.apk` o `.exe` autoextraíble; o
su `data.win` con los demás archivos de la carpeta): la página ejecuta el conversor del propio
gmrunner (`gmr_prep.py`, de su release v0.2.0) y te da un `.zip` para descomprimir en la raíz
de la tarjeta SD, con `roms/gmr/NOMBRE.gmr` y `NOMBRE.keys` (los botones de la consola; puedes
editarlo). Maldita Castilla tarda menos de un minuto: recomprime sus 67 minutos de música.
`gmr.bin`, de la misma release de gmrunner, va a `/cores/`. El pack es solo para ti: Maldita
Castilla es CC BY-NC-ND 4.0, no lo compartas. Un `.7z` no se puede abrir en la página:
descomprímelo, o usa el mismo conversor en tu ordenador:

```bash
pip install -r games/gmr/tools/requirements.txt     # numpy, Pillow, soundfile (py7zr para un .7z)
tools/gmr.py maldita-castilla.zip                   # -> out/gmr/maldita-castilla.gmr + .keys
```

## Más

- [Cómo funciona](docs/how-it-works.es.md): cómo ejecuta la página la herramienta de cada
  port, juego por juego, y cómo se mantiene al día.
- [Créditos y licencia](docs/credits.es.md). El código propio de esta página es MIT. Sin
  relación con Nintendo ni id Software; usa juegos de tu propiedad.
