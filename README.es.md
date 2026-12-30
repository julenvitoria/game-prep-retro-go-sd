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
| Juegos de GameMaker Studio 1.x | [gmrunner-retro-go-sd](https://github.com/julenvitoria/gmrunner-retro-go-sd) | el juego tal como viene (`.zip`, `.apk` de Android, `.exe` de Windows), o su `data.win` con los archivos de su lado | `/roms/gmr/<nombre>.gmr` + `<nombre>.keys` |
| Cartuchos de TIC-80 | [tic80-retro-go-sd](https://github.com/julenvitoria/tic80-retro-go-sd) | `.tic`, cartuchos `.png` o proyectos `.lua` / `.fnl` / `.moon`, uno o varios, o en un `.zip` | `/roms/tic80/<nombre>.tic` + `/covers/tic80/<nombre>.img` |
| Juegos de OpenBOR | [openbor-retro-go-sd](https://github.com/julenvitoria/openbor-retro-go-sd) | el `.pak` del juego, o un `.zip` o `.7z` con él (320x240, color de 8 bits; no vale un `.spk`) | `/roms/openbor/<nombre>.pak` + `<nombre>.gnw` + `/covers/openbor/<nombre>.img` |
| Discos de Mega-CD / Sega CD | [megacd-retro-go-sd](https://github.com/julenvitoria/megacd-retro-go-sd) | el `.cue` del disco junto con todos sus archivos (`.bin`, `.iso`, `.wav` o `.mp3`), o un `.zip` o `.7z` con ellos, o un `.chd` | `/roms/megacd/<nombre>.chd` |
| Juegos de MS-DOS | [DosAT-retro-go-sd](https://github.com/julenvitoria/DosAT-retro-go-sd) | el juego instalado: su carpeta, o un `.zip` o `.7z` con ella | `/dos/<nombre>/` + `/roms/dos/<nombre>.dos` |

## Cómo usarla

1. Instala el port desde su release (por ejemplo `/homebrews/Super Mario World.bin`).
2. Abre la página y arrastra tu ROM o los archivos del juego, sueltos, en su carpeta o en un
   `.zip` o `.7z` (incluso un `.zip` dentro de otro): busca dentro lo que necesita cada juego y
   reconoce el juego por ello. Un `.7z` puede venir en partes (`.7z.001`…: elígelas todas); uno
   con contraseña, o un `.rar`, hay que descomprimirlo antes.
3. Pulsa el botón, espera (unos segundos; la primera vez el navegador además descarga
   Python, unos 17 MB) y descarga el archivo. Después de esa primera vez, funciona también
   sin conexión.
4. Cópialo donde indica la página en la tarjeta SD. La ROM no hace falta en la tarjeta.

**ROM del C64.** El [núcleo de Commodore 64](https://github.com/julenvitoria/c64-retro-go-sd)
necesita las ROM del propio C64 en `/bios/c64`. La sección *ROM del C64* de la página
comprueba las tuyas: dice qué ROM es cada archivo, si el núcleo puede usarlo y qué nombre
lleva en la tarjeta, y te las ofrece para guardar con ese nombre (el chip combinado del C64C
dividido, las dos mitades de la 1541 unidas). No se convierte ni se sube nada.

**BIOS de Mega-CD.** El [núcleo de Mega-CD](https://github.com/julenvitoria/megacd-retro-go-sd)
necesita una BIOS por región en `/bios/megacd`. La sección *BIOS de Mega-CD* comprueba las tuyas,
sueltas o en un `.zip` o `.7z`: dice cuál es cada archivo por lo que lleva dentro, no por su nombre
(los nombres están mal a menudo), si funciona y cuál de `bios_CD_U.bin`, `bios_CD_E.bin` y
`bios_CD_J.bin` tiene que ser, y te ofrece la mejor de cada región para guardar con ese nombre. No
se incluye ninguna BIOS.

## Juegos de MS-DOS (DosAT)

[DosAT](https://github.com/julenvitoria/DosAT-retro-go-sd), el core de PC, lee el juego tal cual: sus
archivos en una carpeta y un archivo de texto que lo arranca. La página crea las dos cosas, en un
`.zip` para descomprimir en la raíz de la tarjeta, para la versión 0.6.0 o posterior. Del juego no se
cambia nada.

- **Qué elegir.** La carpeta del juego ya instalado (arrastrada, o con *Elegir carpeta*), o un `.zip`
  o `.7z` con ella. Si se juega con su CD, la imagen (`.iso`, o `.cue` + `.bin`) va en esa carpeta. Si
  solo hay un instalador, imágenes de disquete o un CD, la página lo distingue y dice qué hacer.
- **Juegos que conoce.** Unos 40, por el nombre y el tamaño de su programa, empiezan con los ajustes
  que DosAT tiene para ellos. Los demás llevan un punto de partida, y la página avisa de ello.
- **Doom, Doom II, Heretic, Hexen y Dark Forces (CD)** van con el traductor de DosAT activado, que los
  acelera mucho. Solo se reconocen las ediciones con las que se ha medido.
- **Juegos con port propio** (Doom, Wolfenstein 3D, Prince of Persia, Flashback, Jazz Jackrabbit,
  Tyrian, Another World): el port va primero, y en *Jugarlo con* se cambia a DosAT.
- **Opciones.** A la vista, el nombre, el programa, la velocidad y los botones; el resto, en
  *Avanzado*, con el texto del `.dos` tal como quedará. Después se puede editar en la tarjeta.
- **Nombres.** Los que DOS no admite (más largos que 8.3) se acortan, y salen en una lista.
- **Si no lo reconoce,** *Es un juego de MS-DOS* lo prepara igualmente. Los programas de Windows no
  funcionan.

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
- **TIC-80:** el `tic_prep.py` del port convierte cada cartucho en el `.tic` que lee el core (su
  Lua compilado; los de Fennel y MoonScript, pasados antes a Lua) y escribe su portada, en un
  `.zip` para descomprimir en la raíz de la tarjeta. Varios cartuchos a la vez; si alguno no se
  puede crear, la página lo nombra y los demás salen igual.
- **GameMaker Studio 1.x:** el `gmr_prep.py` del port crea el pack `.gmr` y un archivo `.keys`
  (los botones de la consola, texto que puedes editar), en un `.zip` para descomprimir en la
  raíz de la tarjeta. El juego tal como viene, o su carpeta arrastrada a la página (con sus
  subcarpetas: muchos juegos leen de ahí textos y fuentes, o tienen la música en archivos
  aparte); con el `data.win` solo, la página avisa de ello, y dice qué sonidos no ha encontrado.
  Los juegos de GameMaker Studio 2 (bytecode 17) se rechazan, porque el core no los ejecuta. Un
  juego grande tarda unos minutos, y la primera vez el navegador descarga además numpy (12 MB).
- **OpenBOR:** el `prepare.py` del port crea el `.pak` del juego como lo quiere la consola, su
  imagen (`.gnw`) y su portada, en un `.zip` para descomprimir en la raíz de la tarjeta, para la
  versión 0.1.11 o posterior del core. Los juegos probados en la consola se reconocen, y el menú
  empieza con lo que se usó para preparar cada uno; con cualquier otro empieza en la opción que
  ahorra memoria, y la página avisa de que no se ha probado. Los juegos con color de 16 o 32 bits
  o una pantalla mayor, los `.spk` y los que tienen guiones para un OpenBOR más nuevo se
  rechazan, diciendo por qué. Uno grande (100 MB o más) tarda unos minutos y es mejor hacerlo en
  un ordenador que en un móvil.
- **Mega-CD / Sega CD:** el disco entero en un solo `.chd`, que ocupa más o menos la mitad, para
  la versión 0.3.0 o posterior del core. El `.chd` que hace `chdman` por su cuenta no le vale al
  core: sus bloques son demasiado grandes para la memoria de la consola. Los de aquí son los de
  `chdman createcd -hs 4896 -c cdzl,cdfl`. Elige los discos de uno en uno, el `.cue` y todo lo
  que nombra; o un `.chd` de `chdman`, que se rehace con los bloques pequeños (el mismo archivo
  que desde su `.cue`). La música en `.mp3` (44,1 kHz) se vuelve a convertir en la del disco, así que el
  `.chd` ocupa unas tres veces lo que esos archivos; en OGG no vale. No necesita Python. Un disco
  tarda menos de un minuto en un portátil de 2015, y abrirlo de un `.7z`, hasta un minuto más. Se
  monta en el disco del propio aparato, que necesita sitio para ello, y ocupa unos 300 MB de
  memoria.
- **Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback y Jazz Jackrabbit:** la página
  ofrece las opciones de música de los scripts de cada port. El pack de VVVVVV tiene que ir con
  el `VVVVVV.bin` que uses: coge la última release del port. Prince of Persia: no se admiten
  mods ni carpetas de SDLPoP; sin música grabada, la consola la sintetiza en directo, más
  lento. Jazz Jackrabbit necesita un navegador de 2025 en adelante (Chrome 137, Firefox 131,
  Safari 18.4).

## Más

- [Cómo funciona](docs/how-it-works.es.md): cómo ejecuta la página la herramienta de cada
  port, juego por juego, y cómo se mantiene al día.
- [Créditos y licencia](docs/credits.es.md). El código propio de esta página es MIT. Sin
  relación con Nintendo ni id Software; usa juegos de tu propiedad.
