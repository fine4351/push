// 更新日時: 2026-12-02 08:00 JST / バージョン: 2.10.2（notice-render.js を v3.18.1 で読む）
// 以前 更新日時: 2026-12-01 13:30 JST / バージョン: 2.10.1（notice-render.js を v3.17.0 で読む）
// 以前 バージョン: 2.10.0（「お知らせ」欄は掲載シートの内容（status/vacancy の postsJson・GASの posts）を最大3件出す）
// 以前 バージョン: 2.9.0（「最新のお知らせ」を「お知らせ」にし、手で送った文章のお知らせ（タイトルと送信日時）だけを出す。空室の通知は出さない）
// 以前 バージョン: 2.8.0（「今空いている宿を見る（N件）」を出す。Firestore の status/now から数え、notice.html?now=1 を開く。件数は通知の条件で絞り込む）
// 以前 バージョン: 2.7.0（「通知を受け取る条件」を Firestore の選択肢と端末に保存した条件ですぐ出す。保存はGASのまま）
// 以前 バージョン: 2.6.1（notice-render.js を v3.11.0 で読む）
// 以前 バージョン: 2.6.0（メンテナンス中は「メンテナンス中」と表示し、登録・登録解除・条件の保存をできなくする）
// 以前 バージョン: 2.5.1（通知の置き換え（tag）をやめた。通知は毎回1件ずつ出す）
// 以前 バージョン: 2.5.0（ページを開いている間の通知にも目印（tag）を付け、古い通知を置き換える）
// 以前 バージョン: 2.4.0（登録・解除・条件の保存で、GASの返事が3秒以上来ないときは「混み合っています」と表示する）
// 以前 バージョン: 2.3.0（「最新のお知らせ」をまず Firestore から表示して速くした。GASの確認は後ろで行い、登録が無効ならリンクを消す。ニックネームはやめた）
// 以前 バージョン: 2.2.1（ニックネームを書き換えたかどうかを登録完了の文に出す）
// 以前 バージョン: 2.2.0（登録時に任意のニックネームを送る。空欄・スペースだけなら送らない）
// 以前 バージョン: 2.1.0（最新のお知らせへのリンクに &src=app を付ける（既読の記録で「登録ページから」とわかるように））
// 以前 更新日時: 2026-11-30 07:30 JST / バージョン: 2.0.0（通知を受け取る条件を選んで保存できるようにした。お知らせページの絞り込みにも使う）
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getMessaging, getToken, deleteToken, onMessage, isSupported }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js";
import { firebaseConfig, VAPID_KEY, GAS_URL } from "./config.js";
import { makeRenderer } from "./notice-render.js?v=3.18.1";

const $ = id => document.getElementById(id);
const show = (id, on) => $(id).classList.toggle("hidden", !on);
const setStatus = (msg, cls = "") => { $("status").textContent = msg; $("status").className = cls; };

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// トークンシートのE列に記録する端末の種類
const deviceName = /iPhone|iPod/.test(navigator.userAgent) ? "iPhone"
  : /iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iPad"
  : /Android/.test(navigator.userAgent) ? "Android" : "その他";
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

let messaging = null;
let swReg = null;

// quiet: true … 裏で動く問い合わせ（最新のお知らせ・トークンの自動更新）。「混み合っています」を出さない
let busyCount = 0;
async function postGas(body, quiet) {
  let timer = null;
  if (!quiet) {
    busyCount++;
    timer = setTimeout(() => { if (busyCount > 0) $("busy").classList.add("on"); }, 3000);
  }
  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
    });
    return await res.json();
  } finally {
    if (!quiet) {
      clearTimeout(timer);
      busyCount--;
      if (busyCount <= 0) { busyCount = 0; $("busy").classList.remove("on"); }
    }
  }
}

async function fetchToken() {
  return getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: swReg });
}

// メンテナンス中の表示。on のあいだ、登録・登録解除・条件の保存の画面を隠す（最新のお知らせは見られる）
function applyMaint(on, msg) {
  document.body.classList.toggle("maint", !!on);
  if (on) $("maintMsg").textContent = msg || "ただいまメンテナンス中です。しばらくしてからお試しください。";
}

// GASがメンテナンス中と答えたら表示を切り替えて true
function isMaintReply(r) {
  if (r && r.error === "maintenance") { applyMaint(true, r.message); return true; }
  return false;
}

