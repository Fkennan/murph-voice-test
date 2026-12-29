/* Connects this page to its owner's own planner. Nothing private is in this file: the address and key come from a private
   link opened on the owner's phone, and they stay in that phone's browser. */
(() => {
  const LS = {
    get: (k) => {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    },
    del: (k) => {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    },
  };
  const ok = (v) => v && v.p === 1 && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v.u) && /^\w{30,80}$/.test(v.k);
  const read = (h) => {
    try {
      const v = JSON.parse(atob(h.replace(/-/g, '+').replace(/_/g, '/')));
      return ok(v) ? v : null;
    } catch (e) {
      return null;
    }
  };
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches,
    ios = /iPhone|iPad|iPod/.test(navigator.userAgent),
    front = !!document.currentScript.dataset.front;
  let link = null,
    fresh = false;
  const sum = (s) => {
    let n = 7;
    for (const c of s) n = (n * 33 + c.charCodeAt(0)) | 0;
    return String(n);
  };
  const FIND = 'To get a new one, open the planner on a phone where it works, then Setup, Your private link, Copy it.';
  const save = (v) => {
    link = v;
    LS.set('plannerLink', JSON.stringify(v));
  };
  try {
    const v = JSON.parse(LS.get('plannerLink') || 'null');
    if (ok(v)) link = v;
  } catch (e) {}
  const h = location.hash.slice(1);
  if (h.length > 40) {
    /* Disconnected on purpose: the home screen app still opens with its old link in the address, so that one is not taken again. */
    const v = installed && LS.get('plannerOff') === sum(h) ? null : read(h);
    if (v) LS.del('plannerOff');
    if (v && (LS.get('plannerHash') !== h || !link)) {
      fresh = !link || link.k !== v.k || link.u !== v.u;
      if (fresh) LS.del('plannerState');
      save(v);
      LS.set('plannerHash', h);
    }
    /* An iPhone home screen app starts with empty storage, so in Safari the link stays in the address until the app is added. */
    if (!ios || installed) history.replaceState(null, '', location.pathname + location.search);
  }
  const Q = new URLSearchParams(location.search),
    la = parseFloat(Q.get('lat')),
    lo = parseFloat(Q.get('lon'));
  window.OPENV = /^[a-z]{2,12}$/.test(Q.get('view') || '') ? Q.get('view') : null;
  window.SAFE = Q.has('safe');
  window.LOC = Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? { lat: la, lon: lo } : null;
  window.BOOT = null;
  if (link)
    try {
      const c = JSON.parse(LS.get('plannerState') || 'null');
      if (c && c.items && c.done) window.BOOT = c;
    } catch (e) {}
  /* The last state from the server, kept as text per part with the server's fingerprint of each, so it only has to send parts that changed. */
  let base = null;
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return String(h);
  };
  const cut = (n, h) => {
    const t = {};
    for (const k in n) if (n[k] !== undefined) t[k] = JSON.stringify(n[k]);
    return { t, h: h || {}, at: n.at || 0 };
  };
  const text = (b) =>
    '{' +
    Object.keys(b.t)
      .map((k) => JSON.stringify(k) + ':' + b.t[k])
      .join(',') +
    '}';
  const old = (at) => !!base && !!at && at < base.at && base.at - at < 6e5;
  function hold(b) {
    if (old(b.at)) return;
    base = b;
    LS.del('plannerHash2');
    LS.set('plannerState', text(b));
    LS.set('plannerHash2', JSON.stringify({ at: b.at, h: b.h }));
    LS.set('plannerAt', String(Date.now()));
  }
  if (window.BOOT) {
    let h = null;
    try {
      h = JSON.parse(LS.get('plannerHash2') || 'null');
    } catch (e) {}
    base = cut(window.BOOT, h && h.at === window.BOOT.at ? h.h : null);
  }
  const keep = (v) => {
    let n = v;
    try {
      if (typeof v === 'string') {
        if (v[0] !== '{') return;
        n = JSON.parse(v);
      }
    } catch (e) {
      return;
    }
    if (n && n.state) n = n.state;
    if (n && n.items && n.done && n.plan) hold(cut(n));
  };
  /* puts the changed parts on top of what was held when the question was asked; null when the result does not add up */
  function merge(d, was) {
    const t = Object.assign({}, was.t),
      h = Object.assign({}, was.h);
    for (const k in d.parts) {
      t[k] = JSON.stringify(d.parts[k]);
      h[k] = d.hash[k];
    }
    for (const k of Object.keys(t))
      if (!h[k] || (d.gone || []).includes(k)) {
        delete t[k];
        delete h[k];
      }
    return hash(
      Object.keys(t)
        .sort()
        .map((k) => k + ':' + h[k])
        .join(),
    ) === d.all &&
      t.items &&
      t.done &&
      t.plan
      ? { t, h, at: +t.at || 0 }
      : null;
  }
  const fail = (m, o) => Object.assign(Error(m), o);
  async function post(body, ms) {
    if (!link) throw fail('This phone is not connected yet.', { again: 1 });
    const c = new AbortController(),
      w = setTimeout(() => c.abort(), ms || 15e4);
    let r, t;
    try {
      r = await fetch(link.u, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign(body, { key: link.k })),
        signal: c.signal,
      });
      t = await r.text();
    } catch (e) {
      throw fail(c.signal.aborted ? 'Your planner took too long to answer. Try again.' : 'Could not reach your planner. Check your internet and try again.', {
        net: 1,
        again: 1,
      });
    } finally {
      clearTimeout(w);
    }
    let j;
    try {
      j = JSON.parse(t);
    } catch (e) {
      throw fail('Your planner did not answer. Try again in a minute.', { again: 1 });
    }
    if (j.off) {
      LS.del('plannerLink');
      LS.del('plannerState');
      link = null;
      panel(
        fresh
          ? 'That link is old or not complete, so it can’t open your planner. ' + FIND
          : 'Your private link was changed, so this phone was disconnected. ' + FIND,
      );
      throw fail(j.error, { again: 1 });
    }
    if (j.error) throw fail(j.error, { again: j.again });
    return j;
  }
  /* asks, and gives back the new state as text (the planner sends only the parts that changed). ms is how long to wait;
     skip says whether the answer is already too old to keep. */
  async function ask(body, ms, skip) {
    const was = base || { t: {}, h: {} },
      j = await post(Object.assign(body, { have: was.h }), ms),
      late = () => !!skip && skip();
    let v = j.v,
      b = null;
    if (v && v.diff) {
      b = merge(v, was);
      if (!b) {
        const none = { t: {}, h: {} };
        v = (await post({ app: 'getState', args: [], have: {} }, 2e4)).v;
        b = v && v.diff && merge(v, none);
        if (!b) throw fail('Your planner did not answer. Try again in a minute.', { again: 1 });
      }
      if (!late()) hold(b);
    } else if (!late()) keep(v);
    return { state: b ? text(b) : v, said: j.said };
  }
  /* o: id and ago mark a change (safe to send twice) */
  const call = (fn, args, o) => {
    const { id, ago, ms, skip } = o || {};
    return ask({ app: fn, args, id, ago }, ms || (fn === 'getState' ? 2e4 : 0), skip).then((r) => r.state);
  };
  /* several changes in one go; said has 1 or what went wrong for each one that was tried */
  const many = (ops, ms) =>
    ask({ app: 'many', ops }, ms).then((r) => ({ state: r.state, said: r.said.map((x) => (x === 1 ? 1 : fail(x.error, { again: x.again }))) }));
  window.Planner = {
    /* the address in the "Hey Murph" shortcut; what he says goes on the end */
    hey: (k) => link.u + '?talk=1&key=' + k + '&cmd=',
    link: () =>
      link
        ? location.origin +
          location.pathname +
          '#' +
          btoa(JSON.stringify({ u: link.u, k: link.k, p: 1 }))
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '')
        : '',
    /* takes the link and everything saved off this phone */
    forget: () => {
      const h = LS.get('plannerHash');
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch (e) {}
      if (h) LS.set('plannerOff', sum(h));
      link = null;
      window.BOOT = null;
      history.replaceState(null, '', location.pathname);
      location.reload();
    },
    post,
    call,
    many,
    on: () => !!link,
    base: () => (base ? text(base) : ''),
    at: () => +LS.get('plannerAt') || 0,
    /* changes waiting to be sent; they outlive closing the app */
    box: (q) => {
      if (q) {
        try {
          localStorage.setItem('plannerBox', JSON.stringify(q));
        } catch (e) {
          LS.del('plannerHash2');
          LS.del('plannerState');
          LS.set('plannerBox', JSON.stringify(q));
        }
        return q;
      }
      try {
        const v = JSON.parse(LS.get('plannerBox') || '[]');
        return Array.isArray(v) ? v.filter((x) => x && x.id && x.fn && Array.isArray(x.a)) : [];
      } catch (e) {
        return [];
      }
    },
  };
  /* The screens were written for Google's own page, so this answers the same calls. */
  window.google = {
    script: {
      run: {
        withSuccessHandler: (yes) => ({
          withFailureHandler: (no) =>
            new Proxy(
              {},
              {
                get:
                  (_, fn) =>
                  (...args) => {
                    call(fn, args).then(yes, no);
                  },
              },
            ),
        }),
      },
    },
  };

  let box;
  const CSS =
    'position:fixed;inset:0;z-index:99999;background:linear-gradient(#0e1d42,#23365f 62%,#14233c);color:#fff;font:17px/1.45 Figtree,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:flex-end;padding:28px 24px max(34px,env(safe-area-inset-bottom));';
  const BTN =
    'display:block;width:100%;min-height:56px;border:0;border-radius:28px;background:#fff;color:#14233c;font:600 16px Figtree,system-ui,sans-serif;margin-top:14px;cursor:pointer;text-align:center';
  function show(title, html) {
    if (box) box.remove();
    box = document.createElement('div');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', title);
    box.style.cssText = CSS;
    box.innerHTML = `<div style="width:100%;max-width:440px;margin:0 auto"><h1 style="font:300 38px/1.1 Newsreader,Georgia,serif;letter-spacing:-.02em;margin:0 0 12px">${title}</h1>${html}</div>`;
    const put = () => document.body.appendChild(box);
    document.body ? put() : addEventListener('DOMContentLoaded', put);
    return box;
  }
  function panel(why) {
    const b = show(
      'Connect your planner',
      `<p style="margin:0 0 18px;color:#d3dcf0">${why || 'This page shows nothing until you open your private link.'} You can also paste the link here.</p><input id="pl" aria-label="Private link" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your link" style="width:100%;box-sizing:border-box;height:56px;border:0;border-radius:28px;padding:0 22px;background:#ffffff24;color:#fff;font:400 17px system-ui"><p id="pe" role="alert" style="min-height:22px;margin:8px 0 0;font-size:15px"></p><button id="pb" style="${BTN};margin-top:4px">Connect</button>`,
    );
    b.querySelector('#pb').onclick = () => {
      const x = b.querySelector('#pl').value.trim(),
        v = read(x.slice(x.indexOf('#') + 1));
      if (v) attempt(b, v);
      else if (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec\?connect=/.test(x)) location.href = x;
      else b.querySelector('#pe').textContent = 'That isn’t a planner link. Copy the whole link and try again.';
    };
  }
  /* a pasted link is tried before it is kept, so a wrong one says so right here */
  async function attempt(b, v) {
    const e = b.querySelector('#pe'),
      q = b.querySelector('#pb');
    q.disabled = true;
    q.textContent = 'Checking';
    e.textContent = '';
    let j = null;
    try {
      const r = await fetch(v.u, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ app: 'getState', args: [], key: v.k }),
      });
      j = JSON.parse(await r.text());
    } catch (x) {}
    if (j && !j.off) {
      LS.del('plannerOff');
      LS.del('plannerState');
      save(v);
      return location.reload();
    }
    q.disabled = false;
    q.textContent = 'Connect';
    e.textContent = j
      ? 'That link is old or not complete. ' + FIND
      : 'Couldn’t reach your planner with that link. Check your internet and that you copied all of it.';
  }
  function hint() {
    const b = show(
      'Connected',
      '<p style="margin:0 0 6px;color:#d3dcf0">To get the app on your home screen:</p><ol style="margin:0;padding-left:22px;color:#fff"><li>Tap the Share button in Safari.</li><li>Tap Add to Home Screen, then Add.</li><li>Delete the old planner icon.</li></ol>' +
        `<button id="pb" style="${BTN};margin-top:24px">Use it here for now</button>`,
    );
    b.querySelector('#pb').onclick = () => {
      LS.set('plannerHint', '1');
      if (window.BOOT) {
        b.remove();
        box = null;
      } else first();
    };
  }
  function first() {
    const p = '<p style="margin:0;color:#d3dcf0"></p>',
      b = `<button style="${BTN}">Try again</button>`;
    let n = 0;
    const say = (t, m, btn) => {
      const x = show(t, p + (btn ? b : ''));
      x.querySelector('p').textContent = m;
      if (btn) x.querySelector('button').onclick = go;
    };
    function go() {
      const me = ++n;
      say('Loading your day', 'This takes a few seconds the first time. After that it opens right away.');
      const slow = setTimeout(() => {
        if (me === n) say('Still loading', 'This is taking longer than usual. It may be your signal.', 1);
      }, 8e3);
      call('getState', [], { ms: 6e4 }).then(
        () => {
          n = -1;
          if (LS.get('plannerState')) location.reload();
          else {
            box.remove();
            box = null;
          }
        },
        (e) => {
          clearTimeout(slow);
          if (me === n && link) {
            n++;
            say('Loading didn’t work', e.message, 1);
          }
        },
      );
    }
    go();
  }
  /* the saved copy of the app itself (sw.js); opening with ?safe throws it away */
  const helper = front && navigator.serviceWorker;
  if (helper && window.SAFE) {
    helper
      .getRegistrations()
      .then((L) => L.forEach((r) => r.unregister()))
      .catch(() => {});
    if (window.caches)
      caches
        .keys()
        .then((L) => L.filter((k) => /^planner-/.test(k)).forEach((k) => caches.delete(k)))
        .catch(() => {});
  } else if (helper) {
    /* some browsers refuse the first time (busy, no signal, blocked): it asks again a little later and whenever the signal is
       back, and the app works without it */
    const keepCopy = (again) => helper.register('sw.js', { updateViaCache: 'none' }).catch(() => again && setTimeout(keepCopy, 15e3));
    addEventListener('load', () => keepCopy(true));
    addEventListener('online', () => helper.controller || keepCopy());
    helper.addEventListener('message', (e) => {
      if (e.data === 'newer') window.NEWER = true;
    });
  }
  if (!link) panel();
  else if (front && ios && !installed && !LS.get('plannerHint')) hint();
  else if (front && !window.BOOT) first();
})();
