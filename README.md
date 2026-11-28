# Assets Extractor · Retro-Go SD

**[Open the page](https://julenvitoria.github.io/assets-extractor-retro-go-sd/)** · [Español](#español)

Some Game & Watch ports for sylverb's Retro-Go SD firmware need a file made from the
original game's ROM. This page makes it from **your own** ROM, in your browser: the ROM is
never uploaded, stored or sent anywhere, and no game data is included here.

| Game | Port | ROM it takes | File it makes |
|---|---|---|---|
| Super Mario World | [smw-retro-go-sd](https://github.com/sylverb/smw-retro-go-sd) | Super Mario World (USA) | `/homebrews/smw_assets.dat` |
| The Legend of Zelda: A Link to the Past | [zelda3-retro-go-sd](https://github.com/sylverb/zelda3-retro-go-sd) | A Link to the Past (USA) | `/homebrews/zelda3_assets.dat` |

### Zelda 3 in more languages

The Zelda 3 port can switch language in its PAUSE/SET menu, with the languages its
`zelda3_assets.dat` holds. Choose the USA ROM **and** translated ROMs together: the page
adds the text and font of each (German, French, French (Canada), English (Europe), and the
romhacking.net Spanish, Polish, Portuguese, Dutch, Swedish and English Redux translations,
each told by its SHA-1, the list the extractor itself has). A translation can also be
added as its patch (`.ips`, `.bps`, `.ups`, or the `.zip` it comes in): the page applies it
to the USA ROM, with and without a copier header, and takes the result if its SHA-1 is in
that list.

## How to use it

1. Install the port from its release (e.g. `/homebrews/Super Mario World.bin`).
2. Open the page and drop your ROM on it. It tells the game from the ROM's SHA-1.
3. Press the button, wait (seconds; the first time the browser also downloads Python,
   about 17 MB) and download the file. After that first time, it also works offline.
4. Copy it where the page says on the SD card. The ROM itself is not needed there.

## How it works

The page runs each port's own extractor, the Python tool its `make` runs, unchanged, with
[Pyodide](https://pyodide.org) (Python compiled for the browser), so the file is the same
one a build of the port makes. Each game's tool is copied into `games/<id>/` from a
given commit of the port (the one its release is built from), which `game.json` records.

- `index.html`, `js/app.js`: the page. `js/patch.js`: IPS / BPS / UPS and .zip, in the browser.
- `js/i18n.js`, `js/lang/*.js`: its 12 languages, as in [gnw-catalog](https://github.com/julenvitoria/gnw-catalog) (browser language first, the choice remembered, English for a missing text). A new language is one file in `js/lang/` and a line in `js/i18n.js`. `worker.js`: runs Pyodide off the page's thread.
- `pyodide/`: Pyodide itself (core + the wheels the games need, about 17 MB), served by this
  site rather than a CDN; `tools/fetch_pyodide.py` brings it from Pyodide's GitHub release,
  checking each wheel's SHA-256. jsDelivr, same version, is only a fallback.
- `sw.js`: offline support. The page and the extractors are kept on the first visit, Pyodide
  as it is used: after one run, the page works without a connection.
- Python starts loading as soon as a ROM is recognised, so pressing the button is quick.
- `runner.py`: runs one tool as its Makefile does; shared with `tools/run_local.py`.
- `tools/vendor.py`: copies a port's tool into `games/<id>/` and writes its manifest.
- `tools/run_local.py ROM [LANGUAGE_ROM...]`: the same run with this machine's Python
  (`pip install -r requirements.txt`), to compare against the port's own `make` output.

### When a port changes its extractor

A workflow (`.github/workflows/check-extractors.yml`) checks this once a month with
`tools/check_upstream.py` and opens an issue if a port's extractor no longer matches the
copy in `games/`. Then:

```bash
git -C /path/to/port pull && git -C /path/to/port submodule update --init
tools/vendor.py smw /path/to/smw-retro-go-sd      # or zelda3
git add games && git commit -m "smw: extractor of port vX.Y"
```

### Adding a game

Add it to `GAMES` in `tools/vendor.py` (its folder, its Makefile's command line, the
packages it imports, the SHA-1 it takes and where the file goes on the SD card), run the
tool, and test with `tools/run_local.py`.

## Credits and licence

The extractors are by [snesrev](https://github.com/snesrev) and contributors, adapted by
[sylverb](https://github.com/sylverb) for the Game & Watch, under the MIT licence (each
`games/<id>/LICENSE.txt`). This page's own code is MIT too (`LICENSE`). [Pyodide](https://github.com/pyodide/pyodide) (MPL 2.0) is included unmodified. Not affiliated
with Nintendo; use ROMs you own.

---

## Español

**[Abrir la página](https://julenvitoria.github.io/assets-extractor-retro-go-sd/)**

Algunos ports de la Game & Watch para el firmware Retro-Go SD de sylverb necesitan un
archivo sacado de la ROM del juego original. Esta página lo genera a partir de **tu propia**
ROM, en tu navegador: la ROM no se sube, guarda ni envía a ningún sitio, y aquí no se
incluye ningún dato de los juegos.

| Juego | Port | ROM que admite | Archivo que genera |
|---|---|---|---|
| Super Mario World | [smw-retro-go-sd](https://github.com/sylverb/smw-retro-go-sd) | Super Mario World (USA) | `/homebrews/smw_assets.dat` |
| The Legend of Zelda: A Link to the Past | [zelda3-retro-go-sd](https://github.com/sylverb/zelda3-retro-go-sd) | A Link to the Past (USA) | `/homebrews/zelda3_assets.dat` |

### Zelda 3 en más idiomas

El port de Zelda 3 puede cambiar de idioma en su menú PAUSE/SET, con los idiomas que lleve
su `zelda3_assets.dat`. Elige a la vez la ROM USA **y** las ROMs traducidas: la página añade
el texto y la fuente de cada una (alemán, francés, francés de Canadá, inglés europeo, y las
traducciones de romhacking.net al español, polaco, portugués, neerlandés, sueco y English
Redux; cada una reconocida por su SHA-1, la lista que trae el propio extractor). Una
traducción también se puede añadir como parche (`.ips`, `.bps`, `.ups`, o el `.zip` en que
viene): la página lo aplica a la ROM USA, con y sin cabecera de copión, y usa el resultado
si su SHA-1 está en esa lista.

### Cómo usarla

1. Instala el port desde su release (por ejemplo `/homebrews/Super Mario World.bin`).
2. Abre la página y arrastra tu ROM. Reconoce el juego por la huella SHA-1 de la ROM.
3. Pulsa el botón, espera (unos segundos; la primera vez el navegador además descarga
   Python, unos 17 MB) y descarga el archivo. Después de esa primera vez, funciona también
   sin conexión.
4. Cópialo donde indica la página en la tarjeta SD. La ROM no hace falta en la tarjeta.

### Cómo funciona

La página ejecuta el extractor de cada port, la herramienta en Python que lanza su `make`,
sin modificar, con [Pyodide](https://pyodide.org) (Python compilado para el navegador),
así que el archivo es el mismo que genera una compilación del port. La herramienta de cada
juego se copia en `games/<id>/` desde un commit concreto del port (el de su release),
que queda anotado en `game.json`. Los detalles técnicos están en la parte en inglés.

### Créditos y licencia

Los extractores son de [snesrev](https://github.com/snesrev) y colaboradores, adaptados por
[sylverb](https://github.com/sylverb) para la Game & Watch, con licencia MIT (cada
`games/<id>/LICENSE.txt`). El código propio de esta página también es MIT (`LICENSE`). [Pyodide](https://github.com/pyodide/pyodide) (MPL 2.0) se incluye sin modificar. Sin
relación con Nintendo; usa ROMs de tu propiedad.
