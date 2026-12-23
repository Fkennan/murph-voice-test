/* Connects this page to its owner's own planner. Nothing private is in this file: the address and key come from a private
   link opened on the owner's phone, and they stay in that phone's browser. */
(() => {
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } }, del: k => { try { localStorage.removeItem(k); } catch (e) { } } };
  const ok = v => v && v.p === 1 && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v.u) && /^\w{30,80}$/.test(v.k);
  const read = h => { try { const v = JSON.parse(atob(h.replace(/-/g, '+').replace(/_/g, '/'))); return ok(v) ? v : null; } catch (e) { return null; } };
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, ios = /iPhone|iPad|iPod/.test(navigator.userAgent), front = !!document.currentScript.dataset.front;
  let link = null, fresh = false;
  const save = v => { link = v; LS.set('plannerLink', JSON.stringify(v)); };
  try { const v = JSON.parse(LS.get('plannerLink') || 'null'); if (ok(v)) link = v; } catch (e) { }
  const h = location.hash.slice(1);
  if (h.length > 40) {
    const v = read(h); if (v && (LS.get('plannerHash') !== h || !link)) { fresh = !link || link.k !== v.k || link.u !== v.u; if (fresh) LS.del('plannerState'); save(v); LS.set('plannerHash', h); }
    /* An iPhone home screen app starts with empty storage, so in Safari the link stays in the address until the app is added. */
    if (!ios || installed) history.replaceState(null, '', location.pathname + location.search);
  }
  const Q = new URLSearchParams(location.search), la = parseFloat(Q.get('lat')), lo = parseFloat(Q.get('lon'));
  window.OPENV = /^[a-z]{2,12}$/.test(Q.get('view') || '') ? Q.get('view') : null; window.SAFE = Q.has('safe');
  window.LOC = Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? { lat: la, lon: lo } : null; window.BOOT = null;
  if (link) try { const c = JSON.parse(LS.get('plannerState') || 'null'); if (c && c.items && c.done) window.BOOT = c; } catch (e) { }
  const keep = v => { let n = v; try { if (typeof v === 'string') { if (v[0] !== '{') return; n = JSON.parse(v); } } catch (e) { return; } if (n && n.state) n = n.state; if (n && n.items && n.done && n.plan) LS.set('plannerState', JSON.stringify(n)); };
  async function post(body) {
    if (!link) throw Error('This phone is not connected yet.');
    let r, t; try { r = await fetch(link.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign(body, { key: link.k })) }); t = await r.text(); }
    catch (e) { throw Error('Could not reach your planner. Check your internet and try again.'); }
    let j; try { j = JSON.parse(t); } catch (e) { throw Error('Your planner did not answer. Try again in a minute.'); }
    if (j.off) { LS.del('plannerLink'); LS.del('plannerState'); link = null; panel('This phone was disconnected.'); }
    if (j.error) throw Error(j.error); return j;
  }
  const call = async (fn, args) => { const v = (await post({ app: fn, args })).v; keep(v); return v; };
  window.Planner = { post, on: () => !!link };
  /* The screens were written for Google's own page, so this answers the same calls. */
  window.google = { script: { run: { withSuccessHandler: yes => ({ withFailureHandler: no => new Proxy({}, { get: (_, fn) => (...args) => { call(fn, args).then(yes, no); } }) }) } } };

  let box; const CSS = 'position:fixed;inset:0;z-index:99999;background:linear-gradient(#0e1d42,#23365f 62%,#14233c);color:#fff;font:17px/1.45 Figtree,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:flex-end;padding:28px 24px max(34px,env(safe-area-inset-bottom));';
  const BTN = 'display:block;width:100%;min-height:56px;border:0;border-radius:28px;background:#fff;color:#14233c;font:600 16px Figtree,system-ui,sans-serif;margin-top:14px;cursor:pointer;text-align:center';
  function show(title, html) { if (box) box.remove(); box = document.createElement('div'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', title); box.style.cssText = CSS; box.innerHTML = `<div style="width:100%;max-width:440px;margin:0 auto"><h1 style="font:300 38px/1.1 Newsreader,Georgia,serif;letter-spacing:-.02em;margin:0 0 12px">${title}</h1>${html}</div>`; const put = () => document.body.appendChild(box); document.body ? put() : addEventListener('DOMContentLoaded', put); return box; }
  function panel(why) {
    const b = show('Connect your planner', `<p style="margin:0 0 18px;color:#d3dcf0">${why || 'This page shows nothing until you open your private link.'} You can also paste the link here.</p><input id="pl" aria-label="Private link" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your link" style="width:100%;box-sizing:border-box;height:56px;border:0;border-radius:28px;padding:0 22px;background:#ffffff24;color:#fff;font:400 17px system-ui"><p id="pe" role="alert" style="min-height:22px;margin:8px 0 0;font-size:15px"></p><button id="pb" style="${BTN};margin-top:4px">Connect</button>`);
    b.querySelector('#pb').onclick = () => { const x = b.querySelector('#pl').value.trim(), v = read(x.slice(x.indexOf('#') + 1)); if (v) { save(v); LS.del('plannerState'); location.reload(); } else if (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec\?connect=/.test(x)) location.href = x; else b.querySelector('#pe').textContent = 'That isn’t a planner link. Copy the whole link and try again.'; };
  }
  function hint() {
    const b = show('Connected', '<p style="margin:0 0 6px;color:#d3dcf0">To get the app on your home screen:</p><ol style="margin:0;padding-left:22px;color:#fff"><li>Tap the Share button in Safari.</li><li>Tap Add to Home Screen, then Add.</li><li>Delete the old planner icon.</li></ol>' + `<button id="pb" style="${BTN};margin-top:24px">Use it here for now</button>`);
    b.querySelector('#pb').onclick = () => { LS.set('plannerHint', '1'); if (window.BOOT) { b.remove(); box = null; } else first(); };
  }
  function first() {
    show('Loading your day', '<p style="margin:0;color:#d3dcf0">This takes a few seconds the first time. After that it opens right away.</p>');
    call('getState', []).then(() => { if (LS.get('plannerState')) location.reload(); else { box.remove(); box = null; } }, e => { if (link) show('Loading didn’t work', `<p style="margin:0;color:#d3dcf0"></p><button style="${BTN}">Try again</button>`).querySelector('p').textContent = e.message; if (link) box.querySelector('button').onclick = first; });
  }
  if (!link) panel(); else if (front && ios && !installed && !LS.get('plannerHint')) hint(); else if (front && !window.BOOT) first();
})();
