/* كاكيبو: دفتر حسابات الشهر
   جافاسكريبت عادي، من غير أي مكتبات. البيانات على الجهاز في localStorage. */
(function () {
  'use strict';

  var STORE = 'kakeibo.v1';

  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
                'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  var CATS = [
    { id: 'needs',     name: 'احتياجات', sub: 'أكل، مواصلات، فواتير',   color: '#2f6a5e' },
    { id: 'wants',     name: 'كماليات',  sub: 'خروجات وطلبات النفس',   color: '#a5506a' },
    { id: 'culture',   name: 'ثقافة',    sub: 'كتب، كورسات، تعلّم',     color: '#93701c' },
    { id: 'emergency', name: 'طوارئ',    sub: 'حاجات مش في الحسبان',    color: '#57578a' }
  ];

  /* ---------- أدوات ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function keyOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function currentKey() { return keyOf(new Date()); }
  function partsOf(key) {
    var p = String(key).split('-');
    return { y: parseInt(p[0], 10), m: parseInt(p[1], 10) - 1 };
  }
  function monthLabel(key) {
    var p = partsOf(key);
    return MONTHS[p.m] + ' ' + p.y;
  }
  function shiftMonth(key, delta) {
    var p = partsOf(key);
    var d = new Date(p.y, p.m + delta, 1);
    return keyOf(d);
  }
  function lastDayOf(key) {
    var p = partsOf(key);
    var d = new Date(p.y, p.m + 1, 0);
    return key + '-' + pad2(d.getDate());
  }
  function firstDayOf(key) { return key + '-01'; }

  function parseAmount(v) {
    if (v === null || v === undefined) return 0;
    var s = String(v)
      .replace(/[\u0660-\u0669]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x0660 + 48); })
      .replace(/[\u06f0-\u06f9]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x06f0 + 48); })
      .replace(/[٫,\s]/g, '')
      .replace(/[^\d.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function num(n) {
    var v = Math.round((Number(n) || 0) * 100) / 100;
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v);
  }
  function egp(n) { return num(n) + ' ج.م'; }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function cat(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return CATS[0];
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function dayOf(iso) {
    var p = String(iso).split('-');
    return parseInt(p[2], 10) || 1;
  }
  function monthOf(iso) { return String(iso).slice(0, 7); }

  /* ---------- البيانات ---------- */
  function blankMonth(key) {
    return {
      key: key,
      startCash: null,
      goal: null,
      incomes: [],
      expenses: [],
      review: { saved: null, why: '', plan: '', at: null },
      created: Date.now()
    };
  }

  function load() {
    var db = null;
    try {
      var raw = localStorage.getItem(STORE);
      if (raw) db = JSON.parse(raw);
    } catch (e) { db = null; }
    if (!db || typeof db !== 'object') db = {};
    if (!db.months || typeof db.months !== 'object') db.months = {};
    if (db.version !== 1) db.version = 1;
    // تأمين الشكل
    Object.keys(db.months).forEach(function (k) {
      var m = db.months[k] || {};
      m.key = k;
      if (!Array.isArray(m.expenses)) m.expenses = [];
      if (!Array.isArray(m.incomes)) m.incomes = [];
      if (typeof m.startCash !== 'number') m.startCash = (m.startCash === 0 ? 0 : null);
      if (typeof m.goal !== 'number') m.goal = (m.goal === 0 ? 0 : null);
      if (!m.review || typeof m.review !== 'object') m.review = { saved: null, why: '', plan: '', at: null };
      if (typeof m.review.why !== 'string') m.review.why = '';
      if (typeof m.review.plan !== 'string') m.review.plan = '';
      if (typeof m.review.saved !== 'number') m.review.saved = null;
      db.months[k] = m;
    });
    return db;
  }

  var db = load();

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(db));
    } catch (e) {
      toast('مش عارف أحفظ على الجهاز. المساحة مليانة؟');
    }
  }

  function getMonth(key) { return db.months[key] || null; }

  function ensureMonth(key) {
    if (!db.months[key]) db.months[key] = blankMonth(key);
    return db.months[key];
  }

  function sum(list) {
    var t = 0;
    for (var i = 0; i < list.length; i++) t += Number(list[i].amount) || 0;
    return t;
  }

  function calc(m) {
    var income = m ? sum(m.incomes) : 0;
    var spent = m ? sum(m.expenses) : 0;
    var start = (m && typeof m.startCash === 'number') ? m.startCash : 0;
    var byCat = {};
    CATS.forEach(function (c) { byCat[c.id] = 0; });
    if (m) m.expenses.forEach(function (e) {
      var id = cat(e.cat).id;
      byCat[id] += Number(e.amount) || 0;
    });
    var remaining = start + income - spent;
    var goal = (m && typeof m.goal === 'number') ? m.goal : 0;
    var saved = (m && m.review && typeof m.review.saved === 'number') ? m.review.saved : remaining;
    var pct = goal > 0 ? Math.max(0, Math.min(100, (saved / goal) * 100)) : 0;
    return {
      start: start, income: income, spent: spent, remaining: remaining,
      goal: goal, saved: saved, pct: pct, byCat: byCat,
      hasStart: !!(m && typeof m.startCash === 'number'),
      diff: goal > 0 ? saved - goal : 0
    };
  }

  function monthsWithData() {
    return Object.keys(db.months)
      .filter(function (k) {
        var m = db.months[k];
        return m && (typeof m.startCash === 'number' || m.expenses.length || m.incomes.length || (m.review && m.review.at));
      })
      .sort()
      .reverse();
  }

  function prevRemaining(key) {
    var prev = getMonth(shiftMonth(key, -1));
    if (!prev) return null;
    var c = calc(prev);
    if (!c.hasStart && !prev.expenses.length && !prev.incomes.length) return null;
    return c.remaining;
  }

  /* ---------- الحالة ---------- */
  var state = {
    view: 'month',           // month | add | review | history
    viewKey: currentKey(),   // الشهر المعروض
    addKind: 'expense',
    addCat: 'needs',
    edit: null,              // {kind, id}
    editingSetup: false,
    reviewKey: currentKey()
  };

  var viewEl = document.getElementById('view');
  var headEl = document.getElementById('head');
  var tabsEl = document.getElementById('tabs');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  var installEvent = null;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installEvent = e;
  });

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
      setTimeout(function () { toastEl.hidden = true; }, 220);
    }, 1900);
  }

  /* ---------- الهيدر ---------- */
  function renderHead() {
    var p = partsOf(state.viewKey);
    headEl.innerHTML =
      '<div class="brand">' +
        '<div>' +
          '<h1>كاكيبو</h1>' +
          '<p class="sub">دفتر حسابات الشهر</p>' +
        '</div>' +
        '<div class="stamp" aria-hidden="true">شهر<b>' + pad2(p.m + 1) + '</b></div>' +
      '</div>' +
      '<div class="monthbar">' +
        '<button class="navbtn" data-act="shift-month" data-delta="-1" aria-label="الشهر اللي فات">›</button>' +
        '<div class="label">' + MONTHS[p.m] + '<span class="yr">' + p.y + '</span></div>' +
        '<button class="navbtn" data-act="shift-month" data-delta="1" aria-label="الشهر اللي بعده">‹</button>' +
      '</div>';
  }

  /* ---------- تبويبات ---------- */
  var ICONS = {
    month: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H18a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M8 4v16"/><path d="M11.5 9h5M11.5 13h5"/></svg>',
    add: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 8.4v7.2M8.4 12h7.2"/></svg>',
    review: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h11l3 3V20H5z"/><path d="M8.5 11h7M8.5 14.5h4.5"/><path d="M9 4.5V8h5"/></svg>',
    history: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h15"/><circle cx="8" cy="6.5" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="10" cy="17.5" r="1.4"/></svg>'
  };

  function renderTabs() {
    var items = [
      { v: 'month', t: 'الشهر', i: ICONS.month },
      { v: 'add', t: 'سجّل', i: ICONS.add, cls: 'add' },
      { v: 'review', t: 'المراجعة', i: ICONS.review },
      { v: 'history', t: 'الشهور', i: ICONS.history }
    ];
    tabsEl.innerHTML = items.map(function (it) {
      return '<button class="tab ' + (it.cls || '') + '" data-act="nav" data-view="' + it.v + '"' +
        (state.view === it.v ? ' aria-current="page"' : '') + '>' + it.i + '<span>' + it.t + '</span></button>';
    }).join('');
  }

  /* ---------- شاشة الشهر ---------- */
  function setupCard(m, key) {
    var editing = state.editingSetup && m && typeof m.startCash === 'number';
    var suggestion = prevRemaining(key);
    var startVal = (m && typeof m.startCash === 'number') ? m.startCash : (suggestion != null ? suggestion : '');
    var goalVal = (m && typeof m.goal === 'number') ? m.goal : '';
    var prev = getMonth(shiftMonth(key, -1));
    var hint = '';
    if (editing) {
      hint = 'عدّل الأرقام واحفظ. الباقي في الشهر هيتحسب من جديد.';
    } else if (suggestion != null) {
      hint = 'الشهر اللي فات سابلك ' + egp(suggestion) + '، حطّهم لو هتكمّل بيهم.';
    } else if (!prev) {
      hint = 'أول شهر ليك هنا. اكتب اللي معاك، وابدأ.';
    }
    return '<form class="card setup tape" data-form="setup" novalidate>' +
      '<h2>' + (editing ? 'بداية الشهر (تعديل)' : 'بداية الشهر') + '</h2>' +
      '<p>' + (hint ? esc(hint) : 'اكتب معاك كام في أول الشهر، وعايز تدخر كام. تقدر تعدّلهم في أي وقت.') + '</p>' +
      '<div class="field">' +
        '<label for="f-start">معايا كام؟</label>' +
        '<input class="inp num" id="f-start" name="startCash" type="text" inputmode="decimal" ' +
          'value="' + (startVal === '' ? '' : esc(num(startVal))) + '" placeholder="0">' +
      '</div>' +
      '<div class="field">' +
        '<label for="f-goal">عايز تدخر كام؟</label>' +
        '<input class="inp num" id="f-goal" name="goal" type="text" inputmode="decimal" ' +
          'value="' + (goalVal === '' ? '' : esc(num(goalVal))) + '" placeholder="0">' +
      '</div>' +
      '<button class="btn block" type="submit">' + (editing ? 'حفظ التعديل' : 'يلا نبدأ الشهر') + '</button>' +
      (editing ? '<div style="margin-top:10px; text-align:center"><button class="linkbtn" type="button" data-act="cancel-setup">إلغاء</button></div>' : '') +
      '</form>';
  }

  function monthView() {
    var key = state.viewKey;
    var m = getMonth(key);
    var c = calc(m);
    var html = '';
    var needsSetup = !m || typeof m.startCash !== 'number' || state.editingSetup;

    if (needsSetup) html += setupCard(m, key);

    if (!needsSetup) {
      html += '<div class="card summary tape" style="margin-top:' + (needsSetup ? '16px' : '10px') + '">' +
        '<div class="lines">' +
          '<div class="sline"><span class="k">معايا أول الشهر</span><span class="v">' + egp(c.start) + '</span></div>' +
          '<div class="sline"><span class="k">دخل الشهر</span><span class="v">' + (c.income ? '+' + egp(c.income) : egp(0)) + '</span></div>' +
          '<div class="sline"><span class="k">عايز أدخر</span><span class="v">' + (c.goal ? egp(c.goal) : 'مش محدد') + '</span></div>' +
        '</div>' +
        '<div class="balance">' +
          '<span class="k">الباقي معاك</span>' +
          '<span class="v ' + (c.remaining >= 0 ? 'pos' : 'neg') + '">' + num(c.remaining) +
            '<span class="cur">ج.م</span></span>' +
        '</div>' +
        '<div style="text-align:center"><button class="linkbtn" data-act="edit-setup">تعديل بداية الشهر</button></div>' +
      '</div>';

      var spentPctBase = c.spent || 1;
      html += '<section class="sec">' +
        '<div class="sec-head"><h2>الخانات</h2><span class="hint">مصاريف الشهر: ' + egp(c.spent) + '</span></div>' +
        '<div class="cats">' +
        CATS.map(function (cc) {
          var v = c.byCat[cc.id] || 0;
          var share = c.spent > 0 ? Math.round((v / c.spent) * 100) : 0;
          return '<div class="cat" style="color:' + cc.color + '">' +
            '<span class="bar" style="background:' + cc.color + '"></span>' +
            '<div class="cname"><span class="dot" style="background:' + cc.color + '"></span>' + cc.name + '</div>' +
            '<div class="camount" style="color:var(--ink)">' + num(v) + '</div>' +
            '<div class="csub" style="color:var(--ink-soft)">' + cc.sub + '</div>' +
            '<div class="mini"><i style="width:' + share + '%;background:' + cc.color + '"></i></div>' +
            '<div class="cshare">' + share + '% من المصاريف</div>' +
            '</div>';
        }).join('') +
        '</div>' +
        '</section>';

      html += '<section class="sec">' +
        '<div class="sec-head"><h2>الادخار</h2>' +
          (c.goal ? '<span class="hint">هدفك ' + egp(c.goal) + '</span>' : '') + '</div>' +
        (c.goal
          ? '<div class="card saving">' +
              '<div class="top"><span>' + (c.saved >= 0 ? 'ادخرت' : 'زيادة صرف') + ' <span class="nums">' + egp(Math.abs(c.saved)) + '</span></span>' +
                '<span class="goal">من ' + egp(c.goal) + '</span></div>' +
              '<div class="track' + (c.pct >= 100 ? ' full' : '') + '"><i style="width:' + c.pct.toFixed(1) + '%"></i></div>' +
              '<div class="foot"><span>' + (c.diff >= 0 ? 'عدّيت هدفك بـ ' + egp(c.diff) : 'فاضل ' + egp(-c.diff) + ' توصل لهدفك') + '</span>' +
                '<span class="pct">' + Math.round(c.pct) + '%</span></div>' +
            '</div>'
          : '<div class="empty"><span class="big">مفيش هدف ادخار للشهر ده</span>' +
              '<button class="linkbtn" data-act="edit-setup">حدّد عايز تدخر كام</button></div>') +
        '</section>';
    }

    /* اليوميات */
    var rows = [];
    if (m) {
      m.expenses.forEach(function (e) {
        rows.push({ kind: 'expense', id: e.id, date: e.date, desc: e.desc, cat: e.cat, amount: e.amount });
      });
      m.incomes.forEach(function (e) {
        rows.push({ kind: 'income', id: e.id, date: e.date, desc: e.desc, cat: null, amount: e.amount });
      });
      rows.sort(function (a, b) {
        if (a.date === b.date) return String(b.id) < String(a.id) ? -1 : 1;
        return a.date < b.date ? 1 : -1;
      });
    }

    html += '<section class="sec">' +
      '<div class="sec-head"><h2>مصاريف الشهر</h2>' +
        '<span class="hint">' + (rows.length ? rows.length + ' حركة' : '') + '</span></div>' +
      (rows.length
        ? '<ul class="journal">' + rows.map(function (r) {
            var cc = r.cat ? cat(r.cat) : null;
            return '<li><button class="entry ' + r.kind + '" data-act="open-entry" data-kind="' + r.kind + '" data-id="' + esc(r.id) + '">' +
              '<span class="day"><b>' + dayOf(r.date) + '</b></span>' +
              '<span class="what">' +
                '<span class="t' + (r.desc ? '' : ' empty') + '">' + (r.desc ? esc(r.desc) : (r.kind === 'income' ? 'دخل' : 'مصروف')) + '</span>' +
                '<span class="c">' + (cc ? '<span class="dot" style="background:' + cc.color + '"></span>' + cc.name : 'دخل') + '</span>' +
              '</span>' +
              '<span class="amt">' + num(r.amount) + '</span>' +
            '</button></li>';
          }).join('') + '</ul>'
        : '<div class="empty"><span class="big">لسه مفيش حاجة متسجلة</span>' +
            'اضغط «سجّل» تحت واكتب أول مصروف أو دخل الشهر ده.</div>') +
      '</section>';

    return html;
  }

  /* ---------- شاشة التسجيل ---------- */
  function addView() {
    var editing = state.edit;
    var rec = null;
    if (editing) {
      var em = getMonth(state.viewKey);
      if (em) {
        var list = editing.kind === 'income' ? em.incomes : em.expenses;
        for (var i = 0; i < list.length; i++) if (list[i].id === editing.id) rec = list[i];
      }
      if (!rec) { state.edit = null; editing = null; }
      else { state.addKind = editing.kind; if (rec.cat) state.addCat = cat(rec.cat).id; }
    }

    var kind = state.addKind;
    var defaultDate = rec ? rec.date
      : (state.viewKey === currentKey() ? todayISO()
        : (state.viewKey < currentKey() ? lastDayOf(state.viewKey) : firstDayOf(state.viewKey)));
    var amountVal = rec ? num(rec.amount) : '';

    var html = '<form data-form="entry" novalidate>' +
      '<div class="segment" role="group" aria-label="نوع الحركة">' +
        '<button type="button" data-act="set-kind" data-kind="expense" aria-pressed="' + (kind === 'expense') + '">مصروف</button>' +
        '<button type="button" data-act="set-kind" data-kind="income" aria-pressed="' + (kind === 'income') + '">دخل</button>' +
      '</div>' +

      '<div class="field">' +
        '<label for="f-amount">' + (kind === 'income' ? 'جالك كام؟' : 'صرفت كام؟') + '</label>' +
        '<div class="amount-wrap">' +
          '<input class="amount-input" id="f-amount" name="amount" type="text" inputmode="decimal" ' +
            'value="' + esc(amountVal) + '" placeholder="0" size="9" autocomplete="off" enterkeyhint="done">' +
          '<span class="cur">ج.م</span>' +
        '</div>' +
      '</div>' +

      (kind === 'expense'
        ? '<div class="field">' +
            '<label>راح فين؟</label>' +
            '<div class="pick" role="group" aria-label="الخانة">' +
            CATS.map(function (cc) {
              return '<button type="button" data-act="set-cat" data-cat="' + cc.id + '" ' +
                'aria-pressed="' + (state.addCat === cc.id) + '" style="color:' + cc.color + '">' +
                '<span class="pn"><span class="dot" style="background:' + cc.color + '"></span>' + cc.name + '</span>' +
                '<span class="ps">' + cc.sub + '</span>' +
                '</button>';
            }).join('') +
            '</div>' +
          '</div>'
        : '') +

      '<div class="field">' +
        '<label for="f-desc">' + (kind === 'income' ? 'الدخل ده إيه؟ (اختياري)' : 'اكتب حاجة صغيرة (اختياري)') + '</label>' +
        '<input class="inp" id="f-desc" name="desc" type="text" maxlength="80" ' +
          'value="' + esc(rec ? rec.desc || '' : '') + '" ' +
          'placeholder="' + (kind === 'income' ? 'مثلًا: المرتب، شغل إضافي' : 'مثلًا: عيش وجبنة') + '">' +
      '</div>' +

      '<div class="field">' +
        '<label for="f-date">التاريخ</label>' +
        '<input class="inp" id="f-date" name="date" type="date" value="' + esc(defaultDate) + '">' +
      '</div>' +

      '<div class="formfoot">' +
        '<button class="btn" type="submit">' + (rec ? 'حفظ التعديل' : 'احفظ') + '</button>' +
        (rec ? '<button class="btn del" type="button" data-act="del-entry">امسح</button>' : '') +
      '</div>' +
      (rec ? '<div style="margin-top:10px"><button class="linkbtn" type="button" data-act="cancel-edit">إلغاء التعديل</button></div>' : '') +
      '</form>';

    return html;
  }

  /* ---------- شاشة المراجعة ---------- */
  function reviewView() {
    var key = state.reviewKey;
    var m = getMonth(key);
    var c = calc(m);
    var keys = monthsWithData();
    if (keys.indexOf(currentKey()) === -1) keys.unshift(currentKey());
    if (key !== currentKey() && keys.indexOf(key) === -1) keys.unshift(key);

    var html = '';
    if (keys.length > 1) {
      html += '<div class="field" style="margin-bottom:6px">' +
        '<label for="f-rkey">الشهر اللي بتراجعه</label>' +
        '<select class="inp" id="f-rkey" data-act="pick-review-month">' +
        keys.map(function (k) {
          return '<option value="' + k + '"' + (k === key ? ' selected' : '') + '>' + monthLabel(k) + '</option>';
        }).join('') +
        '</select></div>';
    }

    if (!m || (!c.hasStart && !m.expenses.length && !m.incomes.length)) {
      return html + '<div class="empty" style="margin-top:14px"><span class="big">مفيش حاجة نراجعها في ' + monthLabel(key) + '</span>' +
        'ابدأ الشهر من تاب «الشهر» الأول، وبعد ما تصرف وتسجّل، تعال هنا.</div>';
    }

    var reviewed = !!(m.review && m.review.at);

    html += '<p class="eyebrow">مراجعة آخر الشهر · ' + monthLabel(key) + '</p>' +
      '<div class="card summary">' +
        '<div class="lines">' +
          '<div class="sline"><span class="k">معايا أول الشهر</span><span class="v">' + egp(c.start) + '</span></div>' +
          '<div class="sline"><span class="k">الدخل</span><span class="v">' + egp(c.income) + '</span></div>' +
          '<div class="sline"><span class="k">المصاريف</span><span class="v">' + egp(c.spent) + '</span></div>' +
          '<div class="sline"><span class="k">اللي فضل</span><span class="v ' + (c.remaining < 0 ? 'minus' : '') + '">' + egp(c.remaining) + '</span></div>' +
          '<div class="sline"><span class="k">هدف الادخار</span><span class="v">' + (c.goal ? egp(c.goal) : 'مش محدد') + '</span></div>' +
        '</div>' +
      '</div>' +

      '<section class="sec">' +
        '<div class="sec-head"><h2>الفلوس راحت فين</h2></div>' +
        '<div class="breakdown">' +
        CATS.map(function (cc) {
          var v = c.byCat[cc.id] || 0;
          var share = c.spent > 0 ? (v / c.spent) * 100 : 0;
          return '<div class="brow">' +
            '<span class="nm"><span class="dot" style="background:' + cc.color + '"></span>' + cc.name + '</span>' +
            '<span class="b"><i style="width:' + share.toFixed(1) + '%;background:' + cc.color + '"></i></span>' +
            '<span class="vl">' + num(v) + '</span>' +
          '</div>';
        }).join('') +
        '</div>' +
      '</section>' +

      '<div class="verdict">' +
        (c.goal
          ? (c.diff >= 0
              ? 'ادخرت <b>' + egp(c.saved) + '</b> وعدّيت هدفك بـ <b>' + egp(c.diff) + '</b>. شوف إيه اللي ساعدك وكمّل عليه.'
              : 'ادخرت <b>' + egp(Math.max(0, c.saved)) + '</b> من هدف <b>' + egp(c.goal) + '</b>، فاضل <b>' + egp(-c.diff) + '</b>.')
          : 'مفيش هدف ادخار محدد للشهر ده، فالباقي هو <b>' + egp(c.remaining) + '</b>.') +
      '</div>' +

      '<form data-form="review" novalidate style="margin-top:18px">' +
        '<div class="field">' +
          '<label for="f-saved">اللي حطيته في المدخرات فعلًا</label>' +
          '<input class="inp num" id="f-saved" name="saved" type="text" inputmode="decimal" ' +
            'value="' + esc(num(typeof m.review.saved === 'number' ? m.review.saved : c.remaining)) + '">' +
        '</div>' +

        '<p class="q">ليه مش أكتر؟</p>' +
        '<p class="qsub">اكتب لنفسك بصراحة، من غير ما تجمّل. ده اللي هيفرق الشهر الجاي.</p>' +
        '<textarea class="inp" id="f-why" name="why" rows="4" maxlength="600" ' +
          'placeholder="مثلًا: الخروجات كانت أكتر من اللازم، وفي حاجات اشتريتها وأنا مش محتاجها…">' + esc(m.review.why) + '</textarea>' +

        '<p class="q" style="font-size:18px; margin-top:18px">حاجة واحدة تعملها الشهر الجاي</p>' +
        '<input class="inp" id="f-plan" name="plan" type="text" maxlength="120" ' +
          'value="' + esc(m.review.plan) + '" placeholder="حاجة صغيرة وقابلة للتنفيذ">' +

        '<div style="margin-top:16px"><button class="btn block" type="submit">احفظ المراجعة</button></div>' +
        (reviewed
          ? '<div style="margin-top:12px; text-align:center"><span class="saved-flag">✓ محفوظة · ' + esc(m.review.at) + '</span></div>'
          : '') +
      '</form>' +

      '<p class="about">' +
        (reviewed
          ? 'تقدر ترجع تعدّل المراجعة في أي وقت.'
          : 'المراجعة بتتحفظ مع الشهر، وتفضل موجودة في سجل الشهور.') +
      '</p>';

    return html;
  }

  /* ---------- شاشة الشهور ---------- */
  function historyView() {
    var keys = monthsWithData();
    var html = '<p class="eyebrow">سجل الشهور</p>' +
      '<div class="sec-head" style="margin-top:0"><h2>الشهور اللي فاتت</h2>' +
        '<span class="hint">' + (keys.length ? keys.length + ' شهر' : '') + '</span></div>';

    if (!keys.length) {
      html += '<div class="empty"><span class="big">لسه مفيش شهور</span>أول ما تسجّل مصروف، الشهر هيظهر هنا.</div>';
    } else {
      html += '<div class="hist">' + keys.map(function (k) {
        var m = db.months[k];
        var c = calc(m);
        var p = partsOf(k);
        var reviewed = !!(m.review && m.review.at);
        return '<button class="hcard" data-act="open-review" data-key="' + k + '">' +
          '<div class="r1">' +
            '<span class="m">' + MONTHS[p.m] + '<span class="yr">' + p.y + '</span></span>' +
            '<span class="s ' + (c.remaining >= 0 ? 'pos' : 'neg') + '">' + (c.remaining >= 0 ? 'فضل ' : 'زيادة ') + num(Math.abs(c.remaining)) + '</span>' +
          '</div>' +
          '<div class="r2">' +
            '<span>مصاريف <span class="num">' + num(c.spent) + '</span></span>' +
            '<span>ادخرت <span class="num">' + num(Math.max(0, c.saved)) + '</span>' + (c.goal ? ' من <span class="num">' + num(c.goal) + '</span>' : '') + '</span>' +
          '</div>' +
          '<div class="mini"><i style="width:' + (c.goal ? c.pct.toFixed(1) : 0) + '%"></i></div>' +
          '<div class="flags">' +
            '<span class="tag' + (reviewed ? ' ok' : '') + '">' + (reviewed ? '✓ اتراجع' : 'لسه ما اتراجعش') + '</span>' +
            (m.expenses.length ? '<span class="tag">' + m.expenses.length + ' مصروف</span>' : '') +
            (m.review && m.review.why ? '<span class="tag">فيه كلام مكتوب</span>' : '') +
          '</div>' +
        '</button>';
      }).join('') + '</div>';
    }

    html += '<section class="sec backup">' +
      '<div class="sec-head"><h2>نسخة احتياطية</h2></div>' +
      '<div class="card">' +
        '<p style="margin:0; font-size:13px; color:var(--ink-soft)">بياناتك على الجهاز ده بس. خد نسخة كل فترة، لو غيّرت الموبايل أو مسحت بيانات المتصفح.</p>' +
        '<div class="btns">' +
          (installEvent ? '<button class="btn accent" data-act="install">ثبّت على الشاشة الرئيسية</button>' : '') +
          '<button class="btn ghost" data-act="export">خد نسخة احتياطية (ملف)</button>' +
          '<button class="btn ghost" data-act="import">رجّع من نسخة</button>' +
        '</div>' +
        '<p class="note">الملف بيطلع بصيغة JSON فيها كل الشهور والمراجعات.<br>' +
          'لو مش لاقي زرار التثبيت: من قائمة المتصفح (⋮) أو زرار المشاركة، اختار «إضافة إلى الشاشة الرئيسية». بعدها بيفتح أوفلاين من غير نت.</p>' +
      '</div>' +
      '</section>' +

      '<p class="about"><b>كاكيبو</b> طريقة يابانية قديمة: دفتر، أربع خانات، ومصاريفك مكتوبة بإيدك. آخر الشهر تسأل نفسك سؤال واحد: ليه مش أكتر؟</p>';

    return html;
  }

  /* ---------- الرسم ---------- */
  function render() {
    renderHead();
    renderTabs();
    var html = '';
    if (state.view === 'month') html = monthView();
    else if (state.view === 'add') html = addView();
    else if (state.view === 'review') html = reviewView();
    else html = historyView();
    viewEl.innerHTML = html;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ---------- أفعال ---------- */
  function findEntry(kind, id, key) {
    var m = getMonth(key);
    if (!m) return null;
    var list = kind === 'income' ? m.incomes : m.expenses;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function go(view) {
    if (view === 'add' && state.view !== 'add') {
      state.edit = null;
      state.addKind = 'expense';
      state.addCat = 'needs';
    }
    state.view = view;
    render();
    viewEl.focus({ preventScroll: true });
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act;

    if (act === 'nav') { go(el.dataset.view); return; }

    if (act === 'shift-month') {
      state.viewKey = shiftMonth(state.viewKey, parseInt(el.dataset.delta, 10));
      state.edit = null;
      if (state.view === 'add') state.view = 'month';
      render();
      return;
    }

    if (act === 'edit-setup') {
      state.editingSetup = true;
      render();
      var inp = viewEl.querySelector('form[data-form="setup"] input[name="startCash"]');
      if (inp) { inp.focus(); inp.select(); }
      return;
    }

    if (act === 'cancel-setup') {
      state.editingSetup = false;
      render();
      return;
    }

    if (act === 'set-kind') {
      state.addKind = el.dataset.kind;
      render();
      return;
    }

    if (act === 'set-cat') {
      state.addCat = el.dataset.cat;
      render();
      return;
    }

    if (act === 'open-entry') {
      state.edit = { kind: el.dataset.kind, id: el.dataset.id };
      state.viewKey = state.viewKey;
      state.view = 'add';
      render();
      return;
    }

    if (act === 'cancel-edit') {
      state.edit = null;
      state.view = 'month';
      render();
      return;
    }

    if (act === 'del-entry') {
      if (!state.edit) return;
      var kind = state.edit.kind, id = state.edit.id;
      if (!window.confirm('هتمسح الحركة دي من الشهر. متأكد؟')) return;
      var mm = getMonth(state.viewKey);
      if (mm) {
        if (kind === 'income') mm.incomes = mm.incomes.filter(function (x) { return x.id !== id; });
        else mm.expenses = mm.expenses.filter(function (x) { return x.id !== id; });
        save();
      }
      state.edit = null;
      state.view = 'month';
      toast('اتمسحت');
      render();
      return;
    }

    if (act === 'open-review') {
      state.reviewKey = el.dataset.key;
      state.view = 'review';
      render();
      return;
    }

    if (act === 'install') {
      if (installEvent) {
        installEvent.prompt();
        installEvent = null;
        render();
      }
      return;
    }

    if (act === 'export') { exportBackup(); return; }
    if (act === 'import') { pickBackup(); return; }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el && el.dataset && el.dataset.act === 'pick-review-month') {
      state.reviewKey = el.value;
      render();
    }
  });

  document.addEventListener('submit', function (ev) {
    var form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    var which = form.dataset.form;

    if (which === 'setup') {
      var m = ensureMonth(state.viewKey);
      var startRaw = form.querySelector('input[name="startCash"]').value;
      var goalRaw = form.querySelector('input[name="goal"]').value;
      m.startCash = parseAmount(startRaw);
      m.goal = parseAmount(goalRaw);
      if (m.goal < 0) m.goal = 0;
      if (!m.created) m.created = Date.now();
      save();
      toast('تمام، اتحفظ');
      state.editingSetup = false;
      state.view = 'month';
      render();
      return;
    }

    if (which === 'entry') {
      var amount = parseAmount(form.querySelector('#f-amount').value);
      if (!(amount > 0)) {
        toast('اكتب المبلغ الأول');
        form.querySelector('#f-amount').focus();
        return;
      }
      var dateVal = form.querySelector('#f-date').value || todayISO();
      var desc = (form.querySelector('#f-desc').value || '').trim().slice(0, 80);
      var key = monthOf(dateVal);
      var target = ensureMonth(key);
      var isIncome = state.addKind === 'income';

      if (state.edit) {
        var oldKey = state.viewKey;
        var om = getMonth(oldKey);
        var oldList = state.edit.kind === 'income' ? (om ? om.incomes : []) : (om ? om.expenses : []);
        var rec = null, idx = -1;
        for (var i = 0; i < oldList.length; i++) if (oldList[i].id === state.edit.id) { rec = oldList[i]; idx = i; }
        if (rec) {
          var moved = monthOf(rec.date) !== key || (state.edit.kind === 'income') !== isIncome;
          rec.amount = amount;
          rec.desc = desc;
          rec.date = dateVal;
          if (!isIncome) rec.cat = state.addCat;
          else delete rec.cat;
          if (moved) {
            oldList.splice(idx, 1);
            if (isIncome) target.incomes.push(rec); else target.expenses.push(rec);
          }
          save();
          toast('اتعدلت');
        }
      } else {
        var entry = { id: uid(), amount: amount, desc: desc, date: dateVal };
        if (isIncome) target.incomes.push(entry);
        else { entry.cat = state.addCat; target.expenses.push(entry); }
        save();
        toast(isIncome ? 'الدخل اتسجل' : 'المصروف اتسجل');
      }
      state.edit = null;
      state.viewKey = key;
      state.view = 'month';
      render();
      return;
    }

    if (which === 'review') {
      var m2 = ensureMonth(state.reviewKey);
      var savedVal = parseAmount(form.querySelector('#f-saved').value);
      m2.review.saved = savedVal;
      m2.review.why = (form.querySelector('#f-why').value || '').trim();
      m2.review.plan = (form.querySelector('#f-plan').value || '').trim();
      m2.review.at = todayISO();
      save();
      toast('المراجعة اتحفظت');
      render();
      return;
    }
  });

  /* ---------- نسخة احتياطية ---------- */
  function exportBackup() {
    var payload = JSON.stringify({ app: 'kakeibo', version: 1, exportedAt: new Date().toISOString(), months: db.months }, null, 2);
    var blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'kakeibo-' + todayISO() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    toast('النسخة نزلت');
  }

  function pickBackup() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var data;
        try { data = JSON.parse(String(reader.result)); } catch (e) { toast('الملف مش مقروء'); return; }
        if (!data || typeof data !== 'object' || !data.months || typeof data.months !== 'object') {
          toast('الملف ده مش نسخة كاكيبو');
          return;
        }
        var count = Object.keys(data.months).length;
        if (!count) { toast('النسخة فاضية'); return; }
        if (!window.confirm('هيتم استبدال كل اللي على الجهاز بـ ' + count + ' شهر من النسخة. تمام؟')) return;
        try {
          localStorage.setItem(STORE, JSON.stringify({ version: 1, months: data.months }));
        } catch (e) {
          toast('مش عارف أكتب على الجهاز');
          return;
        }
        db = load();
        state.viewKey = currentKey();
        state.reviewKey = currentKey();
        state.view = 'month';
        toast('رجعت من النسخة');
        render();
      };
      reader.onerror = function () { toast('مش عارف أقرأ الملف'); };
      reader.readAsText(file);
    });
    input.click();
  }

  /* ---------- تشغيل ---------- */
  render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* أوفلاين من غير sw كمان شغال */ });
    });
  }

  // لو الشهر اتغيّر والتطبيق فاتح على الشهر الحالي، حدّث الهيدر
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.view === 'month' && state.viewKey === currentKey()) render();
  });
})();
