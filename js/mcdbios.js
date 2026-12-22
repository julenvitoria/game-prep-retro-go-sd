// Mega-CD BIOS: which one each file is, whether the Mega-CD core (megacd-retro-go-sd) can use
// it, and the name it needs in /bios/megacd -- by its CRC32, in the browser: nothing is sent
// anywhere. The names are those of MAME's list (mdconsole.cpp) and of the date and version each
// BIOS carries; "tested" is with the core, "mame" is only known from that list. The files may
// come loose or in a .zip or .7z, and with the bytes of each word swapped (as MAME's own are):
// the copy to save has them in order, the only one the core reads. Its texts are here, in the
// page's twelve languages (English when one is missing); it repaints when the language changes.
import { lang } from "./i18n.js";
import { unpacked } from "./archive.js";

// crc32: [region, name, status, source, note]
// status: best (recommended), ok (works), known (an official one, not tried), no (cannot be
// used). note: a key of the texts' notes.
const BIOS = {
  "d48c44b5": ["U", "Sega CDX v2.21X", "best", "tested", "quick"],
  "c6d10268": ["U", "Sega CD 1 v1.10", "ok", "tested"],
  "9f6f6276": ["U", "Sega CD 2 v2.00W", "ok", "tested"],
  "2e49d72c": ["U", "Sega CD 2 v2.11X", "ok", "tested"],
  "290f8e33": ["U", "JVC X'Eye v2.00", "ok", "tested"],
  "4a940d4a": ["U", "Sega CDX v2.21X", "ok", "tested", "ram"],
  "b0519ed3": ["U", "Sega CD 2 v2.11X", "ok", "tested", "ram"],
  "8af65f58": ["U", "Sega CD 2 v2.00", "known", "mame"],
  "e7e3afe2": ["U", "Sega CD 1 v1.00", "known"],
  "340b4be4": ["U", "Sega CD 2 v2.00", "no", "tested", "bad"],
  "7f7677cc": ["U", "Sega CD 2 v2.00W", "no", "", "changed"],
  "50cd3d23": ["U", "Pioneer LaserActive v1.04", "no", "tested", "laser"],
  "3b10cf41": ["U", "Pioneer LaserActive v0.98", "no", "tested", "laser"],
  "aacb851e": ["E", "Sega Multi-Mega v2.21X", "best", "tested", "quick"],
  "34d3cce1": ["E", "Sega Multi-Mega v2.21X", "ok", "tested", "ram"],
  "529ac15a": ["E", "Mega-CD 1 v1.00", "ok", "tested"],
  "0507b590": ["E", "Mega-CD 2 v2.00", "ok", "tested"],
  "4d5cb8da": ["E", "Mega-CD 2 v2.00W", "ok", "tested"],
  "9b1ffc6f": ["E", "Mega-CD 2 v2.00", "ok", "tested", "ram"],
  "d344f125": ["E", "Mega-CD 2 v2.00W", "ok", "tested", "ram"],
  "dd6cc972": ["J", "Mega-CD 2 v2.00C", "best", "tested", "quick"],
  "9d2da8f2": ["J", "Mega-CD 1 v1.00P", "ok", "tested"],
  "4be18ff6": ["J", "Mega-CD 1 v1.11", "ok", "tested"],
  "9bce40b2": ["J", "Mega-CD 1 v1.00G", "ok", "tested"],
  "f18dde5b": ["J", "Mega-CD 1 v1.00L", "ok", "tested"],
  "2ea250c0": ["J", "Mega-CD 1 v1.00O", "ok", "tested"],
  "550f30bb": ["J", "Mega-CD 1 v1.00S", "ok", "tested"],
  "d21fe71d": ["J", "Wondermega v1.00W", "ok", "tested"],
  "2b19972f": ["J", "Wondermega M2 v2.00", "ok", "tested"],
  "8052c7a0": ["J", "Aiwa CSD-GM1 v2.11C", "ok", "tested"],
  "41af44c4": ["J", "Mega-CD 1 v1.00C", "known", "mame"],
  "00eedb3a": ["J", "Pioneer LaserActive v0.98", "no", "tested", "laser"],
  "474aaa44": ["J", "Pioneer LaserActive v1.05", "no", "mame", "laser"],
  "170ca9da": ["", "Datel CDX Pro v1.8i", "no", "", "datel"],
  "d640553e": ["", "Datel CDX Pro v1.8i", "no", "", "datel"],
  "e7f3a492": ["", "Datel CDX Pro v1.70", "no", "", "datel"],
};
// Only known by the CRC of its chip, which has the bytes swapped.
const CHIPS = { "391a80d2": ["E", "Mega-CD 2 v2.11X", "known", "mame"] };
const CARD = { U: "bios_CD_U.bin", E: "bios_CD_E.bin", J: "bios_CD_J.bin" };
const RANK = { best: 0, ok: 1, known: 2 };
const SIZE = 0x20000;                  // of every one of the console's
const LIMIT = 1 << 20;                 // nothing bigger is looked at

