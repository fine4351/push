// お知らせページの表示部分（プッシュ通知管理 GAS v3.18.1 の関数をそのまま流用。自動生成なので直接編集しない）
// GAS専用の関数（シート・プロパティ・日付書式）は notice.js が用意する env に置き換えている
export function makeRenderer(env) {
  const { readVacancy_, vacancySheet_, getProp_, Utilities, venues_ } = env;
function renderVacancy_(data, nowData) {
  // nowData（「今空いている宿」の内容データ）を渡すと、新着ハイライト表示にする：
  //  ・条件ごとに、このお知らせの新着の宿を上に目立たせて出し（NEW）、売り切れた新着は灰色で残す
  //  ・その下に「ほかの空室（前から空いている宿）」として、今空いているほかの宿も出す（開いたまま）
  //  ・このお知らせにない条件も、日付順の位置に出す（空室がなければ灰色の「空室なし」の枠）
  // 渡さなければ、これまでどおりお知らせの宿だけ（売り切れは除く）を出す（GASのお知らせページ・「今空いている宿」ページ）
  const current = readVacancy_(vacancySheet_());
  const checked = JSON.parse(getProp_('VACANCY_CHECKED') || '{}');
  const hl = Array.isArray(nowData);
  const nowBy = {};
  if (hl) nowData.forEach(b => { nowBy[b.name] = b; });
  let shownTotal = 0;
  let latest = '';
  let latestMs = 0;

  // 宿1件の枠。isNew なら新着として目立たせる
  function card(h, block, t, now, isNew) {
    // price は「1泊あたり・全員分」。料金が変わっていれば現在の料金で計算する
    // 2泊以上で、楽天の全泊分の料金を合算した総額（total）があれば、総額を主に出す
    let price = h.price;
    let priceNote = '';
    let changed = false;
    if (t) {
      const cur = now[String(h.hotelNo)];
      if (cur && Number(cur.price) !== Number(h.price)) {
        priceNote = `<div class="pc">お知らせ時は ${esc_(yen_(h.price))}／泊 → 料金が変わりました</div>`;
        price = cur.price;
        changed = true;
      }
    }
    const nights = Number(block.nights) || 0;
    const adults = Number(block.adults) || 0;
    // 総額を大きく出し、その下に「1泊の料金（人数、1人あたり約）」を出す
    //  2泊以上で楽天の全泊分を合算した総額（total）があればそれを使う。なければ 1泊の料金×泊数（2泊以上は目安）
    const n = nights || 1;
    const exactTotal = n >= 2 && h.totalExact && h.total !== '' && h.total != null && !changed;
    const total = exactTotal ? Number(h.total) : Number(price) * n;
    const perNight = exactTotal ? total / n : Number(price);
    const perNightText = (exactTotal && total % n ? '約' : '') + yen_(Math.round(perNight));
    const who = adults >= 2 ? `（${adults}人、1人あたり約${yen_(Math.round(perNight / adults / 100) * 100)}）`
      : adults === 1 ? '（1人）' : '';
    const priceHtml = `<div class="hm"><span class="pr">${n}泊 ${esc_(yen_(total))}</span>` +
      `<span class="pp">（${adults ? adults + '人分' : ''}合計目安）</span></div>` +
      `<div class="tt">${esc_(perNightText)}／泊${esc_(who)}</div>`;
    const links = [];
    if (h.reserveUrl) links.push(`<a class="rsv" href="${esc_(affUrl_(h.reserveUrl))}" target="_blank" rel="noopener">予約ページ（日付入り）</a>`);
    else if (h.planListUrl) links.push(`<a class="rsv" href="${esc_(affUrl_(h.planListUrl))}" target="_blank" rel="noopener">プラン一覧</a>`);
    if (h.hotelUrl) links.push(`<a href="${esc_(affUrl_(h.hotelUrl))}" target="_blank" rel="noopener">宿の詳細</a>`);
    links.push(`<a href="${esc_(mapUrl_(h))}" target="_blank" rel="noopener">地図</a>`);
    const review = (h.review !== '' && h.review != null) ? '　★' + h.review : '';
    return `<div class="h${isNew ? ' new' : ''}">` +
      `<div class="hn">${isNew ? '<span class="nb">NEW</span>' : ''}${esc_(h.hotelName)}<span class="rv">${esc_(review)}</span></div>` +
      venueText_(h) +
      priceHtml + priceNote +
      (links.length ? `<div class="hl">${links.join('')}</div>` : '') +
      '</div>';
  }

  // 売り切れた新着の宿（灰色で残す）
  function soldCard(h, t) {
    const review = (h.review !== '' && h.review != null) ? '　★' + h.review : '';
    return '<div class="h new sold">' +
      `<div class="hn"><span class="nb">NEW</span>${esc_(h.hotelName)}<span class="rv">${esc_(review)}</span></div>` +
      `<div class="soldmsg">この宿は売り切れました${t ? '（' + esc_(t) + ' 時点）' : ''}</div>` +
      '</div>';
  }

  function cond(block, fromNotice) {
    const now = {};
    (current[block.name] || []).forEach(r => { now[String(r.hotelNo)] = r; });
    const t = checked[block.name] ? Utilities.formatDate(new Date(checked[block.name]), 'Asia/Tokyo', 'M/d HH:mm') : '';
    if (t && new Date(checked[block.name]).getTime() >= latestMs) { latestMs = new Date(checked[block.name]).getTime(); latest = t; }   // 最後に処理した条件ではなく、いちばん新しい時刻
    const mine = fromNotice ? (block.hotels || []) : [];
    const visible = mine.filter(h => !t || now[String(h.hotelNo)]);   // 売り切れは除く
    const sold = mine.filter(h => t && !now[String(h.hotelNo)]);

    if (!hl) {
      shownTotal += visible.length;
      if (visible.length === 0) {
        // 空室のない条件も、並び順がわかるように「空室なし」の枠として出す（宿の一覧は出さない）
        const msg = mine.length > 0
          ? `✖ ${t ? esc_(t) + ' 時点で' : ''}空室なし（${mine.length}件とも売り切れ）`
          : `✖ ${t ? esc_(t) + ' 時点で' : ''}空室なし`;
        return '<div class="cond empty">' +
          `<div class="ch"><div class="cn">${esc_(block.name)}</div>${stayText_(block)}<div class="cs no">${msg}</div></div>` +
          '</div>';
      }
      // 条件ごとの状況（見出しに1回だけ出す）
      const head = t
        ? `<div class="cs ok">✅ ${esc_(t)} 時点でも空室あり${visible.length > 1 ? '（' + visible.length + '件）' : ''}</div>`
        : '<div class="cs na">― 最新の状況は確認できません</div>';
      return '<div class="cond">' +
        `<div class="ch"><div class="cn">${esc_(block.name)}</div>${stayText_(block)}${head}</div>` +
        visible.map(h => card(h, block, t, now, false)).join('') +
        (sold.length > 0 ? `<div class="cnote">ほか${sold.length}件は売り切れのため表示していません</div>` : '') +
        '</div>';
    }

    // 新着ハイライト表示
    const mineNo = new Set(mine.map(h => String(h.hotelNo)));
    const others = ((nowBy[block.name] || {}).hotels || [])
      .filter(h => !mineNo.has(String(h.hotelNo)) && (!t || now[String(h.hotelNo)]));
    const total = visible.length + others.length;
    shownTotal += total;
    let head;
    if (!t) head = '<div class="cs na">― 最新の状況は確認できません</div>';
    else if (total === 0) head = `<div class="cs no">✖ ${esc_(t)} 時点で空室なし${sold.length ? '（新着' + sold.length + '件とも売り切れ）' : ''}</div>`;
    else head = `<div class="cs ok">✅ ${esc_(t)} 時点で空室 ${total}件` +
      (mine.length ? (visible.length ? `（うち新着 ${visible.length}件）` : '（新着は売り切れ）') : '') + '</div>';
    return `<div class="cond${total === 0 ? ' empty' : ''}">` +
      `<div class="ch"><div class="cn">${esc_(block.name)}</div>${stayText_(block)}${head}</div>` +
      visible.map(h => card(h, block, t, now, true)).join('') +
      sold.map(h => soldCard(h, t)).join('') +
      (others.length && mine.length ? '<div class="sep">ほかの空室（前から空いている宿）</div>' : '') +
      others.map(h => card(h, block, t, now, false)).join('') +
      '</div>';
  }

  let blocks;
  if (!hl) blocks = data.slice().sort(blockOrder_).map(b => cond(b, true)).join('');
  else {
    // このお知らせの条件と、今の検索条件（空室のない条件も）をまとめて、日付・人数・泊数の順に並べる
    //  空室のない条件は、灰色の「空室なし」の枠になる
    const inNotice = new Set(data.map(b => b.name));
    const list = data.map(b => ({ b: b, fromNotice: true }))
      .concat(nowData.filter(b => !inNotice.has(b.name)).map(b => ({ b: b, fromNotice: false })));
    blocks = list.sort((x, y) => blockOrder_(x.b, y.b)).map(x => cond(x.b, x.fromNotice)).join('');
  }

  const allGone = shownTotal === 0
    ? (hl
      ? `<div class="hotel">${latest ? esc_(latest) + ' 時点で、' : ''}空室のある宿はありません。このお知らせの宿も売り切れになりました。</div>`
      : `<div class="hotel">${latest ? esc_(latest) + ' 時点で、' : ''}このお知らせの宿はすべて売り切れになりました。</div>`)
    : '';
  return allGone + blocks + '<div class="note">「今も空いているか」は15分ごとの定期検索（1時〜8時は停止）の結果です。' +
    '距離は宿の位置からの直線距離で、徒歩の時間は80m＝1分の目安です。' +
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

function venueText_(h) {
  const lat = Number(h.lat), lng = Number(h.lng);
  if (!lat || !lng) return '';
  const vs = venues_();
  if (!vs.length) return '';
  const parts = vs.map(v => {
    const r = 6371000, rad = Math.PI / 180;
    const dLat = (v.lat - lat) * rad, dLng = (v.lng - lng) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(v.lat * rad) * Math.sin(dLng / 2) ** 2;
    const m = 2 * r * Math.asin(Math.sqrt(a));
    const min = Math.max(1, Math.round(m / 80));
    return min <= 30 ? `${v.name} 徒歩約${min}分` : `${v.name} 約${(m / 1000).toFixed(1)}km`;
  });
  return `<div class="dist">🚶 ${esc_(parts.join('・'))}</div>`;
}

function mapUrl_(h) {
  const lat = Number(h.lat), lng = Number(h.lng);
  const q = (lat && lng) ? `${lat},${lng}` : `${h.hotelName} 高知`;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
}

function filterData_(data, f) {
  if (!f) return data;
  return (data || []).filter(block => {
    const k = blockKey_(block);
    const md = Math.floor(k[0] / 100) + '/' + (k[0] % 100);
    if (f.adults && f.adults.length && f.adults.indexOf(k[1]) < 0) return false;
    if (f.dates && f.dates.length && f.dates.indexOf(md) < 0) return false;
    return true;
  }).map(block => {
    if (!f.maxPP) return block;
    const adults = blockKey_(block)[1];
    const n = adults < 999 ? adults : 1;
    return Object.assign({}, block, {
      hotels: (block.hotels || []).filter(h => Number(h.price) / n <= f.maxPP),
    });
  });
}

function parseFilter_(v) {
  let f = v;
  if (typeof v === 'string') {
    if (!v.trim()) return null;
    try { f = JSON.parse(v); } catch (e) { return null; }
  }
  if (!f || typeof f !== 'object') return null;
  const adults = (Array.isArray(f.adults) ? f.adults : []).map(Number).filter(n => n > 0 && n < 100);
  const dates = (Array.isArray(f.dates) ? f.dates : []).map(String).filter(d => /^\d{1,2}\/\d{1,2}$/.test(d));
  const maxPP = Math.max(0, Math.round(Number(f.maxPP) || 0));
  if (!adults.length && !dates.length && !maxPP) return null;
  return { adults: adults, dates: dates, maxPP: maxPP };
}

function countStillVacant_(data) {
  const current = readVacancy_(vacancySheet_());
  const checked = JSON.parse(getProp_('VACANCY_CHECKED') || '{}');
  let n = 0;
  (data || []).forEach(block => {
    if (!checked[block.name]) return;
    const now = new Set((current[block.name] || []).map(r => String(r.hotelNo)));
    (block.hotels || []).forEach(h => { if (now.has(String(h.hotelNo))) n++; });
  });
  return n;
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
  return { renderVacancy_, asOfBanner_, latestChecked_, rakutenCredit_, pushTitle_, linkify_, esc_, filterData_, parseFilter_, countStillVacant_ };
}
