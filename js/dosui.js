/* The form of an MS-DOS game (js/dos.js): in view, its name, its program, the console, the
 * buttons and the speed; the rest under "Advanced".
 *
 *   show(box, game, opts, changed)   draws it in `box`; what is changed goes into `opts`, and
 *                                    changed() is called
 */
import { t } from "./i18n.js";
import { BUTTONS, KEYS_OF, KEY_NAMES, keyOf, dosFile, cardName } from "./dos.js";

const CONSOLE = "gwx-console";
let model = "mario";
try { if (localStorage.getItem(CONSOLE) === "zelda") model = "zelda"; } catch { /* not remembered */ }

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const MB = (kb) => `${kb / 1024} MB`;

// A menu: [value, text]...; a known game's own value is added if it is not one of them
function menu(id, label, value, all, help) {
  const list = all.some(([v]) => v === value) ? all : [...all, [value, value]];
  return `<label class="dos-f"><span>${label}</span><select data-o="${id}">` +
    list.map(([v, text]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(text)}</option>`).join("") +
    `</select>${help ? `<small>${help}</small>` : ""}</label>`;
}
const field = (id, label, value, help, more = "") => `<label class="dos-f"><span>${label}</span><input data-o="${id}" value="${esc(value)}" autocomplete="off" autocapitalize="off" spellcheck="false"${more}>${help ? `<small>${help}</small>` : ""}</label>`;
const tick = (id, label, on, help) => `<label class="dos-t"><input type="checkbox" data-o="${id}"${on ? " checked" : ""}><span>${label}${help ? `<small>${help}</small>` : ""}</span></label>`;

export function show(box, game, o, changed) {
  const auto = t("dosAuto"), open = !!box.querySelector("details[open]");
  const keyField = (b) => `<label class="dos-k" data-b="${b}"${model === "mario" && (b === "start" || b === "select") ? " hidden" : ""}><span>${t("dos_btn_" + b)}</span>` +
    `<input data-k="${b}" list="dosKeys" value="${esc(o.keys[b] || "")}" placeholder="${esc(o.mouse && !o.keys[b] && !["time", "start", "select"].includes(b) ? { a: "click", b: "click2" }[b] || t("dos_mouse") : KEYS_OF[b])}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`;
  box.innerHTML =
    field("name", t("dos_game_name"), o.name, t("dos_game_name_help"), ' maxlength="40"') +
    menu("program", t("dos_program"), o.program, game.programs.map((p) => [p.path, p.path]), game.known ? "" : t("dos_program_help")) +
    menu("cycles", t("dos_cpu_speed"), o.cycles, [["max", t("dos_cyc_max")], ["4500", t("dos_cyc_4500")], ["2500", t("dos_cyc_2500")], ["1200", t("dos_cyc_1200")], ["800", t("dos_cyc_800")], ["330", t("dos_cyc_330")]], t("dos_cpu_help")) +
    `<h3>${t("dos_step_buttons")}</h3><div class="dos-seg">${["mario", "zelda"].map((m) => `<label><input type="radio" name="dosConsole" value="${m}"${m === model ? " checked" : ""}> ${t("dos_console_" + m)}</label>`).join("")}</div>` +
    `<div class="dos-pad">${BUTTONS.map(keyField).join("")}</div><datalist id="dosKeys">${KEY_NAMES.map((k) => `<option value="${esc(k)}">`).join("")}</datalist>` +
    `<small>${t("dos_keys_empty")} ${t("dos_keys_help")} ${t("dos_game_fixed")}</small>` +
    `<details${open ? " open" : ""}><summary>${t("dos_advanced")}</summary><div>` +
    field("args", t("dos_args"), o.args, t("dos_args_help")) + field("pre", t("dos_pre"), o.pre, t("dos_pre_help")) +
    menu("sound", t("dos_sound"), o.sound, ["both", "adlib", "sb", "none"].map((v) => [v, t("dos_snd_" + v)]), t("dos_sound_help")) +
    menu("xms", t("dos_xms"), o.xms, [["", auto], ["0", t("dosNo")], ["4096", MB(4096)], ["8192", MB(8192)]]) +
    menu("ems", t("dos_ems"), o.ems, [["", auto], ["false", t("dosNo")], ["true", MB(1024)]]) +
    menu("pages", t("dos_vga_pages"), o.pages, [["", auto], ["1", "1"], ["2", "2"], ["3", "3"]]) +
    menu("hz", t("dos_vga_hz"), o.hz, [["", t("dos_hz70")], ["60", t("dos_hz60")]]) +
    (game.cds.length ? menu("cd", t("dos_cd_image"), o.cd, [...game.cds.map((c) => [c, c]), ["", t("dosNo")]]) : "") +
    tick("mouse", t("dos_mouse"), o.mouse, t("dos_mouse_help")) + tick("jit", t("dosJit"), o.jit, t("dosJitHelp")) +
    (game.renamed.length ? `<details><summary>${t("dos_renamed", game.renamed.length)}</summary><pre>${esc(game.renamed.map((r) => `${r.from} -> ${r.to}`).join("\n"))}</pre></details>` : "") +
    `<p class="muted" style="margin:12px 0 0" id="dosPath"></p><pre id="dosText"></pre></div></details>`;

  const preview = () => {
    box.querySelector("#dosPath").textContent = `/roms/dos/${cardName(o)}.dos`;
    box.querySelector("#dosText").textContent = dosFile(game, o);
  };
  preview();
  const after = () => { preview(); changed(); };
  box.querySelectorAll("[data-o]").forEach((el) => el.addEventListener(el.tagName === "INPUT" && el.type !== "checkbox" ? "input" : "change", () => {
    o[el.dataset.o] = el.type === "checkbox" ? el.checked : el.value;
    // (the parameters and what goes before are the program's: another one starts without them)
    if (el.dataset.o === "program") { o.args = o.pre = ""; box.querySelector('[data-o="args"]').value = box.querySelector('[data-o="pre"]').value = ""; }
    if (el.dataset.o === "mouse") show(box, game, o, changed);
    after();
  }));
  box.querySelector('[data-o="name"]').addEventListener("change", (e) => { o.name = e.target.value = cardName(o); after(); });
  box.querySelectorAll("[data-k]").forEach((el) => {
    const check = () => { const bad = keyOf(el.value) === null; el.classList.toggle("bad", bad); el.title = bad ? t("dos_key_bad") : ""; };
    check();
    el.addEventListener("input", () => { o.keys[el.dataset.k] = el.value; check(); after(); });
  });
  box.querySelectorAll('[name="dosConsole"]').forEach((el) => el.addEventListener("change", () => {
    model = el.value;
    try { localStorage.setItem(CONSOLE, model); } catch { /* not remembered */ }
    box.querySelectorAll('[data-b="start"], [data-b="select"]').forEach((x) => { x.hidden = model === "mario"; });
  }));
}