const TEXTS = {
  en: {
    title: "Mega-CD BIOS", intro: "For the Mega-CD core: pick your BIOS files and this tells you which BIOS each one is, whether it works and the name it needs in /bios/megacd on the SD card. The files stay on your device.",
    drop: "Drop your Mega-CD BIOS files here or click to choose", hint: "Loose (.bin) or in a .zip or .7z",
    best: "Recommended", ok: "Works", known: "Not tried", no: "Do not use",
    odd: "A Mega-CD BIOS this page does not know: modified, or a bad copy? The core warns about it.", not: "Not a Mega-CD BIOS.", none: "No Mega-CD BIOS in it.",
    name: "On the card: /bios/megacd/{0}", swapped: "Its bytes are in another order, which the core does not read: save it from here.",
    summary: "For the core", missing: "missing (for discs from {0})", save: "Save {0}", from: "from {0}", clear: "Clear the list", U: "USA", E: "Europe", J: "Japan",
    states: "If you change the BIOS, the states saved with the other one do not load until you put it back: keep a copy. The games' own saves are not affected.",
    notes: { quick: "the quickest to start", ram: "read from a running console: 2 bytes differ, and it works the same", bad: "bad copy", changed: "modified", laser: "the games do not start", datel: "a cartridge's, not the console's BIOS" },
  },
  es: {
    title: "BIOS de Mega-CD", intro: "Para el núcleo de Mega-CD: elige tus archivos de BIOS y te dice qué BIOS es cada uno, si funciona y qué nombre lleva en /bios/megacd de la tarjeta SD. Los archivos no salen de tu dispositivo.",
    drop: "Suelta aquí tus BIOS de Mega-CD o pulsa para elegirlas", hint: "Sueltas (.bin) o en un .zip o .7z",
    best: "Recomendada", ok: "Funciona", known: "Sin probar", no: "No la uses",
    odd: "Una BIOS de Mega-CD que esta página no conoce: ¿modificada o mal copiada? El núcleo avisa de ello.", not: "No es una BIOS de Mega-CD.", none: "No hay ninguna BIOS de Mega-CD dentro.",
    name: "En la tarjeta: /bios/megacd/{0}", swapped: "Tiene los bytes en otro orden, que el núcleo no lee: guárdala desde aquí.",
    summary: "Para el núcleo", missing: "falta (para los discos de {0})", save: "Guardar {0}", from: "de {0}", clear: "Vaciar la lista", U: "EE. UU.", E: "Europa", J: "Japón",
    states: "Si cambias de BIOS, los estados guardados con la otra no se cargan hasta que la vuelvas a poner: guarda una copia. Las partidas que guardan los propios juegos no se ven afectadas.",
    notes: { quick: "la que antes arranca", ram: "leída con la consola en marcha: cambian 2 bytes y funciona igual", bad: "mal copiada", changed: "modificada", laser: "los juegos no arrancan", datel: "es de un cartucho, no la BIOS de la consola" },
  },
  fr: {
    title: "BIOS Mega-CD", intro: "Pour le cœur Mega-CD : choisissez vos fichiers de BIOS et la page indique quel BIOS est chacun, s'il fonctionne et le nom à lui donner dans /bios/megacd sur la carte SD. Les fichiers restent sur votre appareil.",
    drop: "Déposez ici vos BIOS Mega-CD ou cliquez pour les choisir", hint: "Seuls (.bin) ou dans un .zip ou .7z",
    best: "Recommandé", ok: "Fonctionne", known: "Pas essayé", no: "À éviter",
    odd: "Un BIOS Mega-CD que cette page ne connaît pas : modifié ou mal copié ? Le cœur le signale.", not: "Ce n'est pas un BIOS Mega-CD.", none: "Aucun BIOS Mega-CD dedans.",
    name: "Sur la carte : /bios/megacd/{0}", swapped: "Ses octets sont dans un autre ordre, que le cœur ne lit pas : enregistrez-le d'ici.",
    summary: "Pour le cœur", missing: "manquant (pour les disques : {0})", save: "Enregistrer {0}", from: "de {0}", clear: "Vider la liste", U: "États-Unis", E: "Europe", J: "Japon",
    states: "Si vous changez de BIOS, les états enregistrés avec l'autre ne se chargent plus tant que vous ne le remettez pas : gardez-en une copie. Les sauvegardes des jeux eux-mêmes ne sont pas concernées.",
    notes: { quick: "le plus rapide à démarrer", ram: "lu sur une console en marche : 2 octets changent et il fonctionne pareil", bad: "mal copié", changed: "modifié", laser: "les jeux ne démarrent pas", datel: "celui d'une cartouche, pas le BIOS de la console" },
  },
  de: {
    title: "Mega-CD-BIOS", intro: "Für den Mega-CD-Core: Wähle deine BIOS-Dateien, und die Seite zeigt, welches BIOS jede ist, ob es funktioniert und welchen Namen es in /bios/megacd auf der SD-Karte braucht. Die Dateien bleiben auf deinem Gerät.",
    drop: "Mega-CD-BIOS-Dateien hier ablegen oder klicken zum Auswählen", hint: "Einzeln (.bin) oder in einer .zip oder .7z",
    best: "Empfohlen", ok: "Funktioniert", known: "Nicht getestet", no: "Nicht verwenden",
    odd: "Ein Mega-CD-BIOS, das diese Seite nicht kennt: verändert oder schlecht kopiert? Der Core weist darauf hin.", not: "Kein Mega-CD-BIOS.", none: "Kein Mega-CD-BIOS darin.",
    name: "Auf der Karte: /bios/megacd/{0}", swapped: "Die Bytes stehen in einer anderen Reihenfolge, die der Core nicht liest: Speichere es von hier.",
    summary: "Für den Core", missing: "fehlt (für Discs: {0})", save: "{0} speichern", from: "aus {0}", clear: "Liste leeren", U: "USA", E: "Europa", J: "Japan",
    states: "Wenn du das BIOS wechselst, laden die mit dem anderen gespeicherten Speicherstände erst wieder, wenn du es zurücklegst: Behalte eine Kopie. Die Spielstände der Spiele selbst sind nicht betroffen.",
    notes: { quick: "startet am schnellsten", ram: "aus einer laufenden Konsole gelesen: 2 Bytes weichen ab, es funktioniert genauso", bad: "schlecht kopiert", changed: "verändert", laser: "die Spiele starten nicht", datel: "von einem Modul, nicht das BIOS der Konsole" },
  },
  it: {
    title: "BIOS del Mega-CD", intro: "Per il core Mega-CD: scegli i tuoi file di BIOS e la pagina ti dice quale BIOS è ciascuno, se funziona e il nome che deve avere in /bios/megacd sulla scheda SD. I file restano sul tuo dispositivo.",
    drop: "Trascina qui i BIOS del Mega-CD o fai clic per sceglierli", hint: "Da soli (.bin) o in un .zip o .7z",
    best: "Consigliato", ok: "Funziona", known: "Non provato", no: "Da non usare",
    odd: "Un BIOS Mega-CD che questa pagina non conosce: modificato o copiato male? Il core lo segnala.", not: "Non è un BIOS Mega-CD.", none: "Dentro non c'è nessun BIOS Mega-CD.",
    name: "Sulla scheda: /bios/megacd/{0}", swapped: "Ha i byte in un altro ordine, che il core non legge: salvalo da qui.",
    summary: "Per il core", missing: "manca (per i dischi: {0})", save: "Salva {0}", from: "da {0}", clear: "Svuota l'elenco", U: "USA", E: "Europa", J: "Giappone",
    states: "Se cambi BIOS, gli stati salvati con l'altro non si caricano finché non lo rimetti: tienine una copia. I salvataggi dei giochi stessi non ne risentono.",
    notes: { quick: "il più rapido ad avviarsi", ram: "letto da una console accesa: cambiano 2 byte e funziona allo stesso modo", bad: "copiato male", changed: "modificato", laser: "i giochi non partono", datel: "di una cartuccia, non il BIOS della console" },
  },
  "pt-PT": {
    title: "BIOS da Mega-CD", intro: "Para o núcleo Mega-CD: escolhe os teus ficheiros de BIOS e a página diz-te que BIOS é cada um, se funciona e o nome que deve ter em /bios/megacd no cartão SD. Os ficheiros ficam no teu dispositivo.",
    drop: "Larga aqui as BIOS da Mega-CD ou clica para as escolher", hint: "Soltas (.bin) ou num .zip ou .7z",
    best: "Recomendada", ok: "Funciona", known: "Não testada", no: "Não uses",
    odd: "Uma BIOS de Mega-CD que esta página não conhece: modificada ou mal copiada? O núcleo avisa.", not: "Não é uma BIOS de Mega-CD.", none: "Não há nenhuma BIOS de Mega-CD lá dentro.",
    name: "No cartão: /bios/megacd/{0}", swapped: "Tem os bytes noutra ordem, que o núcleo não lê: guarda-a a partir daqui.",
    summary: "Para o núcleo", missing: "falta (para os discos: {0})", save: "Guardar {0}", from: "de {0}", clear: "Limpar a lista", U: "EUA", E: "Europa", J: "Japão",
    states: "Se mudares de BIOS, os estados guardados com a outra não carregam até a voltares a pôr: guarda uma cópia. Os jogos gravados pelos próprios jogos não são afetados.",
    notes: { quick: "a que arranca mais depressa", ram: "lida com a consola ligada: mudam 2 bytes e funciona da mesma forma", bad: "mal copiada", changed: "modificada", laser: "os jogos não arrancam", datel: "é de um cartucho, não a BIOS da consola" },
  },
  "pt-BR": {
    title: "BIOS do Mega-CD", intro: "Para o núcleo Mega-CD: escolha seus arquivos de BIOS e a página diz qual BIOS é cada um, se funciona e o nome que ele precisa ter em /bios/megacd no cartão SD. Os arquivos ficam no seu aparelho.",
    drop: "Solte aqui suas BIOS do Mega-CD ou clique para escolher", hint: "Soltas (.bin) ou em um .zip ou .7z",
    best: "Recomendada", ok: "Funciona", known: "Não testada", no: "Não use",
    odd: "Uma BIOS de Mega-CD que esta página não conhece: modificada ou mal copiada? O núcleo avisa.", not: "Não é uma BIOS de Mega-CD.", none: "Não há nenhuma BIOS de Mega-CD dentro.",
    name: "No cartão: /bios/megacd/{0}", swapped: "Está com os bytes em outra ordem, que o núcleo não lê: salve-a a partir daqui.",
    summary: "Para o núcleo", missing: "falta (para os discos: {0})", save: "Salvar {0}", from: "de {0}", clear: "Limpar a lista", U: "EUA", E: "Europa", J: "Japão",
    states: "Se você trocar de BIOS, os estados salvos com a outra não carregam até você colocá-la de volta: guarde uma cópia. Os saves dos próprios jogos não são afetados.",
    notes: { quick: "a que inicia mais rápido", ram: "lida com o console ligado: mudam 2 bytes e funciona do mesmo jeito", bad: "mal copiada", changed: "modificada", laser: "os jogos não iniciam", datel: "é de um cartucho, não a BIOS do console" },
  },
  ru: {
    title: "BIOS Mega-CD", intro: "Для ядра Mega-CD: выберите файлы BIOS, и страница покажет, что это за BIOS, работает ли он и какое имя ему нужно в /bios/megacd на SD-карте. Файлы остаются на вашем устройстве.",
    drop: "Перетащите сюда файлы BIOS Mega-CD или нажмите, чтобы выбрать", hint: "По отдельности (.bin) или в .zip либо .7z",
    best: "Рекомендуется", ok: "Работает", known: "Не проверялся", no: "Не используйте",
    odd: "BIOS Mega-CD, которого эта страница не знает: изменён или плохо скопирован? Ядро об этом предупредит.", not: "Это не BIOS Mega-CD.", none: "Внутри нет BIOS Mega-CD.",
    name: "На карте: /bios/megacd/{0}", swapped: "Байты идут в другом порядке, который ядро не читает: сохраните файл отсюда.",
    summary: "Для ядра", missing: "нет (для дисков: {0})", save: "Сохранить {0}", from: "из {0}", clear: "Очистить список", U: "США", E: "Европа", J: "Япония",
    states: "Если сменить BIOS, состояния, сохранённые с другим, не загрузятся, пока вы его не вернёте: оставьте копию. Сохранения самих игр это не затрагивает.",
    notes: { quick: "запускается быстрее всех", ram: "считан с работающей консоли: отличаются 2 байта, работает так же", bad: "плохая копия", changed: "изменён", laser: "игры не запускаются", datel: "из картриджа, а не BIOS консоли" },
  },
  zh: {
    title: "Mega-CD BIOS", intro: "用于 Mega-CD 核心：选择你的 BIOS 文件，页面会告诉你每个文件是哪个 BIOS、能否使用，以及它在 SD 卡 /bios/megacd 中应使用的文件名。文件不会离开你的设备。",
    drop: "把 Mega-CD BIOS 文件拖到这里，或点击选择", hint: "单独的文件（.bin），或装在 .zip、.7z 中",
    best: "推荐", ok: "可用", known: "未测试", no: "不要使用",
    odd: "本页面不认识的 Mega-CD BIOS：被修改过或复制有误？核心会提示。", not: "不是 Mega-CD BIOS。", none: "里面没有 Mega-CD BIOS。",
    name: "放在卡上：/bios/megacd/{0}", swapped: "它的字节顺序不同，核心无法读取：请从这里保存。",
    summary: "核心所需", missing: "缺少（用于{0}的光盘）", save: "保存 {0}", from: "来自 {0}", clear: "清空列表", U: "美国", E: "欧洲", J: "日本",
    states: "更换 BIOS 后，用另一个 BIOS 保存的即时存档无法读取，换回来才行：请留一份副本。游戏自己的存档不受影响。",
    notes: { quick: "启动最快", ram: "从运行中的主机读出：有 2 个字节不同，使用效果一样", bad: "复制有误", changed: "被修改过", laser: "游戏无法启动", datel: "属于卡带，不是主机的 BIOS" },
  },
  "zh-Hant": {
    title: "Mega-CD BIOS", intro: "用於 Mega-CD 核心：選擇你的 BIOS 檔案，頁面會告訴你每個檔案是哪個 BIOS、能否使用，以及它在 SD 卡 /bios/megacd 中應使用的檔名。檔案不會離開你的裝置。",
    drop: "把 Mega-CD BIOS 檔案拖到這裡，或點擊選擇", hint: "單獨的檔案（.bin），或裝在 .zip、.7z 中",
    best: "推薦", ok: "可用", known: "未測試", no: "不要使用",
    odd: "本頁面不認得的 Mega-CD BIOS：被修改過或複製有誤？核心會提示。", not: "不是 Mega-CD BIOS。", none: "裡面沒有 Mega-CD BIOS。",
    name: "放在卡上：/bios/megacd/{0}", swapped: "它的位元組順序不同，核心無法讀取：請從這裡儲存。",
    summary: "核心所需", missing: "缺少（用於{0}的光碟）", save: "儲存 {0}", from: "來自 {0}", clear: "清空清單", U: "美國", E: "歐洲", J: "日本",
    states: "更換 BIOS 後，用另一個 BIOS 儲存的即時存檔無法讀取，換回來才行：請留一份副本。遊戲自己的存檔不受影響。",
    notes: { quick: "啟動最快", ram: "從運作中的主機讀出：有 2 個位元組不同，使用效果一樣", bad: "複製有誤", changed: "被修改過", laser: "遊戲無法啟動", datel: "屬於卡帶，不是主機的 BIOS" },
  },
  ja: {
    title: "Mega-CD の BIOS", intro: "Mega-CD コア用：BIOS ファイルを選ぶと、それぞれがどの BIOS か、使えるか、SD カードの /bios/megacd に置くときのファイル名を表示します。ファイルは端末から送信されません。",
    drop: "Mega-CD の BIOS ファイルをここにドロップ、またはクリックして選択", hint: "単体（.bin）、または .zip・.7z の中",
    best: "推奨", ok: "使用可", known: "未テスト", no: "使用しないでください",
    odd: "このページが知らない Mega-CD の BIOS です：改変された、またはコピーの失敗？ コアが警告を出します。", not: "Mega-CD の BIOS ではありません。", none: "中に Mega-CD の BIOS がありません。",
    name: "カード上：/bios/megacd/{0}", swapped: "バイトの並びが違い、コアでは読めません：ここから保存してください。",
    summary: "コアに必要なもの", missing: "なし（{0}のディスク用）", save: "{0} を保存", from: "{0} から", clear: "リストを消去", U: "アメリカ", E: "ヨーロッパ", J: "日本",
    states: "BIOS を替えると、別の BIOS で保存したステートは、元に戻すまで読み込めません：コピーを残しておいてください。ゲーム自身のセーブには影響しません。",
    notes: { quick: "起動が最も速い", ram: "動作中の本体から読み出したもの：2 バイト違うだけで、同じように動きます", bad: "コピーの失敗", changed: "改変されたもの", laser: "ゲームが起動しません", datel: "カートリッジのもので、本体の BIOS ではありません" },
  },
  ko: {
    title: "Mega-CD BIOS", intro: "Mega-CD 코어용: BIOS 파일을 고르면 각 파일이 어떤 BIOS인지, 작동하는지, SD 카드의 /bios/megacd에 어떤 이름으로 두어야 하는지 알려 줍니다. 파일은 기기 밖으로 나가지 않습니다.",
    drop: "Mega-CD BIOS 파일을 여기에 끌어다 놓거나 클릭해서 고르세요", hint: "낱개 파일(.bin) 또는 .zip, .7z 안에 든 것",
    best: "추천", ok: "작동함", known: "테스트 안 함", no: "사용하지 마세요",
    odd: "이 페이지가 모르는 Mega-CD BIOS입니다: 수정되었거나 잘못 복사된 파일? 코어가 알려 줍니다.", not: "Mega-CD BIOS가 아닙니다.", none: "안에 Mega-CD BIOS가 없습니다.",
    name: "카드 위치: /bios/megacd/{0}", swapped: "바이트 순서가 달라 코어가 읽지 못합니다. 여기에서 저장하세요.",
    summary: "코어에 필요한 것", missing: "없음({0} 디스크용)", save: "{0} 저장", from: "{0}에서", clear: "목록 비우기", U: "미국", E: "유럽", J: "일본",
    states: "BIOS를 바꾸면 다른 BIOS로 저장한 상태는 그 BIOS를 되돌려 놓을 때까지 불러올 수 없습니다. 사본을 보관하세요. 게임 자체의 세이브는 영향을 받지 않습니다.",
    notes: { quick: "가장 빨리 시작함", ram: "작동 중인 본체에서 읽은 것: 2바이트가 다르며 똑같이 작동함", bad: "잘못 복사됨", changed: "수정됨", laser: "게임이 시작되지 않음", datel: "카트리지의 것으로, 본체의 BIOS가 아님" },
  },
};

