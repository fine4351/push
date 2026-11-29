// 更新日時: 2026-11-29 13:15 JST / バージョン: 1.0.0
// 通知を受け取るService Worker（バックグラウンドの通知はFirebaseが自動で表示する）
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDGz1sDO_WQiC1HrtSCCkMvcjwK6dnwMs4",
  authDomain: "inn-kochi-push-noti.firebaseapp.com",
  projectId: "inn-kochi-push-noti",
  storageBucket: "inn-kochi-push-noti.firebasestorage.app",
  messagingSenderId: "216854600132",
  appId: "1:216854600132:web:a2722bb26e0e1fe0806c91"
});
firebase.messaging();

// ページを開いている間に表示した通知（app.js の onMessage）のタップ処理
self.addEventListener("notificationclick", event => {
  const link = event.notification.data && event.notification.data.link;
  if (!link) return;
  event.notification.close();
  event.waitUntil(clients.openWindow(link));
});
