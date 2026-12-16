/**
 * 本地控制台的 HTML（单页，无外部资源、无框架）。
 * 页面里的所有动态文本都用 textContent 写入，避免注入。
 */
export function pageHtml(token) {
  return String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>米游社签到 · 本机控制台</title>
<style>
  :root{color-scheme:light dark;--bg:#f6f6f7;--card:#fff;--text:#1c1c1e;--muted:#6e6e73;--line:#e5e5ea;--brand:#3a6df0;--ok:#1a7f37;--warn:#b26a00;--err:#c62828}
  @media (prefers-color-scheme:dark){:root{--bg:#111;--card:#1c1c1e;--text:#f2f2f7;--muted:#98989d;--line:#2c2c2e;--brand:#6f96ff;--ok:#4cc38a;--warn:#e0a34a;--err:#ff6b6b}}
  *{box-sizing:border-box}
  body{margin:0;padding:28px 18px 60px;background:var(--bg);color:var(--text);font:15px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif}
  .wrap{max-width:720px;margin:0 auto}
  header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:6px}
  h1{font-size:20px;margin:0;font-weight:650}
  .sub{color:var(--muted);font-size:12.5px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin-top:14px}
  .row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
  .alias{font-weight:600;font-size:16px}
  .uid{color:var(--muted);font-size:12.5px}
  .badge{font-size:12px;padding:2px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
  .badge.done{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent)}
  .badge.wait{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 40%,transparent)}
  .meta{color:var(--muted);font-size:13px;margin-top:6px}
  .coins{font-size:13px;color:var(--muted);margin-top:10px}
  .coins .num{font-size:22px;font-weight:650;color:var(--text);margin:0 4px;letter-spacing:.2px}
  .bad{color:var(--err)}
  .ok{color:var(--ok)}
  button{font:inherit;border-radius:9px;border:1px solid var(--line);background:transparent;color:var(--text);padding:6px 13px;cursor:pointer}
  button:hover{border-color:var(--muted)}
  button.primary{background:var(--brand);border-color:var(--brand);color:#fff}
  button.danger{color:var(--err);border-color:color-mix(in srgb,var(--err) 35%,transparent)}
  button.danger:hover{border-color:var(--err)}
  button:disabled{opacity:.5;cursor:default}
  input{font:inherit;padding:7px 11px;border-radius:9px;border:1px solid var(--line);background:transparent;color:var(--text);width:180px}
  .actions{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
  .ev-item{padding:10px 0;border-top:1px solid var(--line)}
  .ev-title{color:var(--brand);text-decoration:none;font-weight:600;font-size:14px}
  .ev-title:hover{text-decoration:underline}
  .ev-meta{color:var(--muted);font-size:12px;margin-top:3px}
  .ev-excerpt{color:var(--muted);font-size:12.5px;margin-top:3px}
  .ev-flex{display:flex;gap:10px;align-items:flex-start}
  .ev-thumb{width:48px;height:48px;border-radius:8px;object-fit:cover;background:var(--line);flex:0 0 48px}
  .ev-body{flex:1;min-width:0}
  .ev-forums{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
  .ev-chip{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border:1px solid var(--line);border-radius:999px;cursor:pointer;font-size:13px}
  .ev-chip input{width:auto;margin:0}
  .toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:var(--card);border:1px solid var(--line);border-radius:10px;padding:9px 16px;font-size:13.5px;box-shadow:0 6px 20px rgba(0,0,0,.12);opacity:0;transition:opacity .2s;pointer-events:none}
  .toast.show{opacity:1}
  .overlay{position:fixed;inset:0;background:rgba(0,0,0,.45);display:none;align-items:center;justify-content:center;padding:18px;z-index:10}
  .overlay.show{display:flex}
  .modal{background:var(--card);border-radius:16px;max-width:380px;width:100%;padding:20px;text-align:center}
  .modal h2{font-size:16px;margin:0 0 4px}
  .modal p{color:var(--muted);font-size:13px;margin:6px 0}
  .qrbg{background:#fff;border-radius:12px;padding:10px;display:inline-block;margin:8px 0}
  .qrbg img{display:block;width:240px;height:240px}
  .hint{color:var(--muted);font-size:12px;margin-top:18px;line-height:1.6}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>米游社签到</h1>
      <div class="sub" id="today"></div>
    </div>
    <div class="sub">仅本机 · 凭证不出本机</div>
  </header>

  <div id="accounts"></div>

  <div class="card">
    <div class="row">
      <strong>每日签到板块</strong>
      <span class="meta" style="display:flex;align-items:center;gap:10px">
        <select id="forumsAlias" style="width:auto"></select>
        <button class="primary" id="forumsSave">保存</button>
      </span>
    </div>
    <p class="meta">在这些板块打卡：米游币任意板块签一次就有；多选可同时提升各板块等级。保存后当天立即生效。</p>
    <div id="forumsBox" class="ev-forums"></div>
  </div>

  <div class="card">
    <div class="row"><strong>米游币活动检索</strong></div>
    <p class="meta">搜索米游社社区里的米游币相关帖子 / 官方公告；只做检索，不会自动参与。点标题打开原帖。</p>
    <div class="actions">
      <input id="eventQ" placeholder="关键词，如 米游币活动" value="米游币活动" style="width:220px">
      <label class="meta" style="display:flex;align-items:center;gap:4px;cursor:pointer">
        <input type="checkbox" id="eventOfficial" style="width:auto" checked> 只看官方
      </label>
      <button class="primary" id="eventBtn">搜索</button>
    </div>
    <div id="eventList"></div>
  </div>

  <div class="card">
    <div class="row">
      <strong>米游币兑换 · 周边资讯</strong>
      <span class="meta" style="display:flex;align-items:center;gap:10px">
        <select id="exchangeAlias" style="width:auto"></select>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer">
          <input type="checkbox" id="exchangeStock" style="width:auto"> 只看有货
        </label>
        <button id="exchangeBtn">刷新</button>
      </span>
    </div>
    <div class="meta" id="exchangeStats">加载中…</div>
    <div class="meta" id="reserveBox"></div>
    <div id="exchangeList"></div>
  </div>

  <div class="card">
    <div class="row"><strong>绑定新账号</strong></div>
    <p class="meta">用手机「米游社」App 扫码并确认。二维码只在点按钮后生成，一分钟过期，不写入磁盘。</p>
    <div class="actions">
      <button class="primary" id="addBtn">生成二维码</button>
      <span class="meta">扫码即可绑定，账号会自动记录</span>
    </div>
  </div>

  <p class="hint">
    这个页面只监听 127.0.0.1，访问需要本机终端里打印的令牌；接口不会返回 stoken / cookie。<br>
    账号数据保存在本机 ~/.miyoushe-sign/，文件权限 600。
  </p>
</div>

<div class="toast" id="toast"></div>

<div class="overlay" id="noteModal">
  <div class="modal">
    <h2>修改备注</h2>
    <p id="noteWho"></p>
    <input id="noteInput" maxlength="60" placeholder="比如：我的大号" style="width:100%;margin:12px 0">
    <div class="actions" style="justify-content:center">
      <button id="noteCancel">取消</button>
      <button class="primary" id="noteSave">保存</button>
    </div>
  </div>
</div>

<div class="overlay" id="confirm">
  <div class="modal">
    <h2>解除绑定</h2>
    <p id="confirmText"></p>
    <div class="actions" style="justify-content:center">
      <button id="confirmNo">取消</button>
      <button class="danger" id="confirmYes">解除绑定</button>
    </div>
  </div>
</div>

<div class="overlay" id="overlay">
  <div class="modal">
    <h2>扫码绑定</h2>
    <p id="loginStatus">正在生成二维码…</p>
    <div class="qrbg" id="qrbox" style="display:none"><img id="qrimg" alt="登录二维码"></div>
    <p id="loginHint" style="font-size:12px"></p>
    <p style="font-size:12px">手机米游社 App → 右上角「扫一扫」→ 选这张二维码 → 手机上点确认</p>
    <div class="actions" style="justify-content:center">
      <button id="cancelBtn">取消</button>
    </div>
  </div>
</div>

<script>
(function () {
  var token = new URLSearchParams(location.search).get('token') || '';
  var accountsEl = document.getElementById('accounts');
  var toastEl = document.getElementById('toast');
  var overlay = document.getElementById('overlay');
  var qrbox = document.getElementById('qrbox');
  var qrimg = document.getElementById('qrimg');
  var loginStatus = document.getElementById('loginStatus');
  var loginHint = document.getElementById('loginHint');
  var pollTimer = null;
  var currentLogin = null;

  document.getElementById('today').textContent = new Date().toLocaleDateString('zh-CN', { year:'numeric', month:'long', day:'numeric', weekday:'long' });

  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.style.color = bad ? 'var(--err)' : '';
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  function api(path, opts) {
    var o = opts || {};
    o.headers = Object.assign({ 'Content-Type': 'application/json', 'X-Token': token }, o.headers || {});
    return fetch(path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmt(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleString('zh-CN', { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' });
  }

  function render(list) {
    window.__accounts = list;
    accountsEl.textContent = '';
    if (!list.length) {
      var empty = el('div', 'card');
      empty.appendChild(el('div', 'alias', '第一次使用？三步就行'));
      var steps = el('div', 'meta');
      steps.style.lineHeight = '1.9';
      steps.appendChild(document.createTextNode('1. 在下面「绑定新账号」里填个别名（可以留空），点「生成二维码」'));
      steps.appendChild(document.createElement('br'));
      steps.appendChild(document.createTextNode('2. 手机打开米游社 App → 扫一扫 → 扫屏幕上的码 → 手机上点确认'));
      steps.appendChild(document.createElement('br'));
      steps.appendChild(document.createTextNode('3. 弹窗消失、这里出现账号卡片，就绑定成功了'));
      empty.appendChild(steps);
      accountsEl.appendChild(empty);
      return;
    }
    list.forEach(function (a) {
      var card = el('div', 'card');
      var row = el('div', 'row');
      var left = el('div');
      left.appendChild(el('div', 'alias', a.note || a.alias));
      left.appendChild(el('div', 'uid', '别名 ' + a.alias + ' · uid ' + (a.uid || '?')));
      row.appendChild(left);

      var badge = el('span', 'badge');
      if (a.plan) {
        badge.textContent = a.plan.done ? ('今天已签 · 计划 ' + a.plan.hhmm) : ('待签 · 计划 ' + a.plan.hhmm);
        badge.className = 'badge ' + (a.plan.done ? 'done' : 'wait');
      } else {
        badge.textContent = '待安排';
      }
      row.appendChild(badge);
      card.appendChild(row);

      var coinsBox = el('div', 'coins');
      card.appendChild(coinsBox);
      var coinsNote = el('div', 'meta');
      card.appendChild(coinsNote);
      var refreshCoins = function () {
        coinsBox.textContent = '米游币 查询中…';
        api('/api/status?alias=' + encodeURIComponent(a.alias))
          .then(function (s) {
            coinsBox.textContent = '';
            coinsBox.appendChild(document.createTextNode('米游币 '));
            coinsBox.appendChild(el('span', 'num', String(s.coins.total)));
            coinsNote.textContent = '今日 +' + s.coins.got + ' · 连签 ' + s.streak + ' 天 · ' + (s.done ? '今日已签到' : '今日未签到');
          })
          .catch(function (e) {
            coinsBox.textContent = '米游币：查询失败（' + e.message + '）';
          });
      };
      refreshCoins();

      var meta = el('div', 'meta');
      if (a.last) {
        meta.appendChild(document.createTextNode('最近：' + fmt(a.last.at) + ' ' + (a.last.ok ? '成功' : '失败') + ' · ' + a.last.message));
      } else {
        meta.textContent = '最近：还没有执行记录';
      }
      card.appendChild(meta);

      var actions = el('div', 'actions');
      var signBtn = el('button', 'primary', '立即签到');
      signBtn.onclick = function () {
        signBtn.disabled = true;
        api('/api/sign', { method: 'POST', body: JSON.stringify({ alias: a.alias }) })
          .then(function (r) { toast(r.message || '已处理'); load(); })
          .catch(function (e) { toast(e.message, true); })
          .then(function () { signBtn.disabled = false; });
      };
      var statusBtn = el('button', null, '刷新余额');
      statusBtn.onclick = function () {
        statusBtn.disabled = true;
        refreshCoins();
        setTimeout(function () { statusBtn.disabled = false; }, 1200);
      };
      var noteBtn = el('button', null, '改备注');
      noteBtn.onclick = function () { editNote(a.alias, a.note || ''); };
      actions.appendChild(noteBtn);
      var removeBtn = el('button', 'danger', '解除绑定');
      removeBtn.onclick = function () {
        confirmRemove(a.alias).then(function (yes) {
          if (!yes) return;
          api('/api/remove', { method: 'POST', body: JSON.stringify({ alias: a.alias }) })
            .then(function () { toast('已解除绑定：' + a.alias); load(); })
            .catch(function (e) { toast(e.message, true); });
        });
      };
      actions.appendChild(signBtn);
      actions.appendChild(statusBtn);
      actions.appendChild(removeBtn);
      card.appendChild(actions);
      accountsEl.appendChild(card);
    });
  }

  function load() {
    api('/api/accounts').then(function (d) {
      var list = d.accounts || [];
      render(list);
      if (list.length) { fillExchangeAlias(list); fillForumsAlias(list); loadForums(); doSearchEvents(); loadExchange(); } // 有账号就顺带拉板块/活动/周边
    }).catch(function (e) { toast(e.message, true); });
  }

  var noteModal = document.getElementById('noteModal');
  var noteInput = document.getElementById('noteInput');
  var noteAlias = null;
  function editNote(alias, current) {
    noteAlias = alias;
    document.getElementById('noteWho').textContent = '账号：' + alias;
    noteInput.value = current;
    noteModal.classList.add('show');
    setTimeout(function () { noteInput.focus(); }, 30);
  }
  document.getElementById('noteCancel').onclick = function () {
    noteModal.classList.remove('show');
    noteAlias = null;
  };
  document.getElementById('noteSave').onclick = function () {
    if (!noteAlias) return;
    api('/api/note', { method: 'POST', body: JSON.stringify({ alias: noteAlias, note: noteInput.value }) })
      .then(function () { noteModal.classList.remove('show'); noteAlias = null; toast('备注已保存'); load(); })
      .catch(function (e) { toast(e.message, true); });
  };
  noteInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') document.getElementById('noteSave').click();
  });

  var confirmEl = document.getElementById('confirm');
  var confirmResolve = null;
  function confirmRemove(alias) {
    var acct = null;
    try { acct = (window.__accounts || []).find(function (x) { return x.alias === alias; }); } catch (e) {}
    var label = acct && acct.note ? acct.note + '（' + alias + '）' : alias;
    document.getElementById('confirmText').textContent =
      '确认解除「' + label + '」的绑定？本地保存的登录凭证会被删除，之后要重新扫码才能再用。';
    confirmEl.classList.add('show');
    return new Promise(function (resolve) {
      confirmResolve = resolve;
    });
  }
  function answerConfirm(yes) {
    confirmEl.classList.remove('show');
    if (confirmResolve) { confirmResolve(yes); confirmResolve = null; }
  }
  document.getElementById('confirmYes').onclick = function () { answerConfirm(true); };
  document.getElementById('confirmNo').onclick = function () { answerConfirm(false); };

  function closeLogin() {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
    currentLogin = null;
    overlay.classList.remove('show');
    qrbox.style.display = 'none';
  }

  function pollLogin() {
    if (!currentLogin) return;
    api('/api/login?id=' + currentLogin).then(function (s) {
      if (s.status === 'waiting' || s.status === 'scanned') {
        loginStatus.textContent = s.status === 'scanned' ? '已扫码，请在手机上点确认' : '等待扫码…';
        if (s.qr) { qrimg.src = s.qr; qrbox.style.display = 'inline-block'; }
        loginHint.textContent = '二维码约 1 分钟过期，过期会自动刷新。';
        pollTimer = setTimeout(pollLogin, 1500);
      } else if (s.status === 'done') {
        closeLogin(); toast('绑定成功'); load();
      } else if (s.status === 'error') {
        closeLogin(); toast(s.error || '绑定失败', true);
      } else if (s.status === 'canceled') {
        closeLogin();
      } else {
        loginStatus.textContent = '正在生成二维码…';
        pollTimer = setTimeout(pollLogin, 1200);
      }
    }).catch(function (e) {
      closeLogin(); toast(e.message, true);
    });
  }

  document.getElementById('addBtn').onclick = function () {
    var btn = this;
    btn.disabled = true;
    loginStatus.textContent = '正在生成二维码…';
    loginHint.textContent = '';
    overlay.classList.add('show');
    api('/api/login', { method: 'POST', body: JSON.stringify({}) })
      .then(function (s) { currentLogin = s.id; pollLogin(); })
      .catch(function (e) { closeLogin(); toast(e.message, true); })
      .then(function () { btn.disabled = false; });
  };

  document.getElementById('cancelBtn').onclick = function () {
    if (currentLogin) api('/api/login/cancel', { method: 'POST', body: JSON.stringify({ id: currentLogin }) }).catch(function () {});
    closeLogin();
  };

  var forumsBox = document.getElementById('forumsBox');
  function fillForumsAlias(list) {
    var sel = document.getElementById('forumsAlias');
    var cur = sel.value;
    sel.textContent = '';
    list.forEach(function (a) {
      var o = document.createElement('option');
      o.value = a.alias;
      o.textContent = a.note ? (a.note + '（' + a.alias + '）') : a.alias;
      sel.appendChild(o);
    });
    if (cur && list.some(function (a) { return a.alias === cur; })) sel.value = cur;
  }
  function loadForums() {
    var alias = document.getElementById('forumsAlias').value;
    if (!alias) return;
    api('/api/forums?alias=' + encodeURIComponent(alias)).then(function (r) {
      var sel = r.selected || [];
      forumsBox.textContent = '';
      r.forums.forEach(function (f) {
        var label = el('label', 'ev-chip');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = f.id;
        cb.checked = sel.indexOf(f.id) >= 0;
        label.appendChild(cb);
        label.appendChild(document.createTextNode(' ' + f.name));
        forumsBox.appendChild(label);
      });
    }).catch(function (e) { forumsBox.textContent = '加载失败：' + e.message; });
  }
  document.getElementById('forumsAlias').addEventListener('change', loadForums);
  document.getElementById('forumsSave').onclick = function () {
    var alias = document.getElementById('forumsAlias').value;
    var ids = [];
    forumsBox.querySelectorAll('input[type=checkbox]').forEach(function (cb) { if (cb.checked) ids.push(cb.value); });
    if (!ids.length) { toast('至少选一个板块', true); return; }
    api('/api/forums', { method: 'POST', body: JSON.stringify({ alias: alias, ids: ids }) })
      .then(function () { toast('签到板块已保存'); })
      .catch(function (e) { toast(e.message, true); });
  };

  var exchangeList = document.getElementById('exchangeList');
  var exchangeStats = document.getElementById('exchangeStats');
  var reserveBox = document.getElementById('reserveBox');
  function fmtTs(sec) {
    if (!sec) return '—';
    var d = new Date(sec * 1000);
    var p2 = function (n) { return String(n).padStart(2, '0'); };
    return p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function fmtClock(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var p2 = function (n) { return String(n).padStart(2, '0'); };
    return p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
  }
  function fillExchangeAlias(list) {
    var sel = document.getElementById('exchangeAlias');
    var cur = sel.value;
    sel.textContent = '';
    list.forEach(function (a) {
      var o = document.createElement('option');
      o.value = a.alias;
      o.textContent = a.note ? (a.note + '（' + a.alias + '）') : a.alias;
      sel.appendChild(o);
    });
    if (cur && list.some(function (a) { return a.alias === cur; })) sel.value = cur;
  }
  function loadReserve(alias) {
    if (!alias) return;
    reserveBox.textContent = '';
    api('/api/reserve?alias=' + encodeURIComponent(alias)).then(function (r) {
      var res = r.reservation;
      if (!res) { reserveBox.textContent = '当前没有预约周边'; return; }
      reserveBox.textContent = '';
      reserveBox.appendChild(document.createTextNode('已预约：' + res.name + '（' + res.price + ' 币 · 补货 ' + fmtTs(res.nextTime) + '）'));
      var btn = el('button', 'danger', '取消预约');
      btn.style.marginLeft = '8px';
      btn.onclick = function () { cancelReserve(alias); };
      reserveBox.appendChild(btn);
    }).catch(function (e) { reserveBox.textContent = '预约查询失败：' + e.message; });
  }
  function doReserve(alias, goodsId) {
    api('/api/reserve', { method: 'POST', body: JSON.stringify({ alias: alias, goodsId: goodsId }) })
      .then(function (r) { toast('已预约：' + r.reservation.name); loadReserve(alias); })
      .catch(function (e) { toast(e.message, true); });
  }
  function cancelReserve(alias) {
    api('/api/reserve/cancel', { method: 'POST', body: JSON.stringify({ alias: alias }) })
      .then(function () { toast('已取消预约'); loadReserve(alias); })
      .catch(function (e) { toast(e.message, true); });
  }
  function loadExchange() {
    var q = [];
    var alias = document.getElementById('exchangeAlias').value;
    if (alias) { q.push('alias=' + encodeURIComponent(alias)); loadReserve(alias); }
    if (document.getElementById('exchangeStock').checked) q.push('in_stock=1');
    api('/api/exchange' + (q.length ? '?' + q.join('&') : '')).then(function (r) {
      exchangeStats.textContent = '余额 ' + r.balance + ' 币 · 连签 ' + r.streak + ' 天 · 今日 +' + r.dailyNow + ' · 明天 +' + r.dailyNext + ' · 更新于 ' + fmtClock(r.updatedAt);
      exchangeList.textContent = '';
      if (!r.items.length) { exchangeList.appendChild(el('div', 'ev-meta', '暂无符合条件的周边')); return; }
      r.items.forEach(function (it) {
        var box = el('div', 'ev-item');
        var flex = el('div', 'ev-flex');
        if (it.image) {
          var img = document.createElement('img');
          img.className = 'ev-thumb';
          img.src = '/api/img?url=' + encodeURIComponent(it.image) + '&token=' + encodeURIComponent(token);
          img.loading = 'lazy';
          img.alt = '';
          flex.appendChild(img);
        }
        var body = el('div', 'ev-body');
        var row = el('div', 'row');
        row.appendChild(el('span', 'alias', it.name));
        row.appendChild(el('span', 'badge ' + (it.stock > 0 ? 'done' : 'wait'), it.price + ' 币'));
        body.appendChild(row);
        var meta = it.stock > 0 ? ('有货 · 剩 ' + it.stock) : (it.nextTime ? ('缺货 · 下次补货 ' + fmtTs(it.nextTime)) : '缺货');
        if (it.limit) meta += ' · 每人限兑 ' + it.limit;
        body.appendChild(el('div', 'ev-meta', meta));
        var aff;
        if (it.need <= 0) aff = '已可兑换';
        else if (it.days == null) aff = '还差 ' + it.need + ' 币 · 10 年以上';
        else aff = '还差 ' + it.need + ' 币 · 约 ' + it.days + ' 天后可兑（' + it.affordDate + '）';
        body.appendChild(el('div', 'ev-meta', '预估：' + aff));
        var actions = el('div', 'actions');
        var resBtn = el('button', null, '预约兑换');
        resBtn.onclick = function () { doReserve(alias, it.id); };
        actions.appendChild(resBtn);
        body.appendChild(actions);
        flex.appendChild(body);
        box.appendChild(flex);
        exchangeList.appendChild(box);
      });
    }).catch(function (e) { exchangeList.textContent = '加载失败：' + e.message; });
  }
  document.getElementById('exchangeBtn').onclick = loadExchange;
  document.getElementById('exchangeStock').addEventListener('change', loadExchange);
  document.getElementById('exchangeAlias').addEventListener('change', loadExchange);
  setInterval(loadExchange, 20000); // 实时更新：每 20 秒拉一次，捕捉别人兑换后的库存变化


  var eventList = document.getElementById('eventList');
  function doSearchEvents() {
    var q = document.getElementById('eventQ').value.trim() || '米游币活动';
    var off = document.getElementById('eventOfficial').checked ? '&official=1' : '';
    eventList.textContent = '搜索中…';
    api('/api/events?q=' + encodeURIComponent(q) + off)
      .then(function (r) {
        eventList.textContent = '';
        if (!r.items.length) { eventList.appendChild(el('div', 'ev-meta', '没有找到相关帖子')); return; }
        r.items.forEach(function (it) {
          var box = el('div', 'ev-item');
          var a = el('a', 'ev-title', it.title);
          a.href = it.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
          box.appendChild(a);
          if (it.isOfficial) box.appendChild(el('span', 'badge done', '官方'));
          box.appendChild(el('div', 'ev-meta', (it.forum || '') + ' · ' + it.date + ' · 回复 ' + it.replies));
          if (it.excerpt) box.appendChild(el('div', 'ev-excerpt', it.excerpt));
          eventList.appendChild(box);
        });
      })
      .catch(function (e) { eventList.textContent = '搜索失败：' + e.message; });
  }
  document.getElementById('eventBtn').onclick = doSearchEvents;
  document.getElementById('eventQ').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') doSearchEvents();
  });

  load();
})();
</script>
</body>
</html>`
}