function T(key, ...args) {
  const L = TEXTS[lang()] || TEXTS.en;
  let s = L[key] ?? TEXTS.en[key] ?? "";
  args.forEach((v, i) => { s = s.replaceAll(`{${i}}`, v); });
  return s;
}
function note(key) { return (TEXTS[lang()] || TEXTS.en).notes?.[key] ?? TEXTS.en.notes[key]; }

const $ = (id) => document.getElementById(id);
let checked = [];           // what each file picked turned out to be (look, below)
const urls = [];            // the object URLs of the files offered to save

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = (n >>> 1) ^ (0xEDB88320 & -(n & 1)); return n; });
function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (~c >>> 0).toString(16).padStart(8, "0");
}

function swap(bytes) {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i + 1 < bytes.length; i += 2) { out[i] = bytes[i + 1]; out[i + 1] = bytes[i]; }
  return out;
}

const text = (bytes, at, n) => String.fromCharCode(...bytes.subarray(at, at + n));

// One file: {name, size, crc, bytes (in the order the core reads), swapped, bios} -- bios is its
// row of the table, or [region, the name it gives itself] of one that is not there, or nothing.
function look(name, bytes) {
  const turned = swap(bytes), crc = crc32(bytes), other = crc32(turned);
  const of = (bios, swapped) => ({ name, size: bytes.length, crc, bytes: swapped ? turned : bytes, swapped, bios });
  if (BIOS[crc]) return of(BIOS[crc], false);
  if (BIOS[other]) return of(BIOS[other], true);
  if (CHIPS[other]) return of(CHIPS[other], false);
  if (CHIPS[crc]) return of(CHIPS[crc], true);
  if (bytes.length === SIZE)
    for (const [b, swapped] of [[bytes, false], [turned, true]])
      if (text(b, 0x100, 4) === "SEGA" && /BOOT/.test(text(b, 0x120, 48)))
        return of([CARD[text(b, 0x1f0, 1)] ? text(b, 0x1f0, 1) : "", text(b, 0x120, 48).replace(/\s+/g, " ").trim(), "odd"], swapped);
  return of(null, false);
}

