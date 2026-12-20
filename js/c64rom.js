// C64 ROMs: which Commodore ROM each file is, whether the C64 core (c64-retro-go-sd) can use
// it, and the name it needs in /bios/c64 -- by its SHA-1, in the browser: nothing is sent
// anywhere. The table is the core's docs/roms.md and tools/check_roms.py: "tested" there with
// VICE's set, "mame" from MAME's lists. A C64C's combined chip is split into BASIC and KERNAL
// and the 1541's two halves joined, both offered as files to save. Its texts are here, in the
// page's twelve languages (English when one is missing); it repaints when the language changes.
import { lang } from "./i18n.js";

// sha1: [role, name, status, source, note]
// status: best (recommended), ok (works), poor (works, not advised), no (cannot be used),
// part (a piece to split or join). note: a key of the texts' notes.
const ROMS = {
  "79015323128650c742a3694c9429aa91f355905e": ["basic", "BASIC V2 901226-01", "best", "tested"],
  "1d503e56df85a62fee696e7618dc5b4e781df1bb": ["kernal", "KERNAL rev. 3 (901227-03)", "best", "tested"],
  "0e2e4ee3f2d41f00bed72f9ab588b83e306fdb13": ["kernal", "KERNAL rev. 2 (901227-02)", "ok", "tested"],
  "87cc04d61fc748b82df09856847bb5c2754a2033": ["kernal", "KERNAL rev. 1 (901227-01)", "poor", "tested", "tape"],
  "aa136e91ecf3c5ac64f696b3dbcbfc5ba0871c98": ["kernal", "SX-64 KERNAL (251104-04)", "poor", "tested", "sx64"],
  "6c4fa9465f6091b174df27dfe679499df447503c": ["kernal", "Educator 64 KERNAL (901246-01)", "poor", "tested", "bw"],
  "4ff0f11e80f4b57430d8f0c3799ed0f0e0f4565d": ["kernal", "Japanese KERNAL (906145-02)", "poor", "tested", "jp"],
  "3ad6cc1837c679a11f551ad1cf1a32dd84ace719": ["kernal", "C64 Games System KERNAL (390852-01)", "no", "tested", "gs"],
  "e4f52d9b36c030eb94524eb49f6f0774c1d02e5e": ["kernal", "Swedish KERNAL", "poor", "mame", "local"],
  "adc7c31e18c7c7413d54802ef2f4193da14711aa": ["chargen", "CHARGEN 901225-01", "best", "tested"],
  "0fad19dbcdb12461c99657b2979dbb5c2e47b527": ["chargen", "Japanese CHARGEN (906143-02)", "poor", "tested", "jp"],
  "4f57259fff9ef1963a4e87165a6f35ca23864c76": ["chargen", "Spanish C64C CHARGEN (325056-03)", "poor", "mame", "local"],
  "446ae58f7110d74d434301491209299f66798d8a": ["chargen", "Swedish CHARGEN", "poor", "mame", "local"],
  "20df25e0ba1c88f31689c1521397c96968967fac": ["chargen", "Swedish CHARGEN (alt.)", "poor", "mame", "local"],
  "ab16f56989b27d89babe5f89c5a8cb3da71a82f0": ["1541", "1541 DOS 325302-01 + 901229-05", "best", "tested"],
  "d3b78c3dbac55f5199f33f3fe0036439811f7fb3": ["1541", "1541-II DOS (251968-03)", "ok", "tested"],
  "8e893932de8cce244117fcea4c46b7c39c6a7765": ["1541", "1541C DOS (251968-01)", "ok", "mame"],
  "38a7a489c7bbc8661cf63476bf1eb07b38b1c704": ["1541", "1541C DOS (251968-02)", "ok", "mame"],
  "8e0547430135ba462525c224e76356bd3d430f11": ["1541-lo", "1541 DOS, lower half (325302-01)", "part", "tested"],
  "7a1054c6156b51c25410caec0f609efb079d3a77": ["1541-hi", "1541 DOS, upper half (901229-01)", "part", "mame"],
  "91321142e226168b1139c30c83896933f317d000": ["1541-hi", "1541 DOS, upper half (901229-02)", "part", "mame"],
  "03d17bd745066f1ead801c5183ac1d3af7809744": ["1541-hi", "1541 DOS, upper half (901229-03)", "part", "mame"],
  "c67f13f13305e4e2100b7f79b6ca2089af07289f": ["1541-hi", "1541 DOS, upper half (901229-04)", "part", "mame"],
  "f5d60777440829e46dc91285e662ba072acd2d8b": ["1541-hi", "1541 DOS, upper half (901229-05)", "part", "tested"],
  "c7f94f4f51d6de4cdc21ecbb7e57bb209f0530c0": ["1541-hi", "1541 DOS, upper half (901229-06)", "part", "mame"],
  "765372a0e16cbb0adf23a07b80f6b682b39fbf88": ["basic+kernal", "C64C BASIC + KERNAL (251913-01)", "part", "tested"],
};
const CARD = { basic: "basic.rom", kernal: "kernal.rom", chargen: "chargen.rom", "1541": "1541.rom" };
const RANK = { best: 0, ok: 1, poor: 2 };

