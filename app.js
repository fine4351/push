// 更新日時: 2026-11-29 17:50 JST / バージョン: 1.5.0（最新のお知らせ欄はタイトル・届いた日時を出さず、「〇時点で空室あり（〇件）」をリンクにする）
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getMessaging, getToken, deleteToken, onMessage, isSupported }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js";
import { firebaseConfig, VAPID_KEY, GAS_URL } from "./config.js";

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

async function postGas(body) {
  const res = await fetch(GAS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function fetchToken() {
  return getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: swReg });
}

function showRegistered(on) {
  show("registerBox", !on);
  show("registeredBox", on);
  if (on) loadLatest(); else show("latestBox", false);
}

// 登録中（招待コードが有効）のときだけ、最新のお知らせへのリンクを出す。
// 未登録・停止中・お知らせがまだない・取得失敗のときは出さない
async function loadLatest() {
  show("latestBox", false);
  const token = localStorage.getItem("pushToken");
  if (!token) return;
  try {
    const r = await postGas({ action: "latest", token, device: deviceName });
    if (!r.ok || !r.id) return;
    // タイトル（見つけた時点の件数）と現在の件数が食い違って紛らわしいので、タイトルと届いた日時は出さない
    const a = $("latestLink");
    const st = $("latestStatus");
    a.href = "notice.html?id=" + encodeURIComponent(r.id);
    if (r.checked && r.vacant > 0) {
      a.textContent = "✅ " + r.checked + " 時点で空室あり（" + r.vacant + "件）";
      st.textContent = "";
      show("latestLink", true);
    } else if (r.checked) {
      // すべて売り切れ：開いても宿は出ないので、リンクにせず文言だけ出す
      st.textContent = r.checked + " 時点で、空室のある宿はありません。新しい空室が出たらお知らせします。";
      show("latestLink", false);
    } else {
      // 手動のお知らせなど
      a.textContent = "お知らせを見る";
      st.textContent = "";
      show("latestLink", true);
    }
    show("latestBox", true);
  } catch (e) {
    console.warn(e);
  }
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
    try { await deleteToken(messaging); } catch (e) { console.warn(e); }
    if (token) await postGas({ action: "unregister", token });
    localStorage.removeItem("pushToken");
    localStorage.removeItem("pushCode");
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
      const r = await postGas({ action: "register", code, token, oldToken, device: deviceName, source: "refresh" });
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

  const registered = await refreshIfNeeded();
  showRegistered(registered);
  setStatus(registered ? "" : "DMで届いた招待コードを入力して「通知を受け取る」を押してください。");
}

main().catch(e => { console.error(e); setStatus("エラーが発生しました：" + e.message, "ng"); });