// The files in a .zip that may be a BIOS (a .7z comes here made one: js/archive.js).
async function inside(zip) {
  const from = Math.max(0, zip.size - 65557), end = new DataView(await zip.slice(from).arrayBuffer());
  let e = end.byteLength - 22;
  while (e >= 0 && end.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return [];
  const at = end.getUint32(e + 16, true), list = new DataView(await zip.slice(at, at + end.getUint32(e + 12, true)).arrayBuffer()), out = [];
  for (let p = 0; p + 46 <= list.byteLength && list.getUint32(p, true) === 0x02014b50;) {
    const n = list.getUint16(p + 28, true), method = list.getUint16(p + 10, true), locked = list.getUint16(p + 8, true) & 1;
    const packed = list.getUint32(p + 20, true), size = list.getUint32(p + 24, true), start = list.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, n));
    p += 46 + n + list.getUint16(p + 30, true) + list.getUint16(p + 32, true);
    if (locked || size < 0x10000 || size > LIMIT || (method !== 0 && method !== 8)) continue;
    const h = new DataView(await zip.slice(start, start + 30).arrayBuffer());
    const data = start + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = zip.slice(data, data + packed);
    const bytes = await new Response(method ? body.stream().pipeThrough(new DecompressionStream("deflate-raw")) : body).arrayBuffer();
    out.push({ name: name.split("/").pop(), bytes: new Uint8Array(bytes) });
  }
  return out;
}

