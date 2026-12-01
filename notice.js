// 更新日時: 2026-12-02 08:00 JST / バージョン: 3.7.1（notice-render.js v3.18.1 を読む）
// 以前 更新日時: 2026-12-01 17:30 JST / バージョン: 3.7.0（空室のない検索条件も灰色の「空室なし」の枠で出す（今空いている宿のページも）。notice-render.js v3.18.0 を読む）
// 以前 バージョン: 3.6.0（空室のお知らせでは、今空いている宿（status/now）もあわせて出し、このお知らせの新着をハイライトする）
// 以前 バージョン: 3.5.0（notice.html?now=1 で「今空いている宿」（Firestore の status/now）を一覧表示する）
// 以前 バージョン: 3.4.0（notice-render.js を ?v= 付きで読む）
// 以前 更新日時: 2026-11-30 09:50 JST / バージョン: 3.3.0（ページを開いたことをGASに知らせる（既読の記録）。同じお知らせは端末ごとに最初の1回だけ）
// 以前 更新日時: 2026-11-30 07:40 JST / バージョン: 3.2.0（距離を出す場所を、アプリ設定シート → Firestore の status/vacancy から読む）
// お知らせページ（Firestore版）。Firestore の REST API を APIキーで直接読む（SDKを読み込まないので軽い）
//   notices/{id}    … お知らせ本体（プッシュ通知管理GASが通知を送る直前に書き込む）
//   status/vacancy  … 最新の空室状況と確認時刻（定期検索のたびにGASが書き込む）
// 見つからない・読めないときは、今までどおり GAS のお知らせページへ転送する
import { firebaseConfig, GAS_URL } from "./config.js";
import { makeRenderer } from "./notice-render.js?v=3.18.1";

const id = new URLSearchParams(location.search).get("id") || "";
const nowMode = !id && new URLSearchParams(location.search).get("now") === "1";   // 今空いている宿
const app = document.getElementById("app");
const gasUrl = GAS_URL + "?id=" + encodeURIComponent(id);