const TEXTS = {
  en: {
    clear: "Clear the list",
    title: "C64 ROMs", intro: "For the Commodore 64 core: pick your ROM files and this tells you which ROM each one is, whether the core can use it and the name it needs in /bios/c64 on the SD card. The files stay on your device.",
    drop: "Drop your C64 ROM files here or click to choose", hint: "BASIC, KERNAL, CHARGEN and the 1541's DOS (.bin, .rom…)",
    best: "Recommended", ok: "Works", poor: "Works, not advised", no: "Cannot be used", part: "A piece",
    mame: "Known from MAME's lists; not tried with the core.", unknown: "Unknown: not a ROM this page knows (modified, or a bad dump?).",
    name: "On the card: /bios/c64/{0}", split: "Split it: the first 8 KB is basic.rom, the rest kernal.rom.", join: "Join it with the other half of the 1541 DOS.",
    summary: "For the core", missing: "missing", diskOnly: "missing (only needed for disks)", save: "Save {0}", from: "from {0}",
    notes: { tape: "tapes do not load", sx64: "no tape, white screen", bw: "black and white screen", jp: "Japanese keyboard and characters", gs: "no BASIC: disks, tapes and programs do not start", local: "some characters differ" },
  },
  es: {
    clear: "Vaciar la lista",
    title: "ROM del C64", intro: "Para el núcleo de Commodore 64: elige tus archivos de ROM y te dice qué ROM es cada uno, si el núcleo puede usarlo y qué nombre lleva en /bios/c64 de la tarjeta SD. Los archivos no salen de tu dispositivo.",
    drop: "Suelta aquí tus ROM del C64 o pulsa para elegirlas", hint: "BASIC, KERNAL, CHARGEN y el DOS de la 1541 (.bin, .rom…)",
    best: "Recomendada", ok: "Funciona", poor: "Funciona, no aconsejada", no: "No se puede usar", part: "Una parte",
    mame: "Conocida por las listas de MAME; no probada con el núcleo.", unknown: "Desconocida: no es una ROM que conozca esta página (¿modificada o mal volcada?).",
    name: "En la tarjeta: /bios/c64/{0}", split: "Divídela: los primeros 8 KB son basic.rom y el resto kernal.rom.", join: "Únela con la otra mitad del DOS de la 1541.",
    summary: "Para el núcleo", missing: "falta", diskOnly: "falta (solo hace falta para discos)", save: "Guardar {0}", from: "de {0}",
    notes: { tape: "las cintas no cargan", sx64: "sin cinta, pantalla blanca", bw: "pantalla en blanco y negro", jp: "teclado y caracteres japoneses", gs: "sin BASIC: discos, cintas y programas no arrancan", local: "cambian algunos caracteres" },
  },
  fr: {
    clear: "Vider la liste",
    title: "ROM du C64", intro: "Pour le cœur Commodore 64 : choisissez vos fichiers ROM et la page indique quelle ROM est chacun, si le cœur peut l'utiliser et le nom à lui donner dans /bios/c64 sur la carte SD. Les fichiers restent sur votre appareil.",
    drop: "Déposez ici vos ROM du C64 ou cliquez pour les choisir", hint: "BASIC, KERNAL, CHARGEN et le DOS de la 1541 (.bin, .rom…)",
    best: "Recommandée", ok: "Fonctionne", poor: "Fonctionne, déconseillée", no: "Inutilisable", part: "Une partie",
    mame: "Connue par les listes de MAME ; pas essayée avec le cœur.", unknown: "Inconnue : cette page ne connaît pas cette ROM (modifiée ou mal copiée ?).",
    name: "Sur la carte : /bios/c64/{0}", split: "Coupez-la : les 8 premiers Ko sont basic.rom, le reste kernal.rom.", join: "Assemblez-la avec l'autre moitié du DOS de la 1541.",
    summary: "Pour le cœur", missing: "manquante", diskOnly: "manquante (seulement pour les disquettes)", save: "Enregistrer {0}", from: "de {0}",
    notes: { tape: "les cassettes ne se chargent pas", sx64: "pas de cassette, écran blanc", bw: "écran noir et blanc", jp: "clavier et caractères japonais", gs: "pas de BASIC : disquettes, cassettes et programmes ne démarrent pas", local: "certains caractères changent" },
  },
  de: {
    clear: "Liste leeren",
    title: "C64-ROMs", intro: "Für den Commodore-64-Core: Wähle deine ROM-Dateien, und die Seite zeigt, welches ROM jede ist, ob der Core sie nutzen kann und welchen Namen sie in /bios/c64 auf der SD-Karte braucht. Die Dateien bleiben auf deinem Gerät.",
    drop: "C64-ROM-Dateien hier ablegen oder klicken zum Auswählen", hint: "BASIC, KERNAL, CHARGEN und das DOS der 1541 (.bin, .rom…)",
    best: "Empfohlen", ok: "Funktioniert", poor: "Funktioniert, nicht empfohlen", no: "Nicht nutzbar", part: "Ein Teil",
    mame: "Aus den Listen von MAME bekannt; mit dem Core nicht getestet.", unknown: "Unbekannt: kein ROM, das diese Seite kennt (verändert oder fehlerhaft ausgelesen?).",
    name: "Auf der Karte: /bios/c64/{0}", split: "Teile es: die ersten 8 KB sind basic.rom, der Rest kernal.rom.", join: "Füge es mit der anderen Hälfte des 1541-DOS zusammen.",
    summary: "Für den Core", missing: "fehlt", diskOnly: "fehlt (nur für Disketten nötig)", save: "{0} speichern", from: "aus {0}",
    notes: { tape: "Kassetten laden nicht", sx64: "keine Kassette, weißer Bildschirm", bw: "schwarz-weißer Bildschirm", jp: "japanische Tastatur und Zeichen", gs: "kein BASIC: Disketten, Kassetten und Programme starten nicht", local: "einige Zeichen sind anders" },
  },
  it: {
    clear: "Svuota l'elenco",
    title: "ROM del C64", intro: "Per il core Commodore 64: scegli i tuoi file ROM e la pagina ti dice quale ROM è ciascuno, se il core può usarlo e il nome che deve avere in /bios/c64 sulla scheda SD. I file restano sul tuo dispositivo.",
    drop: "Trascina qui le ROM del C64 o fai clic per sceglierle", hint: "BASIC, KERNAL, CHARGEN e il DOS della 1541 (.bin, .rom…)",
    best: "Consigliata", ok: "Funziona", poor: "Funziona, sconsigliata", no: "Non utilizzabile", part: "Una parte",
    mame: "Nota dagli elenchi di MAME; non provata con il core.", unknown: "Sconosciuta: questa pagina non conosce questa ROM (modificata o copiata male?).",
    name: "Sulla scheda: /bios/c64/{0}", split: "Dividila: i primi 8 KB sono basic.rom, il resto kernal.rom.", join: "Uniscila all'altra metà del DOS della 1541.",
    summary: "Per il core", missing: "manca", diskOnly: "manca (serve solo per i dischi)", save: "Salva {0}", from: "da {0}",
    notes: { tape: "le cassette non si caricano", sx64: "niente cassetta, schermo bianco", bw: "schermo in bianco e nero", jp: "tastiera e caratteri giapponesi", gs: "niente BASIC: dischi, cassette e programmi non partono", local: "alcuni caratteri cambiano" },
  },
  "pt-PT": {
    clear: "Limpar a lista",
    title: "ROM do C64", intro: "Para o núcleo Commodore 64: escolhe os teus ficheiros ROM e a página diz-te que ROM é cada um, se o núcleo o pode usar e o nome que deve ter em /bios/c64 no cartão SD. Os ficheiros ficam no teu dispositivo.",
    drop: "Larga aqui as ROM do C64 ou clica para as escolher", hint: "BASIC, KERNAL, CHARGEN e o DOS da 1541 (.bin, .rom…)",
    best: "Recomendada", ok: "Funciona", poor: "Funciona, não aconselhada", no: "Não pode ser usada", part: "Uma parte",
    mame: "Conhecida pelas listas do MAME; não testada com o núcleo.", unknown: "Desconhecida: não é uma ROM que esta página conheça (modificada ou mal copiada?).",
    name: "No cartão: /bios/c64/{0}", split: "Divide-a: os primeiros 8 KB são basic.rom e o resto kernal.rom.", join: "Junta-a com a outra metade do DOS da 1541.",
    summary: "Para o núcleo", missing: "falta", diskOnly: "falta (só é precisa para discos)", save: "Guardar {0}", from: "de {0}",
    notes: { tape: "as cassetes não carregam", sx64: "sem cassete, ecrã branco", bw: "ecrã a preto e branco", jp: "teclado e caracteres japoneses", gs: "sem BASIC: discos, cassetes e programas não arrancam", local: "alguns caracteres mudam" },
  },
  "pt-BR": {
    clear: "Limpar a lista",
    title: "ROMs do C64", intro: "Para o núcleo Commodore 64: escolha seus arquivos de ROM e a página diz qual ROM é cada um, se o núcleo pode usá-lo e o nome que ele precisa ter em /bios/c64 no cartão SD. Os arquivos ficam no seu aparelho.",
    drop: "Solte aqui suas ROMs do C64 ou clique para escolher", hint: "BASIC, KERNAL, CHARGEN e o DOS da 1541 (.bin, .rom…)",
    best: "Recomendada", ok: "Funciona", poor: "Funciona, não recomendada", no: "Não pode ser usada", part: "Uma parte",
    mame: "Conhecida pelas listas do MAME; não testada com o núcleo.", unknown: "Desconhecida: não é uma ROM que esta página conheça (modificada ou mal copiada?).",
    name: "No cartão: /bios/c64/{0}", split: "Divida: os primeiros 8 KB são basic.rom e o resto kernal.rom.", join: "Junte com a outra metade do DOS da 1541.",
    summary: "Para o núcleo", missing: "falta", diskOnly: "falta (só precisa para disquetes)", save: "Salvar {0}", from: "de {0}",
    notes: { tape: "as fitas não carregam", sx64: "sem fita, tela branca", bw: "tela em preto e branco", jp: "teclado e caracteres japoneses", gs: "sem BASIC: disquetes, fitas e programas não iniciam", local: "alguns caracteres mudam" },
  },
  ru: {
    clear: "Очистить список",
    title: "ПЗУ C64", intro: "Для ядра Commodore 64: выберите файлы ПЗУ, и страница покажет, что это за ПЗУ, может ли ядро его использовать и какое имя ему нужно в /bios/c64 на SD-карте. Файлы остаются на вашем устройстве.",
    drop: "Перетащите сюда файлы ПЗУ C64 или нажмите, чтобы выбрать", hint: "BASIC, KERNAL, CHARGEN и DOS дисковода 1541 (.bin, .rom…)",
    best: "Рекомендуется", ok: "Работает", poor: "Работает, не рекомендуется", no: "Нельзя использовать", part: "Часть",
    mame: "Известно по спискам MAME; с ядром не проверялось.", unknown: "Неизвестно: эта страница не знает такого ПЗУ (изменено или плохой дамп?).",
    name: "На карте: /bios/c64/{0}", split: "Разделите: первые 8 КБ — basic.rom, остальное — kernal.rom.", join: "Соедините со второй половиной DOS 1541.",
    summary: "Для ядра", missing: "нет", diskOnly: "нет (нужно только для дисков)", save: "Сохранить {0}", from: "из {0}",
    notes: { tape: "кассеты не загружаются", sx64: "нет кассеты, белый экран", bw: "чёрно-белый экран", jp: "японская клавиатура и символы", gs: "нет BASIC: диски, кассеты и программы не запускаются", local: "некоторые символы отличаются" },
  },
  zh: {
    clear: "清空列表",
    title: "C64 ROM", intro: "用于 Commodore 64 核心：选择你的 ROM 文件，页面会告诉你每个文件是哪个 ROM、核心能否使用，以及它在 SD 卡 /bios/c64 中应使用的文件名。文件不会离开你的设备。",
    drop: "把 C64 ROM 文件拖到这里，或点击选择", hint: "BASIC、KERNAL、CHARGEN 和 1541 的 DOS（.bin、.rom…）",
    best: "推荐", ok: "可用", poor: "可用，但不推荐", no: "不能使用", part: "一部分",
    mame: "来自 MAME 的列表；未在核心上测试。", unknown: "未知：本页面不认识这个 ROM（被修改过或转储有误？）。",
    name: "放在卡上：/bios/c64/{0}", split: "需要拆分：前 8 KB 为 basic.rom，其余为 kernal.rom。", join: "需要与 1541 DOS 的另一半合并。",
    summary: "核心所需", missing: "缺少", diskOnly: "缺少（只有磁盘需要）", save: "保存 {0}", from: "来自 {0}",
    notes: { tape: "磁带无法加载", sx64: "没有磁带，白色屏幕", bw: "黑白屏幕", jp: "日文键盘和字符", gs: "没有 BASIC：磁盘、磁带和程序无法启动", local: "部分字符不同" },
  },
  "zh-Hant": {
    clear: "清空清單",
    title: "C64 ROM", intro: "用於 Commodore 64 核心：選擇你的 ROM 檔案，頁面會告訴你每個檔案是哪個 ROM、核心能否使用，以及它在 SD 卡 /bios/c64 中應使用的檔名。檔案不會離開你的裝置。",
    drop: "把 C64 ROM 檔案拖到這裡，或點擊選擇", hint: "BASIC、KERNAL、CHARGEN 和 1541 的 DOS（.bin、.rom…）",
    best: "推薦", ok: "可用", poor: "可用，但不推薦", no: "不能使用", part: "一部分",
    mame: "來自 MAME 的清單；未在核心上測試。", unknown: "未知：本頁面不認得這個 ROM（被修改過或傾印有誤？）。",
    name: "放在卡上：/bios/c64/{0}", split: "需要拆分：前 8 KB 為 basic.rom，其餘為 kernal.rom。", join: "需要與 1541 DOS 的另一半合併。",
    summary: "核心所需", missing: "缺少", diskOnly: "缺少（只有磁碟需要）", save: "儲存 {0}", from: "來自 {0}",
    notes: { tape: "磁帶無法載入", sx64: "沒有磁帶，白色螢幕", bw: "黑白螢幕", jp: "日文鍵盤和字元", gs: "沒有 BASIC：磁碟、磁帶和程式無法啟動", local: "部分字元不同" },
  },
  ja: {
    clear: "リストを消去",
    title: "C64 ROM", intro: "Commodore 64 コア用：ROM ファイルを選ぶと、それぞれがどの ROM か、コアで使えるか、SD カードの /bios/c64 に置くときのファイル名を表示します。ファイルは端末から送信されません。",
    drop: "C64 の ROM ファイルをここにドロップ、またはクリックして選択", hint: "BASIC、KERNAL、CHARGEN、1541 の DOS（.bin、.rom…）",
    best: "推奨", ok: "使用可", poor: "使用可（非推奨）", no: "使用不可", part: "一部分",
    mame: "MAME のリストによるもので、コアでは未テストです。", unknown: "不明：このページが知らない ROM です（改変された、または吸い出しの失敗？）。",
    name: "カード上：/bios/c64/{0}", split: "分割してください：最初の 8 KB が basic.rom、残りが kernal.rom です。", join: "1541 DOS のもう半分と結合してください。",
    summary: "コアに必要なもの", missing: "なし", diskOnly: "なし（ディスクにのみ必要）", save: "{0} を保存", from: "{0} から",
    notes: { tape: "テープが読み込めません", sx64: "テープなし、白い画面", bw: "白黒画面", jp: "日本語キーボードと文字", gs: "BASIC なし：ディスク、テープ、プログラムが起動しません", local: "一部の文字が異なります" },
  },
  ko: {
    clear: "목록 비우기",
    title: "C64 ROM", intro: "Commodore 64 코어용: ROM 파일을 고르면 각 파일이 어떤 ROM인지, 코어에서 쓸 수 있는지, SD 카드의 /bios/c64에 어떤 이름으로 두어야 하는지 알려 줍니다. 파일은 기기 밖으로 나가지 않습니다.",
    drop: "C64 ROM 파일을 여기에 끌어다 놓거나 클릭해서 고르세요", hint: "BASIC, KERNAL, CHARGEN, 1541의 DOS (.bin, .rom…)",
    best: "추천", ok: "작동함", poor: "작동하지만 비추천", no: "사용할 수 없음", part: "일부분",
    mame: "MAME 목록에 있는 것으로, 코어에서는 테스트하지 않았습니다.", unknown: "알 수 없음: 이 페이지가 모르는 ROM입니다(수정되었거나 잘못 덤프된 파일?).",
    name: "카드 위치: /bios/c64/{0}", split: "나누세요: 처음 8 KB는 basic.rom, 나머지는 kernal.rom입니다.", join: "1541 DOS의 나머지 절반과 합치세요.",
    summary: "코어에 필요한 것", missing: "없음", diskOnly: "없음(디스크에만 필요)", save: "{0} 저장", from: "{0}에서",
    notes: { tape: "테이프를 불러올 수 없음", sx64: "테이프 없음, 흰 화면", bw: "흑백 화면", jp: "일본어 키보드와 문자", gs: "BASIC 없음: 디스크, 테이프, 프로그램이 시작되지 않음", local: "일부 문자가 다름" },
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
let checked = [];           // [{file, size, sha1, crc}] of the last files picked
const urls = [];            // the object URLs of the files offered to save

function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return (~c >>> 0).toString(16).padStart(8, "0");
}

async function examine(files) {
  const out = [];
  for (const f of files) {
    if (f.size > 65536) { out.push({ name: f.name, size: f.size }); continue; }  // no ROM is this big
    const bytes = new Uint8Array(await f.arrayBuffer());
    const h = await crypto.subtle.digest("SHA-1", bytes);
    const sha1 = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
    out.push({ name: f.name, size: f.size, bytes, sha1, crc: crc32(bytes) });
  }
  return out;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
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
  const out = $("c64Out");
  out.replaceChildren();
  urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  if (!checked.length) return;
  const found = {};                    // role -> {rank, bytes, what, built}
  let lo = null, hi = null;
  const list = el("ul", "c64list");
  for (const c of checked) {
    const li = el("li");
    li.append(el("strong", "", c.name), el("span", "muted", `  ${c.size} B${c.sha1 ? `  · CRC32 ${c.crc} · SHA-1 ${c.sha1}` : ""}`));
    const r = c.sha1 && ROMS[c.sha1];
    if (!r) {
      li.append(el("div", "err", T("unknown")));
    } else {
      const [role, what, status, source, n] = r;
      const line = el("div");
      line.append(el("span", `pill c64-${status}`, T(status)), " ", el("span", "", what + (n ? ` — ${note(n)}` : "")));
      li.append(line);
      if (source === "mame") li.append(el("div", "muted", T("mame")));
      if (status in RANK) {
        li.append(el("div", "", T("name", CARD[role])));
        if (!found[role] || RANK[status] < found[role].rank) found[role] = { rank: RANK[status], bytes: c.bytes, what, name: c.name };
      } else if (role === "basic+kernal") {
        li.append(el("div", "", T("split")));
        for (const [part, bytes] of [["basic", c.bytes.slice(0, 8192)], ["kernal", c.bytes.slice(8192)]])
          if (!found[part] || found[part].rank > 0) found[part] = { rank: 0, bytes, what, name: c.name, built: true };
      } else if (role === "1541-lo") {
        li.append(el("div", "", T("join"))); lo = c;
      } else if (role === "1541-hi") {
        li.append(el("div", "", T("join"))); if (!hi || what.includes("901229-05")) hi = c;
      }
    }
    list.append(li);
  }
  if (lo && hi && !found["1541"]) {
    const both = new Uint8Array(16384);
    both.set(lo.bytes, 0); both.set(hi.bytes, 8192);
    found["1541"] = { rank: 0, bytes: both, what: "1541 DOS", name: `${lo.name} + ${hi.name}`, built: true };
  }
  out.append(list, el("h3", "", T("summary")));
  const sum = el("ul", "c64list");
  const saves = el("div", "row");
  for (const role of ["basic", "kernal", "chargen", "1541"]) {
    const li = el("li");
    const f = found[role];
    li.append(el("code", "", `/bios/c64/${CARD[role]}`), " ");
    if (f) {
      li.append(el("span", "", `${f.what} (${T("from", f.name)})`));
      offer(saves, CARD[role], f.bytes);
    } else {
      li.append(el("span", "err", role === "1541" ? T("diskOnly") : T("missing")));
    }
    sum.append(li);
  }
  const clear = el("button", "btn", T("clear"));
  clear.addEventListener("click", () => { checked = []; render(); });
  saves.append(clear);
  out.append(sum, saves);
}

function texts() {
  $("c64Title").textContent = T("title");
  $("c64Intro").textContent = T("intro");
  $("c64DropTitle").textContent = T("drop");
  $("c64DropHint").textContent = T("hint");
  render();
}

// Files picked or dropped are added to those already there (a phone picks one at a time).
async function take(files) {
  if (!files || !files.length) return;
  for (const c of await examine([...files]))
    if (!checked.some((o) => o.name === c.name && o.sha1 === c.sha1)) checked.push(c);
  render();
}

function main() {
  if (!$("c64")) return;
  const drop = $("c64Drop"), file = $("c64File");
  drop.addEventListener("click", () => file.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  file.addEventListener("change", () => { take(file.files); file.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files); });
  // the language is set by js/app.js (setLang in js/i18n.js puts it on <html lang>), after it
  // has read the games' list: repainted whenever that attribute changes, whatever the order
  new MutationObserver(texts).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  texts();
}

main();