async function examine(chosen) {
  const { files, bad } = await unpacked(chosen, () => {}, new AbortController().signal), out = bad.map((name) => ({ name, none: true }));
  for (const f of files) {
    const zip = (await f.slice(0, 4).text()) === "PK\x03\x04";
    if (zip) {
      const name = f.gwxFrom || f.name, got = (await inside(f).catch(() => [])).map((x) => look(x.name, x.bytes)).filter((x) => x.bios);
      out.push(...(got.length ? got : [{ name, none: true }]));
    } else if (f.size > LIMIT) {
      out.push({ name: f.name, size: f.size });
    } else {
      out.push(look(f.name, new Uint8Array(await f.arrayBuffer())));
    }
  }
  return out;
}

function el(tag, cls, content) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (content !== undefined) e.textContent = content;
  return e;
}

function offer(box, name, bytes) {
  const u = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  urls.push(u);
  const a = el("a", "btn", T("save", name));
  a.href = u;
  a.download = name;
  box.append(a, " ");
}

function render() {
  const out = $("mcdbiosOut");
  out.replaceChildren();
  urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  if (!checked.length) return;
  const found = {};                    // region -> {rank, what, name, bytes}
  const list = el("ul", "c64list");
  for (const c of checked) {
    const li = el("li");
    li.append(el("strong", "", c.name), el("span", "muted", c.size ? `  ${c.size} B${c.crc ? `  · CRC32 ${c.crc}` : ""}` : ""));
    if (!c.bios) {
      li.append(el("div", "err", T(c.none ? "none" : "not")));
    } else {
      const [region, what, status, , n] = c.bios, where = region ? ` · ${T(region)}` : "";
      if (status === "odd") {
        li.append(el("div", "", what + where), el("div", "err", T("odd")));
      } else {
        const line = el("div");
        line.append(el("span", `pill c64-${status === "known" ? "part" : status}`, T(status)), " ", el("span", "", what + where + (n ? ` — ${note(n)}` : "")));
        li.append(line);
      }
      if (status in RANK) {
        li.append(el("div", "", T("name", CARD[region])));
        if (c.swapped) li.append(el("div", "err", T("swapped")));
        if (!found[region] || RANK[status] < found[region].rank) found[region] = { rank: RANK[status], what, name: c.name, bytes: c.bytes };
      }
    }
    list.append(li);
  }
  out.append(list, el("h3", "", T("summary")));
  const sum = el("ul", "c64list"), saves = el("div", "row");
  for (const region of ["U", "E", "J"]) {
    const li = el("li"), f = found[region];
    li.append(el("code", "", `/bios/megacd/${CARD[region]}`), " ");
    if (f) {
      li.append(el("span", "", `${f.what} (${T("from", f.name)})`));
      offer(saves, CARD[region], f.bytes);
    } else {
      li.append(el("span", "muted", T("missing", T(region))));
    }
    sum.append(li);
  }
  const clear = el("button", "btn", T("clear"));
  clear.addEventListener("click", () => { checked = []; render(); });
  saves.append(clear);
  out.append(sum, saves, el("p", "note", T("states")));
}

function texts() {
  $("mcdbiosTitle").textContent = T("title");
  $("mcdbiosIntro").textContent = T("intro");
  $("mcdbiosDropTitle").textContent = T("drop");
  $("mcdbiosDropHint").textContent = T("hint");
  render();
}

// Files picked or dropped are added to those already there (a phone picks one at a time).
async function take(files) {
  if (!files || !files.length) return;
  for (const c of await examine([...files]))
    if (!checked.some((o) => o.name === c.name && o.crc === c.crc)) checked.push(c);
  render();
}

function main() {
  if (!$("mcdbios")) return;
  const drop = $("mcdbiosDrop"), file = $("mcdbiosFile");
  drop.addEventListener("click", () => file.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  file.addEventListener("change", () => { take(file.files); file.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files); });
  // (the language is put on <html lang> by js/app.js: repainted whenever it changes)
  new MutationObserver(texts).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  texts();
}

main();
