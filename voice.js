{
const $ = i => document.getElementById(i), status = t => $('status').textContent = t, log = t => $('log').textContent = t;
/* ---------- the private link, kept only in this browser ---------- */
let link = null;
const readLink = () => { try { link = JSON.parse(localStorage.getItem('murphLink') || 'null'); } catch (e) { } };
if (location.hash.length > 20) {
  try {
    const v = JSON.parse(atob(location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/')));
    if (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v.u) && /^\w{10,60}$/.test(v.k)) { link = v; try { localStorage.setItem('murphLink', JSON.stringify(v)); } catch (e) { } }
  } catch (e) { }
  history.replaceState(null, '', location.pathname);
}
if (!link) readLink();
async function planner(body) {
  const r = await fetch(link.u, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign({ live: '' }, body, { key: link.k })) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { throw Error('Your planner did not answer the way it should.'); }
  if (j.error) throw Error(j.error); return j;
}
/* ---------- sound in ---------- */
let ac, mic, node, inA, outA, outG, playing = [], playAt = 0, on = false, ws = null, ready = false, handle = '', closing = false, tries = 0, wake = null, t0 = 0, spokeAt = 0, heard = false;
const WORKLET = `registerProcessor('grab', class extends AudioWorkletProcessor { constructor() { super(); this.b = []; this.p = 0; this.o = new Int16Array(800); this.n = 0; this.last = 0; }
 process(i) { const x = i[0][0]; if (!x) return true; const r = sampleRate / 16000; let sum = 0, c = 0;
  for (let k = 0; k < x.length; k++) { this.s = (this.s || 0) + x[k]; this.c = (this.c || 0) + 1; this.p++; if (this.p >= r) { this.p -= r; const v = Math.max(-1, Math.min(1, this.s / this.c)); this.s = this.c = 0; this.o[this.n++] = v * 32767; if (this.n === 800) { this.port.postMessage(this.o.slice(0)); this.n = 0; } } } return true; } });`;
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
async function openMic() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { }
  ac = new (window.AudioContext || webkitAudioContext)(); const wakeUp = ac.resume();
  mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  await wakeUp; await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
  const src = ac.createMediaStreamSource(mic); node = new AudioWorkletNode(ac, 'grab'); inA = ac.createAnalyser(); inA.fftSize = 256; inA.smoothingTimeConstant = .72;
  outA = ac.createAnalyser(); outA.fftSize = 256; outA.smoothingTimeConstant = .78; outG = ac.createGain(); outG.connect(outA); outA.connect(ac.destination);
  src.connect(inA); src.connect(node); const mute = ac.createGain(); mute.gain.value = 0; node.connect(mute).connect(ac.destination);
  node.port.onmessage = e => { if (ready && ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(e.data.buffer)), mimeType: 'audio/pcm;rate=16000' } } })); };
  mic.getTracks()[0].onended = () => { if (on) finish('The microphone was turned off.'); };
}
/* ---------- sound out ---------- */
function play(d) {
  const s = atob(d), n = s.length >> 1, buf = ac.createBuffer(1, n, 24000), f = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { let v = s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8; if (v > 32767) v -= 65536; f[i] = v / 32768; }
  const q = ac.createBufferSource(); q.buffer = buf; q.connect(outG); playAt = Math.max(playAt, ac.currentTime + .06); q.start(playAt); playAt += buf.duration;
  playing.push(q); q.onended = () => { playing = playing.filter(x => x !== q); if (!playing.length && on) { if (closing) finish(); else status('Listening'); } };
  status('Murph is talking');
}
function hush() { playing.forEach(q => { q.onended = null; try { q.stop(); } catch (e) { } }); playing = []; playAt = 0; }
/* ---------- the conversation ---------- */
const URLS = p => 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=' + encodeURIComponent(p);
let youT = '', muT = '', fresh = true, dropped = false;
async function connect() {
  const me = await planner({ live: 'start' }); if (!on) return;
  if (handle) me.setup.sessionResumption = { handle }; else me.setup.sessionResumption = {};
  const w = ws = new WebSocket(URLS(me.pass));
  w.onopen = () => w.send(JSON.stringify({ setup: me.setup }));
  w.onmessage = async e => { let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()); } catch (x) { return; } if (w === ws) handleMsg(m, w); };
  w.onclose = e => { if (w !== ws || !on) return; ready = false; if (closing) return finish(); if (handle && tries < 3) { tries++; status('Reconnecting'); connect().catch(x => finish(x.message)); } else finish(why(e)); };
}
const why = e => /quota|exhaust|limit/i.test(e.reason) ? 'Google’s free voice limit is used up for now.' : e.reason ? 'Google ended it: ' + e.reason.slice(0, 140) : 'The connection dropped (' + e.code + ').';
async function handleMsg(m, w) {
  if (m.setupComplete) { ready = true; log('Connected in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s'); status('Listening'); if (!handle && !tries) w.send(JSON.stringify({ realtimeInput: { text: 'Greet Finn in one short sentence and ask what he needs.' } })); return; }
  if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.resumable && m.sessionResumptionUpdate.newHandle) handle = m.sessionResumptionUpdate.newHandle;
  if (m.goAway) { status('Reconnecting'); ready = false; ws = null; tries++; connect().catch(x => finish(x.message)); setTimeout(() => w.close(), 200); return; }
  if (m.toolCall) {
    const out = await Promise.all((m.toolCall.functionCalls || []).map(async c => {
      if (c.name === 'end_conversation') { closing = true; return { id: c.id, name: c.name, response: { result: 'ok' } }; }
      status('Checking your planner'); try { return { id: c.id, name: c.name, response: { result: (await planner({ live: 'tool', name: c.name, args: c.args })).result } }; } catch (x) { return { id: c.id, name: c.name, response: { error: x.message } }; }
    }));
    if (w.readyState === 1) w.send(JSON.stringify({ toolResponse: { functionResponses: out } }));
    if (closing) setTimeout(() => { if (on && !playing.length) finish(); }, 2500); return;
  }
  const s = m.serverContent; if (!s) return;
  if (s.interrupted) { hush(); dropped = false; status('Listening'); }
  if (s.inputTranscription && s.inputTranscription.text) { if (fresh) { youT = ''; fresh = false; } youT += s.inputTranscription.text; $('you').textContent = youT.trim(); spokeAt = performance.now(); heard = true; muT = ''; dropped = false; }
  if (s.outputTranscription && s.outputTranscription.text && !dropped) { muT += s.outputTranscription.text; $('murph').textContent = muT.trim(); $('murph').scrollTop = 1e6; fresh = true; }
  if (s.modelTurn && !dropped) for (const p of s.modelTurn.parts || []) if (p.inlineData && /audio/.test(p.inlineData.mimeType || 'audio')) { if (heard) { heard = false; log('Answered in ' + ((performance.now() - spokeAt) / 1000).toFixed(1) + ' s'); } play(p.inlineData.data); }
  if (s.turnComplete) { fresh = true; muT = ''; dropped = false; if (closing && !playing.length) finish(); }
}
async function begin() {
  if (on) return; on = true; ready = closing = heard = dropped = false; tries = 0; handle = ''; fresh = true; muT = ''; t0 = performance.now();
  $('go').hidden = true; $('end').hidden = false; $('stop').hidden = !link; $('end').classList.toggle('wide', !link); $('you').textContent = ''; $('murph').textContent = ''; log(''); status('Starting');
  try { await openMic(); } catch (e) { return finish(e.name === 'NotAllowedError' ? 'The microphone is blocked. In Safari, tap the page menu by the address, then Website Settings, and allow Microphone.' : 'The microphone would not start (' + e.name + ').'); }
  if (!on) return shutMic();
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) { }
  if (!link) { status('Microphone test'); $('murph').textContent = 'Say something. If the bars move with your voice, the microphone works.'; log('Not connected to your planner yet.'); return; }
  connect().catch(e => finish(e.message === 'Load failed' || e.message === 'Failed to fetch' ? 'Could not reach your planner. Check your internet and try again.' : e.message));
}
function shutMic() { if (mic) mic.getTracks().forEach(t => { t.onended = null; t.stop(); }); mic = null; if (ac) ac.close().catch(() => { }); ac = null; inA = outA = null; }
function finish(msg) {
  on = ready = false; hush(); const w = ws; ws = null; if (w) try { w.close(); } catch (e) { } shutMic(); if (wake) wake.release().catch(() => { }); wake = null;
  $('go').hidden = false; $('stop').hidden = $('end').hidden = true; status(msg ? 'Stopped' : 'Ready'); if (msg) $('murph').textContent = msg; else if (!$('murph').textContent) $('murph').textContent = 'Talk to you later.';
}
$('go').onclick = begin; $('end').onclick = () => finish(); $('stop').onclick = () => { hush(); dropped = true; status('Listening'); };
document.addEventListener('visibilitychange', () => { if (document.hidden && on) finish('Stopped because you left the page.'); });
if (!navigator.mediaDevices) { $('go').disabled = true; $('murph').textContent = 'This browser can’t use the microphone. Open this page in Safari.'; }
else if (!link) { $('go').textContent = 'Test the microphone'; $('murph').textContent = 'Your planner isn’t connected on this phone yet. You can still test the microphone.'; }
/* ---------- the sky and the sound line ---------- */
setDay(new Date()); const sky = new Sky($('sky')), fx = $('fx'), g = fx.getContext('2d'), N = 45, bars = new Float32Array(N), calm = matchMedia('(prefers-reduced-motion:reduce)').matches; let W, H, tk = 0;
function size() { W = innerWidth; H = innerHeight; const d = Math.min(2, devicePixelRatio || 1); fx.width = W * d; fx.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); sky.size(); } size(); addEventListener('resize', size);
const bins = new Uint8Array(128);
function frame(ms) {
  const n = new Date(), t = ms / 1000, h = n.getHours() + n.getMinutes() / 60; if (sky.gl && (tk++ % (calm ? 60 : 2) === 0)) sky.draw({ hour: h < 4 ? h + 24 : h, t: calm ? 9 : t % 900, hz: .56, mist: 0, dim: .66, aurora: 0, flash: 0, fog: [.1, .15, .3] });
  const a = playing.length ? outA : inA; if (a) a.getByteFrequencyData(bins); g.clearRect(0, 0, W, H);
  const y = H * .44 + 1, w = Math.min(W, 480) - 48, x0 = (W - w) / 2, st = w / N; g.fillStyle = '#fff';
  for (let i = 0; i < N; i++) { const k = Math.abs(i - (N - 1) / 2), v = a ? Math.pow(bins[2 + Math.round(k * 1.5)] / 255, 1.5) : 0; bars[i] += (v - bars[i]) * .4; const b = 3 + bars[i] * 105, x = x0 + i * st + st / 2 - 1.6; g.globalAlpha = 1; g.beginPath(); g.roundRect ? g.roundRect(x, y - b, 3.2, b, 1.6) : g.rect(x, y - b, 3.2, b); g.fill(); g.globalAlpha = .22; g.fillRect(x + Math.sin(t * 2.3 + i) * 1.2, y + 3, 3.2, b * .8); }
  g.globalAlpha = 1; requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
}