function showRegistered(on) {
  show("registerBox", !on);
  show("registeredBox", on);
  if (on) loadLatest(); else { show("latestBox", false); show("nowBox", false); show("filterBox", false); }
}

/* ---------- 通知を受け取る条件 ---------- */
const MAX_NONE = 31000;   // スライダーの右端＝上限なし
let fSel = { adults: new Set(), dates: new Set() };

function yen(n) { return "¥" + Number(n).toLocaleString(); }
function updateMaxText() {
  const v = Number($("fMax").value);
  $("fMaxText").textContent = v >= MAX_NONE ? "上限なし" : yen(v) + "まで";
}

function makeChips(boxId, values, label, set) {
  const box = $(boxId);
  box.innerHTML = "";
  values.forEach(v => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (set.has(v) ? " on" : "");
    b.textContent = label(v);
    b.addEventListener("click", () => {
      filterTouched = true;
      if (set.has(v)) set.delete(v); else set.add(v);
      b.classList.toggle("on", set.has(v));
      $("fSaved").textContent = "";
    });
    box.appendChild(b);
  });
}

function currentFilter() {
  const v = Number($("fMax").value);
  const f = { adults: [...fSel.adults].sort((a, b) => a - b), dates: [...fSel.dates], maxPP: v >= MAX_NONE ? 0 : v };
  return (f.adults.length || f.dates.length || f.maxPP) ? f : null;
}

// options：今の検索条件にある人数・日付。filter：保存済みの条件（なければ null）
// filterTouched：条件の画面をさわったら true。GASの返事が後から来ても、さわっている途中の選択を上書きしない
let filterTouched = false;
function showFilter(options, filter) {
  if (!options || (!options.adults.length && !options.dates.length)) { show("filterBox", false); return; }
  filterTouched = false;
  fSel = {
    adults: new Set((filter && filter.adults) || []),
    dates: new Set((filter && filter.dates) || []),
  };
  makeChips("fAdults", options.adults, n => n + "人", fSel.adults);
  makeChips("fDates", options.dates, d => d, fSel.dates);
  $("fMax").value = filter && filter.maxPP ? filter.maxPP : MAX_NONE;
  updateMaxText();
  localStorage.setItem("noticeFilter", JSON.stringify(filter || null));
  show("filterBox", true);
}

async function saveFilter() {
  const token = localStorage.getItem("pushToken");
  if (!token) return;
  $("btnFilter").disabled = true;
  $("fSaved").textContent = "";
  try {
    const f = currentFilter();
    const r = await postGas({ action: "setFilter", token, filter: f });
    if (isMaintReply(r)) return;
    if (!r.ok) { $("fSaved").textContent = "保存できませんでした（" + r.error + "）"; return; }
    localStorage.setItem("noticeFilter", JSON.stringify(r.filter || null));
    $("fSaved").textContent = r.filter ? "保存しました。この条件に合う空室だけ通知します。" : "保存しました。すべての空室を通知します。";
    loadLatest(true);
  } catch (e) {
    $("fSaved").textContent = "保存できませんでした：" + e.message;
  } finally {
    $("btnFilter").disabled = false;
  }
}

// 登録中（招待コードが有効）のときだけ、最新のお知らせへのリンクを出す。
// 未登録・停止中・お知らせがまだない・取得失敗のときは出さない
//  1. まず Firestore（status/vacancy の latestId と notices/{id}）から数え、すぐに表示する
//  2. 続けて GAS に問い合わせる（登録が有効か・条件の選択肢・送信停止の解除）。無効ならリンクを消し、有効なら GAS の数字で表示し直す
async function loadLatest(keepFilterBox) {
  const token = localStorage.getItem("pushToken");
  if (!token) { show("latestBox", false); show("nowBox", false); return; }
  loadNow().catch(e => console.warn("今空いている宿を読めませんでした", e));
  let fast = false;
  try { fast = await showLatestFromFirestore(keepFilterBox); } catch (e) { console.warn("Firestoreから読めませんでした", e); }
  if (!fast) show("latestBox", false);
  try {
    const r = await postGas({ action: "latest", token, device: deviceName }, true);
    if (r.ok) applyMaint(r.maintenance, r.maintMsg);
    if (r.ok && !keepFilterBox && !filterTouched) showFilter(r.options, r.filter);
    if (!r.ok) show("nowBox", false);   // 登録が無効（停止中など）
    if (!r.ok) { show("latestBox", false); return; }
    showPosts(r.posts);
  } catch (e) {
    console.warn(e);   // GASに届かなくても、Firestore で出した表示はそのまま残す
  }
}

