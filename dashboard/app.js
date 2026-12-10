// Token Radar's plain dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own factors and the protocol's
// farm plan, and the live-token view kept apart. No network: every byte it
// shows is in data.js. State also reads from the URL (?slug=, ?cat=,
// ?chain=, ?q=, ?sort=, ?watch=1, ?tab=live) so a view can be linked to.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var params = new URLSearchParams(location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('cat') || 'all',
    chain: params.get('chain') || 'all',
    sort: params.get('sort') || 'implied',
    dir: -1,
    watch: params.get('watch') === '1',
    tab: params.get('tab') === 'live' ? 'live' : 'board',
    selected: params.get('slug') || null,
  };
  var rowsEl = document.getElementById('rows');
  var detailEl = document.getElementById('detail');
  var countEl = document.getElementById('count');
  var hintEl = document.getElementById('hint');
  var maxImplied = DATA.rows.length ? DATA.rows[0].implied_value_usd : 1;

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function numCell(text, cls) {
    var td = el('td', { class: 'num' + (cls ? ' ' + cls : '') });
    td.textContent = text;
    return td;
  }

  // ---- header stats, filters, comparables
  function stat(value, label) {
    return el('div', { class: 'stat' }, el('b', { text: value }), el('span', { text: label }));
  }
  document.getElementById('stats').append(
    stat(String(DATA.board_size), 'protocols ranked'),
    stat(String(DATA.watchlist_size), 'on the watchlist'),
    stat(fmtUsd(DATA.rows.length ? DATA.rows[0].implied_value_usd : 0), 'top implied value'),
    stat(String(DATA.comps.length), 'categories calibrated'),
    stat(String(DATA.live_size), 'live tokens set aside'),
  );
  document.getElementById('asof').textContent = DATA.as_of;
  document.getElementById('global-mult').textContent = DATA.global_multiple.toFixed(2);
  var compsBody = document.getElementById('comps-rows');
  DATA.comps.forEach(function (c) {
    var tr = el('tr');
    tr.appendChild(el('td', { text: c.category }));
    tr.appendChild(numCell(String(c.n)));
    tr.appendChild(numCell(c.multiple.toFixed(3)));
    compsBody.appendChild(tr);
  });
  function fillSelect(id, values) {
    var sel = document.getElementById(id);
    values.forEach(function (v) {
      sel.appendChild(el('option', { value: v, text: v }));
    });
    return sel;
  }
  var categories = [];
  var chains = [];
  DATA.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort();
  chains.sort();
  var catSel = fillSelect('cat', categories);
  var chainSel = fillSelect('chain', chains);
  var qEl = document.getElementById('q');
  var sortEl = document.getElementById('sort');
  var watchEl = document.getElementById('watch');
  qEl.value = state.q;
  catSel.value = categories.indexOf(state.category) >= 0 ? state.category : 'all';
  chainSel.value = chains.indexOf(state.chain) >= 0 ? state.chain : 'all';
  sortEl.value = state.sort;
  watchEl.checked = state.watch;

  // ---- filtering and sorting
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = DATA.rows.filter(function (r) {
      if (state.watch && !r.on_watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var dir = state.dir;
    var key = state.sort;
    list.sort(function (a, b) {
      if (key === 'tvl') return (b.tvl_usd - a.tvl_usd) * (dir < 0 ? 1 : -1) || (a.rank - b.rank);
      if (key === 'growth') {
        var ga = a.change_7d === null ? -Infinity : a.change_7d;
        var gb = b.change_7d === null ? -Infinity : b.change_7d;
        return (gb - ga) * (dir < 0 ? 1 : -1) || (a.rank - b.rank);
      }
      if (key === 'age') {
        var aa = a.age_days === null ? -1 : a.age_days;
        var ab = b.age_days === null ? -1 : b.age_days;
        return (ab - aa) * (dir < 0 ? 1 : -1) || (a.rank - b.rank);
      }
      if (key === 'name') return (a.name < b.name ? -1 : 1) * dir;
      if (key === 'category') return ((a.category || '') < (b.category || '') ? -1 : 1) * dir;
      return (a.rank - b.rank) * (dir < 0 ? 1 : -1);
    });
    return list;
  }

  function rowCells(r) {
    var nameTd = el('td');
    nameTd.appendChild(el('span', { class: 'name', text: r.name }));
    if (r.on_watchlist) nameTd.appendChild(el('span', { class: 'badge', text: 'WATCHLIST' }));
    var growthCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    var valTd = el('td', { class: 'num' });
    valTd.appendChild(document.createTextNode(fmtUsd(r.implied_value_usd)));
    valTd.appendChild(el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.max(2, Math.round(100 * r.implied_value_usd / maxImplied)) + '%' })));
    return [
      numCell('#' + r.rank),
      nameTd,
      el('td', { text: r.category || '—' }),
      el('td', { text: r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') }),
      numCell(fmtUsd(r.tvl_usd)),
      numCell(fmtPct(r.change_7d), growthCls),
      numCell(fmtAge(r.age_days)),
      valTd,
    ];
  }

  function liveCells(r, i) {
    var nameTd = el('td');
    nameTd.appendChild(el('span', { class: 'name', text: r.name }));
    var growthCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    return [
      numCell('#' + (i + 1)),
      nameTd,
      el('td', { text: r.category || '—' }),
      el('td', { text: r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') }),
      numCell(fmtUsd(r.tvl_usd)),
      numCell(fmtPct(r.change_7d), growthCls),
      numCell('—'),
      numCell(fmtUsd(r.mcap_usd)),
    ];
  }

  function render() {
    document.getElementById('tab-board').classList.toggle('on', state.tab === 'board');
    document.getElementById('tab-live').classList.toggle('on', state.tab === 'live');
    var head = document.querySelector('#board thead tr').children;
    head[7].textContent = state.tab === 'live' ? 'Market cap' : 'Implied value';
    rowsEl.textContent = '';
    if (state.tab === 'live') {
      DATA.live.forEach(function (r, i) {
        var tr = el('tr', { onclick: function () { showLive(r); } });
        liveCells(r, i).forEach(function (c) { tr.appendChild(c); });
        rowsEl.appendChild(tr);
      });
      countEl.textContent = 'Showing ' + DATA.live.length + ' live-token protocols, by market cap';
      hintEl.textContent = 'These tokens already trade, so the board shows the market\u2019s own value for them \u2014 never an implied one.';
      return;
    }
    var list = filtered();
    list.forEach(function (r) {
      var tr = el('tr', { onclick: function () { showDetail(r); } });
      if (state.selected === r.slug) tr.className = 'sel';
      rowCells(r).forEach(function (c) { tr.appendChild(c); });
      rowsEl.appendChild(tr);
    });
    countEl.textContent = 'Showing ' + list.length + ' of ' + DATA.board_size + ' ranked protocols';
    hintEl.textContent = list.length === 0
      ? 'No protocol matches this filter.'
      : 'Click any row for the model\u2019s working and the farm plan.';
  }

  function parseStep(s) {
    var costAt = s.indexOf(' Cost: ');
    var timeAt = s.indexOf(' Time: ');
    if (costAt < 0 || timeAt < 0) return { text: s, meta: '' };
    return {
      text: s.slice(0, costAt),
      meta: 'Cost: ' + s.slice(costAt + 7, timeAt) + ' \u00b7 Time: ' + s.slice(timeAt + 7).replace(/\.$/, ''),
    };
  }

  function factorRows(r) {
    var rows = [
      ['Category multiple', r.category_multiple.toFixed(3) + '  (median mcap / TVL of ' + r.comps_n + ' trading ' + (r.category || 'uncategorised') + ' protocols' + (r.comps_fallback ? '; global median, too few comparables' : '') + ')'],
      ['TVL', fmtUsd(r.tvl_usd)],
      ['Size factor', r.scale.toFixed(3) + '  (diminishing returns on TVL)'],
      ['7-day growth', fmtPct(r.change_7d) + '  \u2192 growth factor ' + r.growth_multiplier.toFixed(3)],
      ['Maturity', fmtAge(r.age_days) + ' tracked with no token  \u2192 ' + r.maturity_multiplier.toFixed(3)],
      ['Breadth', r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '  \u2192 ' + r.breadth_multiplier.toFixed(3)],
      ['Implied value', fmtUsd(r.implied_value_usd)],
    ];
    return rows.map(function (pair) {
      var tr = el('tr', { class: 'factors' });
      tr.appendChild(el('td', { text: pair[0] }));
      tr.appendChild(el('td', { text: pair[1] }));
      return tr;
    });
  }

  function showDetail(r) {
    state.selected = r.slug;
    syncUrl();
    detailEl.hidden = false;
    detailEl.textContent = '';
    detailEl.appendChild(el('h2', { text: '#' + r.rank + '  ' + r.name }));
    detailEl.appendChild(el('p', {
      class: 'sub',
      text: (r.category || 'Uncategorised') + ' \u00b7 ' + r.chains.join(', ') + ' \u00b7 TVL ' + fmtUsd(r.tvl_usd) +
        ' \u00b7 7d ' + fmtPct(r.change_7d) + ' \u00b7 tracked since ' + (r.listed_at || 'unknown') +
        ' \u00b7 records no token' + (r.on_watchlist ? ' \u00b7 on the watchlist' : ''),
    }));
    detailEl.appendChild(el('h3', { text: 'How the value is worked out' }));
    var ft = el('table');
    factorRows(r).forEach(function (tr) { ft.appendChild(tr); });
    detailEl.appendChild(ft);
    detailEl.appendChild(el('h3', { text: 'Farm plan' }));
    var ol = el('ol', { class: 'steps' });
    r.farm_steps.forEach(function (s) {
      var p = parseStep(s);
      var li = el('li', { text: p.text + ' ' });
      if (p.meta) li.appendChild(el('span', { class: 'meta', text: p.meta }));
      ol.appendChild(li);
    });
    detailEl.appendChild(ol);
    render();
    detailEl.scrollIntoView({ block: 'nearest' });
  }

  function showLive(r) {
    state.selected = null;
    detailEl.hidden = false;
    detailEl.textContent = '';
    detailEl.appendChild(el('h2', { text: r.name }));
    detailEl.appendChild(el('p', {
      class: 'sub',
      text: (r.category || 'Uncategorised') + ' \u00b7 ' + r.chains.join(', ') + ' \u00b7 TVL ' + fmtUsd(r.tvl_usd) +
        ' \u00b7 market cap ' + fmtUsd(r.mcap_usd) + ' \u00b7 7d ' + fmtPct(r.change_7d),
    }));
    detailEl.appendChild(el('p', { text: 'This token already trades, so there is no implied value and no farm plan for a launch that has already happened. It is shown here only as a comparable: its market-cap-per-TVL is one of the numbers the pre-token board is calibrated on.' }));
    render();
    detailEl.scrollIntoView({ block: 'nearest' });
  }

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('cat', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.watch) p.set('watch', '1');
    if (state.tab === 'live') p.set('tab', 'live');
    if (state.selected && state.tab === 'board') p.set('slug', state.selected);
    var qs = p.toString();
    history.replaceState(null, '', qs ? '?' + qs : location.pathname);
  }

  qEl.addEventListener('input', function () { state.q = qEl.value; state.selected = null; detailEl.hidden = true; syncUrl(); render(); });
  catSel.addEventListener('change', function () { state.category = catSel.value; syncUrl(); render(); });
  chainSel.addEventListener('change', function () { state.chain = chainSel.value; syncUrl(); render(); });
  sortEl.addEventListener('change', function () { state.sort = sortEl.value; state.dir = -1; syncUrl(); render(); });
  watchEl.addEventListener('change', function () { state.watch = watchEl.checked; syncUrl(); render(); });
  document.getElementById('tab-board').addEventListener('click', function () { state.tab = 'board'; state.selected = null; detailEl.hidden = true; syncUrl(); render(); });
  document.getElementById('tab-live').addEventListener('click', function () { state.tab = 'live'; state.selected = null; detailEl.hidden = true; syncUrl(); render(); });
  document.querySelectorAll('#board thead th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      var map = { rank: 'implied', name: 'name', category: 'category', tvl: 'tvl', growth: 'growth', age: 'age', implied: 'implied' };
      var next = map[key] || 'implied';
      if (state.sort === next) state.dir = -state.dir;
      else { state.sort = next; state.dir = -1; }
      sortEl.value = state.sort;
      syncUrl();
      render();
    });
  });

  render();
  if (state.selected && state.tab === 'board') {
    var found = null;
    DATA.rows.forEach(function (r) { if (r.slug === state.selected) found = r; });
    if (found) showDetail(found);
  }
})();
