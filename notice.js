// 更新日時: 2026-11-29 23:45 JST / バージョン: 2.1.0（アフィリエイト対応の notice-render.js と組み合わせ）
// お知らせページ（Firestore版）。Firestore の REST API を APIキーで直接読む（SDKを読み込まないので軽い）
//   notices/{id}    … お知らせ本体（プッシュ通知管理GASが通知を送る直前に書き込む）
//   status/vacancy  … 最新の空室状況と確認時刻（定期検索のたびにGASが書き込む）
// 見つからない・読めないときは、今までどおり GAS のお知らせページへ転送する
import { firebaseConfig, GAS_URL } from "./config.js";
import { makeRenderer } from "./notice-render.js";

const id = new URLSearchParams(location.search).get("id") || "";
const app = document.getElementById("app");
const gasUrl = GAS_URL + "?id=" + encodeURIComponent(id);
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

function attachReserveConfirm() {
  const rc = document.getElementById("rc");
  const go = document.getElementById("rcgo");
  document.querySelectorAll("a.rsv").forEach(a => {
    a.addEventListener("click", e => { e.preventDefault(); go.href = a.href; rc.classList.add("on"); });
  });
  go.addEventListener("click", () => rc.classList.remove("on"));
  document.getElementById("rcno").addEventListener("click", () => rc.classList.remove("on"));
  rc.addEventListener("click", e => { if (e.target === rc) rc.classList.remove("on"); });
}

async function main() {
  if (!id) {
    app.innerHTML = "<h1>お知らせが見つかりません</h1>";
    return;
  }
  let notice, status;
  try {
    [notice, status] = await Promise.all([
      getDoc("notices/" + encodeURIComponent(id)),
      getDoc("status/vacancy"),
    ]);
  } catch (e) {
    return toGas(e);
  }
  if (!notice) return toGas("Firestoreにまだないお知らせ");

  const current = JSON.parse((status && status.currentJson) || "{}");
  const checkedJson = (status && status.checkedJson) || "{}";
  const R = makeRenderer({
    readVacancy_: () => current,
    vacancySheet_: () => null,
    getProp_: k => (k === "VACANCY_CHECKED" ? checkedJson : ""),
    Utilities,
  });

  let data = null;
  if (notice.dataJson) {
    try { data = JSON.parse(notice.dataJson); } catch (e) { data = null; }
  }
  const title = R.pushTitle_(notice.title, notice.test);
  const date = notice.sentAt ? Utilities.formatDate(notice.sentAt, "Asia/Tokyo", "yyyy/MM/dd HH:mm") : "";
  const asOf = notice.detectedAt ? Utilities.formatDate(notice.detectedAt, "Asia/Tokyo", "M/d HH:mm") : "";
  const esc = R.esc_;

  document.title = title;
  app.innerHTML =
    `<h1>${esc(title)}</h1>` +
    '<div class="date">' + (date ? `送信：${esc(date)}　` : "") + `お知らせID：${esc(id)}</div>` +
    R.asOfBanner_(asOf, data ? R.latestChecked_(data) : "") +
    (data
      ? R.renderVacancy_(data) + R.rakutenCredit_()
      : (notice.body ? `<div class="body">${R.linkify_(esc(notice.body))}</div>` : ""));
  attachReserveConfirm();
}

main().catch(e => toGas(e));