// 既読の記録：ページを開いたことをGASに知らせる（結果は待たない。失敗しても表示には影響しない）
//   token … 登録した端末ならある（通知から・登録ページから開いたとき）。ブラウザで直接開いたときは空
//   src   … 通知のリンクには &src=push、登録ページのリンクには &src=app が付いている
(function sendRead() {
  if (!id) return;
  const flag = "read:" + id;
  let token = "";
  try {
    if (localStorage.getItem(flag)) return;   // この端末では記録済み
    token = localStorage.getItem("pushToken") || "";
  } catch (e) { /* 保存場所が使えないときもそのまま送る */ }
  const ua = navigator.userAgent;
  const device = /iPhone|iPod/.test(ua) ? "iPhone"
    : /iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iPad"
    : /Android/.test(ua) ? "Android" : "その他";
  const src = new URLSearchParams(location.search).get("src") || "";
  fetch(GAS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "read", id, token, src, device }),
    keepalive: true,
  }).then(r => r.json()).then(r => {
    if (r.ok) { try { localStorage.setItem(flag, "1"); } catch (e) { /* 何もしない */ } }
  }).catch(() => { /* 記録できなくても表示は続ける */ });
})();
const FS = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/`;

function toGas(reason) {
  if (reason) console.warn("GASのお知らせページへ切り替え:", reason);
  app.innerHTML = '<p id="loading">お知らせを開いています…<br><a href="' + gasUrl + '">開かない場合はこちら</a></p>';
  location.replace(gasUrl);
}

// Firestore の値（{stringValue: …} など）を普通の値に
function plain(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  return null;
}

// 見つからなければ null、それ以外の失敗は例外
async function getDoc(path) {
  const res = await fetch(FS + path + "?key=" + encodeURIComponent(firebaseConfig.apiKey), { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Firestore " + res.status);
  const json = await res.json();
  const o = {};
  Object.keys(json.fields || {}).forEach(k => { o[k] = plain(json.fields[k]); });
  return o;
}

// GAS の Utilities.formatDate の代わり（日本時間。使う書式は 'M/d HH:mm' と 'yyyy/MM/dd HH:mm' だけ）
const Utilities = {
  formatDate(date, tz, fmt) {
    const p = {};
    new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).forEach(x => { p[x.type] = x.value; });
    const z = s => String(s).padStart(2, "0");
    if (fmt === "M/d HH:mm") return `${Number(p.month)}/${Number(p.day)} ${z(p.hour)}:${z(p.minute)}`;
    return `${p.year}/${z(p.month)}/${z(p.day)} ${z(p.hour)}:${z(p.minute)}`;
  },
};

let rcReady = false;
function attachReserveConfirm() {
  const rc = document.getElementById("rc");
  const go = document.getElementById("rcgo");
  document.querySelectorAll("a.rsv").forEach(a => {
    a.addEventListener("click", e => { e.preventDefault(); go.href = a.href; rc.classList.add("on"); });
  });
  if (rcReady) return;
  rcReady = true;
  go.addEventListener("click", () => rc.classList.remove("on"));
  document.getElementById("rcno").addEventListener("click", () => rc.classList.remove("on"));
  rc.addEventListener("click", e => { if (e.target === rc) rc.classList.remove("on"); });
}

async function main() {
  if (!id && !nowMode) {
    app.innerHTML = "<h1>お知らせが見つかりません</h1>";
    return;
  }
  let notice, status, nowDoc = null;
  if (nowMode) {
    // 今空いている宿：status/now の内容データを、お知らせと同じ形で表示する（GASのページはないので転送しない）
    let now;
    try {
      [now, status] = await Promise.all([getDoc("status/now"), getDoc("status/vacancy")]);
    } catch (e) {
      app.innerHTML = "<h1>今空いている宿</h1><div class=\"hotel\">読み込めませんでした。少し時間をおいて開き直してください。</div>";
      return;
    }
    if (!now || !now.dataJson) {
      app.innerHTML = "<h1>今空いている宿</h1><div class=\"hotel\">まだ準備中です。次の定期検索（15分ごと）のあとに表示されます。</div>";
      return;
    }
    notice = { title: "今空いている宿", dataJson: now.dataJson, nowPage: true };
  } else {
  try {
    [notice, status, nowDoc] = await Promise.all([
      getDoc("notices/" + encodeURIComponent(id)),
      getDoc("status/vacancy"),
      getDoc("status/now").catch(() => null),   // 読めなくても、お知らせの宿だけで表示する
    ]);
  } catch (e) {
    return toGas(e);
  }
  if (!notice) return toGas("Firestoreにまだないお知らせ");
  }

  const current = JSON.parse((status && status.currentJson) || "{}");
  const checkedJson = (status && status.checkedJson) || "{}";
  const R = makeRenderer({
    readVacancy_: () => current,
    vacancySheet_: () => null,
    getProp_: k => (k === "VACANCY_CHECKED" ? checkedJson : ""),
    Utilities,
    venues_: () => { try { return JSON.parse((status && status.venuesJson) || "[]"); } catch (e) { return []; } },
  });

  let data = null;
  if (notice.dataJson) {
    try { data = JSON.parse(notice.dataJson); } catch (e) { data = null; }
  }
  // 今空いている宿（空室のお知らせのときだけ使う。新着のハイライト表示）
  let nowData = null;
  if (data && !notice.nowPage && nowDoc && nowDoc.dataJson) {
    try { nowData = JSON.parse(nowDoc.dataJson); } catch (e) { nowData = null; }
  }
  const title = R.pushTitle_(notice.title, notice.test);
  const date = notice.sentAt ? Utilities.formatDate(notice.sentAt, "Asia/Tokyo", "yyyy/MM/dd HH:mm") : "";
  const asOf = notice.detectedAt ? Utilities.formatDate(notice.detectedAt, "Asia/Tokyo", "M/d HH:mm") : "";
  const esc = R.esc_;

  // 登録ページで選んだ「通知を受け取る条件」（この端末に保存されている）。あれば最初は絞り込んで表示
  let filter = null;
  try { filter = R.parseFilter_(JSON.parse(localStorage.getItem("noticeFilter") || "null")); } catch (e) { filter = null; }
  let useFilter = !!filter;

  function filterLabel(f) {
    const p = [];
    if (f.adults.length) p.push(f.adults.map(n => n + "人").join("・"));
    if (f.dates.length) p.push(f.dates.join("・"));
    if (f.maxPP) p.push("1人1泊 " + R.esc_("¥" + f.maxPP.toLocaleString()) + "まで");
    return p.join("／");
  }

  function render() {
    let body;
    if (data) {
      let shown = data;
      let shownNow = nowData;
      let bar = "";
      if (filter) {
        if (useFilter) {
          shown = R.filterData_(data, filter);
          if (nowData) shownNow = R.filterData_(nowData, filter);
          bar = `<div class="fbar">通知の条件（${filterLabel(filter)}）で絞り込んでいます <a href="#" id="ftoggle">すべて表示</a></div>`;
        } else {
          bar = `<div class="fbar">すべての検索条件を表示しています <a href="#" id="ftoggle">通知の条件で絞り込む</a></div>`;
        }
      }
      const hasHotel = d => (d || []).some(b => (b.hotels || []).length > 0);
      if (notice.nowPage) {
        // 今空いている宿：空室のない条件も灰色の「空室なし」の枠で出す（日付順）
        const none = useFilter ? '<div class="hotel">通知の条件に合う空室は、今はありません。</div>'
          : '<div class="hotel">今は空室のある宿はありません。新しい空室が出たらお知らせします。</div>';
        let list = shown.length ? R.renderVacancy_(shown) : "";
        // 1件も空室がないときは、お知らせ用の「売り切れになりました」の一文をこのページ用の文に差し替える
        if (!hasHotel(shown)) list = none + list.replace(/^<div class="hotel">[^<]*<\/div>/, "");
        body = bar + list + R.rakutenCredit_();
      } else {
        const none = '<div class="hotel">通知の条件に合う検索条件はこのお知らせにありません。</div>';
        const any = shown.length || (shownNow && shownNow.length);
        body = bar + (any ? (shownNow ? R.renderVacancy_(shown, shownNow) : R.renderVacancy_(shown)) : none) + R.rakutenCredit_();
      }
    } else {
      body = notice.body ? `<div class="body">${R.linkify_(esc(notice.body))}</div>` : "";
    }
    app.innerHTML =
      `<h1>${esc(title)}</h1>` +
      (notice.nowPage ? '<div class="date">検索条件ごとに、今の空室を表示しています</div>' : "") +
      (date ? `<div class="date">送信：${esc(date)}</div>` : "") +
      R.asOfBanner_(asOf, data ? R.latestChecked_(data) : "") + body;
    attachReserveConfirm();
    const t = document.getElementById("ftoggle");
    if (t) t.addEventListener("click", e => { e.preventDefault(); useFilter = !useFilter; render(); });
  }

  document.title = title;
  render();
}

main().catch(e => toGas(e));
