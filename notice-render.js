// お知らせページの表示部分（プッシュ通知管理 GAS v2.3.0 の関数をそのまま流用。自動生成なので直接編集しない）
// GAS専用の関数（シート・プロパティ・日付書式）は notice.js が用意する env に置き換えている
export function makeRenderer(env) {
  const { readVacancy_, vacancySheet_, getProp_, Utilities } = env;
function renderVacancy_(data) {
  const current = readVacancy_(vacancySheet_());
  const checked = JSON.parse(getProp_('VACANCY_CHECKED') || '{}');
  let shownTotal = 0;
  let latest = '';

  const blocks = data.slice().sort(blockOrder_).map(block => {
    const now = {};
    (current[block.name] || []).forEach(r => { now[String(r.hotelNo)] = r; });
    const t = checked[block.name] ? Utilities.formatDate(new Date(checked[block.name]), 'Asia/Tokyo', 'M/d HH:mm') : '';
    if (t) latest = t;

    const visible = (block.hotels || []).filter(h => !t || now[String(h.hotelNo)]);   // 売り切れは除く
    const hidden = (block.hotels || []).length - visible.length;
    shownTotal += visible.length;
    if (visible.length === 0) {
      // 空室のない条件も、並び順がわかるように「空室なし」の枠として出す（宿の一覧は出さない）
      const soldOut = (block.hotels || []).length > 0;   // お知らせ時はあったが、その後すべて売り切れ
      const msg = soldOut
        ? `✖ ${t ? esc_(t) + ' 時点で' : ''}空室なし（${(block.hotels || []).length}件とも売り切れ）`
        : `✖ ${t ? esc_(t) + ' 時点で' : ''}空室なし`;
      return '<div class="cond empty">' +
        `<div class="ch"><div class="cn">${esc_(block.name)}</div>${stayText_(block)}<div class="cs no">${msg}</div></div>` +
        '</div>';
    }

    // 条件ごとの状況（見出しに1回だけ出す）
    const head = t
      ? `<div class="cs ok">✅ ${esc_(t)} 時点でも空室あり${visible.length > 1 ? '（' + visible.length + '件）' : ''}</div>`
      : '<div class="cs na">― 最新の状況は確認できません</div>';

    const hotels = visible.map(h => {
      // price は「1泊あたり・全員分」。料金が変わっていれば現在の料金で計算する
      // 2泊以上で、楽天の全泊分の料金を合算した総額（total）があれば、総額を主に出す
      let price = h.price;
      let priceNote = '';
      let changed = false;
      if (t) {
        const cur = now[String(h.hotelNo)];
        if (Number(cur.price) !== Number(h.price)) {
          priceNote = `<div class="pc">お知らせ時は ${esc_(yen_(h.price))}／泊 → 料金が変わりました</div>`;
          price = cur.price;
          changed = true;
        }
      }
      const nights = Number(block.nights) || 0;
      const adults = Number(block.adults) || 0;
      let priceHtml;
      if (nights >= 2 && h.totalExact && h.total !== '' && h.total != null && !changed) {
        const per = Math.round(Number(h.total) / nights);
        priceHtml = `<div class="hm"><span class="pr">総額 ${esc_(yen_(h.total))}</span>` +
          `<span class="pp">（${nights}泊${adults ? '・' + adults + '人分' : ''}）</span></div>` +
          `<div class="tt">1泊あたり約${esc_(yen_(Math.round(per / 100) * 100))}` +
          (adults >= 2 ? `・1人1泊あたり約${esc_(yen_(Math.round(per / adults / 100) * 100))}` : '') + '</div>';
      } else {
        priceHtml = `<div class="hm"><span class="pr">${esc_(yen_(price))}／泊</span>` +
          (adults ? `<span class="pp">（${esc_(perPersonText_(price, adults))}）</span>` : '') + '</div>' +
          (nights >= 2 ? `<div class="tt">${nights}泊で約${esc_(yen_(Number(price) * nights))}（目安）</div>` : '');
      }
      const links = [];
      if (h.reserveUrl) links.push(`<a class="rsv" href="${esc_(affUrl_(h.reserveUrl))}" target="_blank" rel="noopener">予約ページ（日付入り）</a>`);
      else if (h.planListUrl) links.push(`<a class="rsv" href="${esc_(affUrl_(h.planListUrl))}" target="_blank" rel="noopener">プラン一覧</a>`);
      if (h.hotelUrl) links.push(`<a href="${esc_(affUrl_(h.hotelUrl))}" target="_blank" rel="noopener">宿の詳細</a>`);
      const review = (h.review !== '' && h.review != null) ? '　★' + h.review : '';
      return '<div class="h">' +
        `<div class="hn">${esc_(h.hotelName)}<span class="rv">${esc_(review)}</span></div>` +
        priceHtml + priceNote +
        (links.length ? `<div class="hl">${links.join('')}</div>` : '') +
        '</div>';
    }).join('');

    return '<div class="cond">' +
      `<div class="ch"><div class="cn">${esc_(block.name)}</div>${stayText_(block)}${head}</div>` +
      hotels +
      (hidden > 0 ? `<div class="cnote">ほか${hidden}件は売り切れのため表示していません</div>` : '') +
      '</div>';
  }).join('');

  const allGone = shownTotal === 0
    ? `<div class="hotel">${latest ? esc_(latest) + ' 時点で、' : ''}このお知らせの宿はすべて売り切れになりました。</div>`
    : '';
  return allGone + blocks + '<div class="note">「今も空いているか」は15分ごとの定期検索（1時〜8時は停止）の結果です。' +
    '料金は楽天トラベルの最安プランの料金（泊まる人数分の合計）です。入湯税などが別にかかる場合があります。' +
    '最終的な空き状況・料金は予約ページでご確認ください。</div>';
}

function asOfBanner_(detected, checked) {
  const note = 'すでに売り切れている場合があります。';
  if (checked) {
    return `<div class="asof">空室状況は ${esc_(checked)} 時点のものです。<br>${note}</div>`;
  }
  if (detected) return `<div class="asof">${esc_(detected)} 時点の空室情報です。<br>${note}</div>`;
  return '';
}

function latestChecked_(data) {
  const checked = JSON.parse(getProp_('VACANCY_CHECKED') || '{}');
  let max = 0;
  data.forEach(b => {
    const t = checked[b.name] ? new Date(checked[b.name]).getTime() : 0;
    if (t > max) max = t;
  });
  return max ? Utilities.formatDate(new Date(max), 'Asia/Tokyo', 'M/d HH:mm') : '';
}

function rakutenCredit_() {
  return '<div class="credit">' +
    '空室情報・料金は、楽天トラベルのデータ（楽天ウェブサービスのAPI）を使って取得しています。' +
    'このページは楽天グループとは関係のない個人が運営しています。宿の予約・お問い合わせは楽天トラベルまたは各宿へお願いします。' +
    '<div class="badge">' +
    '<!-- Rakuten Web Services Attribution Snippet FROM HERE -->' +
    '<a href="https://developers.rakuten.com/" target="_blank">Supported by Rakuten Developers</a>' +
    '<!-- Rakuten Web Services Attribution Snippet TO HERE -->' +
    '</div></div>';
}

function blockOrder_(a, b) {
  const ka = blockKey_(a), kb = blockKey_(b);
  for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return String(a.name).localeCompare(String(b.name));
}

function blockKey_(p) {
  const name = String(p.name || '');
  const adults = Number(p.adults) || Number((name.match(/(\d+)\s*人/) || [])[1]) || 999;
  let date = 99999999;
  const ci = String(p.checkin || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (ci) {
    date = Number(ci[2]) * 100 + Number(ci[3]);   // 検索名から読む場合とそろえて月日で比べる
  } else {
    const md = name.match(/(\d{1,2})\/(\d{1,2})/);
    if (md) date = Number(md[1]) * 100 + Number(md[2]);
  }
  const nights = Number(p.nights) || Number((name.match(/(\d+)\s*泊/) || [])[1]) || 999;
  return [date, adults, nights];
}

function perPersonText_(price, adults) {
  const n = Number(adults) || 0;
  if (n <= 1) return '1人分';
  return `${n}人分・1人あたり約${yen_(Math.round(Number(price) / n / 100) * 100)}`;
}

function affUrl_(url) {
  const AFFILIATE_ID = '';   // アフィリエイトは使わない（使うときはここにIDを入れ、広告表示も戻す）
  const u = String(url || '');
  if (!AFFILIATE_ID || !u || u.indexOf('hb.afl.rakuten.co.jp') >= 0) return u;
  return 'https://hb.afl.rakuten.co.jp/hgc/' + AFFILIATE_ID + '/?pc=' + encodeURIComponent(u) + '&m=' + encodeURIComponent(u);
}

function stayText_(block) {
  const name = String(block.name || '');
  const nights = Number(block.nights) || Number((name.match(/(\d+)\s*泊/) || [])[1]) || 0;
  let y = 0, m = 0, d = 0;
  const ci = String(block.checkin || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (ci) { y = Number(ci[1]); m = Number(ci[2]); d = Number(ci[3]); }
  else {
    const md = name.match(/(\d{1,2})\/(\d{1,2})/);
    if (md) { m = Number(md[1]); d = Number(md[2]); }
  }
  if (!m || !d || !nights) return '';
  const W = '日月火水木金土';
  const fmt = dt => `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}` + (y ? `(${W[dt.getUTCDay()]})` : '');
  const inD = new Date(Date.UTC(y || 2001, m - 1, d));
  const outD = new Date(Date.UTC(y || 2001, m - 1, d + nights));
  return `<div class="stay">チェックイン ${fmt(inD)} → チェックアウト ${fmt(outD)}</div>`;
}

function yen_(price) {
  return '¥' + String(Math.round(Number(price))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function esc_(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function linkify_(escaped) {
  return escaped.replace(/(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener">$1</a>');
}

function pushTitle_(title, test) {
  const t = String(title || '');
  return test && t.indexOf('【テスト】') !== 0 ? '【テスト】' + t : t;
}
  return { renderVacancy_, asOfBanner_, latestChecked_, rakutenCredit_, pushTitle_, linkify_, esc_ };
}