// ---- Firestore から読む（お知らせページ notice.js と同じ読み方） ----
const FS = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/`;

function fsPlain(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  return null;
}

async function fsGet(path) {
  const res = await fetch(FS + path + "?key=" + encodeURIComponent(firebaseConfig.apiKey), { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Firestore " + res.status);
  const json = await res.json();
  const o = {};
  Object.keys(json.fields || {}).forEach(k => { o[k] = fsPlain(json.fields[k]); });
  return o;
}

// GAS の Utilities.formatDate の代わり（'M/d HH:mm' だけ使う）
const Utilities = {
  formatDate(date) {
    const p = {};
    new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).forEach(x => { p[x.type] = x.value; });
    const z = s => String(s).padStart(2, "0");
    return `${Number(p.month)}/${Number(p.day)} ${z(p.hour)}:${z(p.minute)}`;
  },
};

// 表示できたら true。latestId がまだない（GASを入れ替えて最初の定期検索の前）などは false（GASの結果を待つ）
async function showLatestFromFirestore(keepFilterBox) {
  const status = await fsGet("status/vacancy");
  if (status) applyMaint(status.maintenance, status.maintMsg);
  // 通知を受け取る条件：選べる人数・日付は Firestore、選んでいる条件はこの端末に保存したもの（GASの返事で後から確かめ直す）
  if (status && status.optionsJson && !keepFilterBox) {
    try {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem("noticeFilter") || "null"); } catch (e) { saved = null; }
      showFilter(JSON.parse(status.optionsJson), saved);
    } catch (e) { console.warn("条件の選択肢を読めませんでした", e); }
  }
  if (!status) return false;
  if (status.postsJson == null) { show("latestBox", false); return true; }   // GASを入れ替える前
  try { showPosts(JSON.parse(status.postsJson)); } catch (e) { show("latestBox", false); }
  return true;
}

// 「今空いている宿を見る（N件）」：Firestore の status/now（定期検索のたびにGASが書く）から数える。
// 件数は、この端末に保存した「通知を受け取る条件」で絞り込んだ数（お知らせページを開いたときの最初の表示と同じ）
async function loadNow() {
  const now = await fsGet("status/now");
  if (!now || !now.dataJson) { show("nowBox", false); return; }
  const data = JSON.parse(now.dataJson);
  const R = makeRenderer({
    readVacancy_: () => ({}), vacancySheet_: () => null, getProp_: () => "", Utilities, venues_: () => [],
  });
  let filter = null;
  try { filter = R.parseFilter_(JSON.parse(localStorage.getItem("noticeFilter") || "null")); } catch (e) { filter = null; }
  const count = d => d.reduce((n, b) => n + (b.hotels || []).length, 0);
  const all = count(data);
  const mine = filter ? count(R.filterData_(data, filter)) : all;
  const a = $("nowLink");
  const st = $("nowStatus");
  a.href = "notice.html?now=1";
  if (mine > 0) {
    a.textContent = "🏨 今空いている宿を見る（" + mine + "件）";
    st.textContent = filter && mine !== all ? "通知の条件に合う宿の数です（すべてでは" + all + "件）" : "";
    show("nowLink", true);
  } else if (all > 0) {
    a.textContent = "🏨 今空いている宿を見る（すべてで" + all + "件）";
    st.textContent = "通知の条件に合う空室は、今はありません。";
    show("nowLink", true);
  } else {
    st.textContent = "今は空室のある宿はありません。新しい空室が出たらお知らせします。";
    show("nowLink", false);
  }
  show("nowBox", true);
}

// 「お知らせ」欄：掲載シートで掲載中のお知らせ（新しい順・最大3件）。posts: [{ id, title, date, end }]。なければ枠ごと隠す
function showPosts(posts) {
  const box = $("postList");
  box.textContent = "";
  (posts || []).forEach(p => {
    const a = document.createElement("a");
    a.className = "post";
    a.href = "notice.html?id=" + encodeURIComponent(p.id) + "&src=app";
    a.textContent = "📢 " + (p.title || "お知らせ");
    box.appendChild(a);
    if (p.date) {
      const d = document.createElement("div");
      d.className = "pd";
      d.textContent = p.date + " 掲載";
      box.appendChild(d);
    }
  });
  show("latestBox", !!(posts && posts.length));
}

async function register() {
  const code = $("code").value.trim().toUpperCase();
  if (!code) { setStatus("招待コードを入力してください。", "ng"); return; }
  $("btnRegister").disabled = true;
  try {
    setStatus("通知の許可を確認しています…");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setStatus("通知が許可されませんでした。\n端末の設定でこのページ（アプリ）の通知を許可してから、もう一度お試しください。", "ng");
      return;
    }
    setStatus("登録しています…");
    const token = await fetchToken();
    const oldToken = localStorage.getItem("pushToken");
    const r = await postGas({ action: "register", code, token, oldToken, device: deviceName, source: "button" });
    if (isMaintReply(r)) { setStatus(""); return; }
    if (!r.ok) {
      setStatus(r.error === "invalid_code"
        ? "招待コードが正しくないか、使えなくなっています。"
        : "登録に失敗しました（" + r.error + "）", "ng");
      return;
    }
    localStorage.setItem("pushCode", code);
    localStorage.setItem("pushToken", token);
    showRegistered(true);
    setStatus(r.welcome
      ? "登録しました。確認の通知を送りました。届いていれば設定は完了です。"
      : "登録しました。お知らせが届くのをお待ちください。", "ok");
  } catch (e) {
    console.error(e);
    setStatus("エラーが発生しました：" + e.message, "ng");
  } finally {
    $("btnRegister").disabled = false;
  }
}

async function unregister() {
  $("btnUnregister").disabled = true;
  try {
    const token = localStorage.getItem("pushToken");
    if (token) {
      const r = await postGas({ action: "unregister", token });
      if (isMaintReply(r)) return;   // メンテナンス中は何も消さない
    }
    try { await deleteToken(messaging); } catch (e) { console.warn(e); }
    localStorage.removeItem("pushToken");
    localStorage.removeItem("pushCode");
    localStorage.removeItem("noticeFilter");
    showRegistered(false);
    setStatus("通知をやめました。また受け取りたいときは招待コードで登録してください。");
  } catch (e) {
    console.error(e);
    setStatus("エラーが発生しました：" + e.message, "ng");
  } finally {
    $("btnUnregister").disabled = false;
  }
}

// 登録済みならトークンが変わっていないか確認し、変わっていれば更新
async function refreshIfNeeded() {
  const code = localStorage.getItem("pushCode");
  const oldToken = localStorage.getItem("pushToken");
  if (!code || !oldToken || Notification.permission !== "granted") return false;
  try {
    const token = await fetchToken();
    if (token !== oldToken) {
      const r = await postGas({ action: "register", code, token, oldToken, device: deviceName, source: "refresh" }, true);
      if (!r.ok) return false;
      localStorage.setItem("pushToken", token);
    }
    return true;
  } catch (e) {
    console.warn(e);
    return false;
  }
}

async function main() {
  if (isIOS && !isStandalone) {
    show("iosGuide", true);
    setStatus("ホーム画面に追加してから開いてください。");
    return;
  }
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !(await isSupported())) {
    show("unsupported", true);
    setStatus("");
    return;
  }

  swReg = await navigator.serviceWorker.register("./firebase-messaging-sw.js", { scope: "./" });
  await navigator.serviceWorker.ready;
  messaging = getMessaging(initializeApp(firebaseConfig));

  // ページを開いている間に届いた通知も表示する
  onMessage(messaging, payload => {
    const n = payload.notification || {};
    const link = payload.fcmOptions && payload.fcmOptions.link;
    swReg.showNotification(n.title || "お知らせ", {
      body: n.body || "", icon: n.icon || "icon-192.png", data: { link },
    });
  });

  $("btnRegister").addEventListener("click", register);
  $("btnUnregister").addEventListener("click", unregister);
  $("btnFilter").addEventListener("click", saveFilter);
  $("fMax").addEventListener("input", () => { filterTouched = true; updateMaxText(); $("fSaved").textContent = ""; });

  // 未登録の端末でもメンテナンス中がわかるように、Firestore の状態を先に見る（登録済みなら loadLatest でも見る）
  fsGet("status/vacancy").then(s => { if (s) applyMaint(s.maintenance, s.maintMsg); }).catch(() => {});
  const registered = await refreshIfNeeded();
  showRegistered(registered);
  setStatus(registered ? "" : "DMで届いた招待コードを入力して「通知を受け取る」を押してください。");
}

main().catch(e => { console.error(e); setStatus("エラーが発生しました：" + e.message, "ng"); });
