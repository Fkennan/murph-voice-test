/* Talking to Murph out loud: microphone in, Google's live voice, speaker out. */
window.MurphLive = (ui) => {
  /* ---------- sound in ---------- */
  const status = (t) => ui.status(t),
    planner = (b) => Planner.post(b);
  let ac,
    mic,
    node,
    inA,
    outA,
    outG,
    playing = [],
    playAt = 0,
    on = false,
    ws = null,
    ready = false,
    handle = '',
    closing = false,
    wake = null,
    spokeAt = 0,
    heard = false;
  const WORKLET = `registerProcessor('grab', class extends AudioWorkletProcessor { constructor() { super(); this.b = []; this.p = 0; this.o = new Int16Array(800); this.n = 0; this.last = 0; }
 process(i) { const x = i[0][0]; if (!x) return true; const r = sampleRate / 16000; let sum = 0, c = 0;
  for (let k = 0; k < x.length; k++) { this.s = (this.s || 0) + x[k]; this.c = (this.c || 0) + 1; this.p++; if (this.p >= r) { this.p -= r; const v = Math.max(-1, Math.min(1, this.s / this.c)); this.s = this.c = 0; this.o[this.n++] = v * 32767; if (this.n === 800) { this.port.postMessage(this.o.slice(0)); this.n = 0; } } } return true; } });`;
  const b64 = (u) => {
    let s = '';
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  };
  async function openMic() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
    } catch (e) {}
    ac = new (window.AudioContext || webkitAudioContext)();
    const wakeUp = ac.resume();
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    await wakeUp;
    await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
    const src = ac.createMediaStreamSource(mic);
    node = new AudioWorkletNode(ac, 'grab');
    inA = ac.createAnalyser();
    inA.fftSize = 256;
    inA.smoothingTimeConstant = 0.72;
    outA = ac.createAnalyser();
    outA.fftSize = 256;
    outA.smoothingTimeConstant = 0.78;
    outG = ac.createGain();
    outG.connect(outA);
    outA.connect(ac.destination);
    src.connect(inA);
    src.connect(node);
    const mute = ac.createGain();
    mute.gain.value = 0;
    node.connect(mute).connect(ac.destination);
    node.port.onmessage = (e) => {
      if (ready && ws && ws.readyState === 1)
        ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(e.data.buffer)), mimeType: 'audio/pcm;rate=16000' } } }));
    };
    mic.getTracks()[0].onended = () => {
      if (on) finish('The microphone was turned off.');
    };
  }
  /* ---------- sound out ---------- */
  function play(d) {
    const s = atob(d),
      n = s.length >> 1,
      buf = ac.createBuffer(1, n, 24000),
      f = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      let v = s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8);
      if (v > 32767) v -= 65536;
      f[i] = v / 32768;
    }
    const q = ac.createBufferSource();
    q.buffer = buf;
    q.connect(outG);
    playAt = Math.max(playAt, ac.currentTime + 0.06);
    q.start(playAt);
    playAt += buf.duration;
    playing.push(q);
    q.onended = () => {
      playing = playing.filter((x) => x !== q);
      if (!playing.length && on) {
        if (closing) finish();
        else status('Listening');
      }
    };
    status('Murph is talking');
  }
  function hush() {
    playing.forEach((q) => {
      q.onended = null;
      try {
        q.stop();
      } catch (e) {}
    });
    playing = [];
    playAt = 0;
  }
  /* ---------- the conversation ---------- */
  const URLS = (p) =>
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=' +
    encodeURIComponent(p);
  let youT = '',
    muT = '',
    fresh = true,
    dropped = false,
    greeted = false,
    drops = [],
    pY = '',
    pM = '',
    pS = [],
    pA = null,
    pR = 0; // this turn read something he didn't write, so the app can't be changed in it
  /* both sides of a finished turn go to the chat history, with the web pages used and what was changed */
  let heardAny = false;
  const keepTurn = () => {
    const y = pY.trim(),
      m = pM.trim();
    if (y || (m && heardAny)) ui.turn(y, m, pS, pA);
    pY = pM = '';
    pS = [];
    pA = null;
    pR = 0;
  };
  const addSources = (L) => {
    for (const q of L || [])
      if (q && /^https?:/.test(q.url || '') && pS.length < 4 && !pS.some((x) => x.url === q.url))
        pS.push({ title: String(q.title || '').slice(0, 80), url: q.url });
    if (pS.length) ui.sources(pS);
  };
  /* a dropped line is picked up again. It only gives up when the line keeps failing right away: 6 drops in a minute, or 3 tries with no answer. */
  async function again() {
    const t = performance.now();
    drops = drops.filter((x) => t - x < 6e4).concat(t);
    if (drops.length > 6) return finish('The connection keeps dropping. Try again in a minute.');
    ready = false;
    status('Reconnecting');
    for (let n = 0; on; n++)
      try {
        return await connect();
      } catch (x) {
        if (n > 1 || /limit|key|connected/i.test(x.message)) return on && finish(x.message);
        await new Promise((r) => setTimeout(r, 800 * (n + 1)));
      }
  }
  async function connect() {
    const me = await planner({ live: 'start' });
    if (!on) return;
    if (handle) me.setup.sessionResumption = { handle };
    else me.setup.sessionResumption = {};
    const w = (ws = new WebSocket(URLS(me.pass)));
    w.onopen = () => w.send(JSON.stringify({ setup: me.setup }));
    w.onmessage = async (e) => {
      let m;
      try {
        m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text());
      } catch (x) {
        return;
      }
      if (w === ws) handleMsg(m, w);
    };
    w.onclose = (e) => {
      if (w !== ws || !on) return;
      ready = false;
      if (closing) return finish();
      if (handle && !/quota|exhaust|limit/i.test(e.reason)) again();
      else finish(why(e));
    };
  }
  const why = (e) =>
    /quota|exhaust|limit/i.test(e.reason)
      ? 'Google’s free voice limit is used up for now.'
      : e.reason
        ? 'Google ended it: ' + e.reason.slice(0, 140)
        : 'The connection dropped (' + e.code + ').';
  async function handleMsg(m, w) {
    if (m.setupComplete) {
      ready = true;
      status('Listening');
      if (!greeted) {
        greeted = true;
        w.send(JSON.stringify({ realtimeInput: { text: 'Greet Finn in one short sentence and ask what he needs.' } }));
      }
      return;
    }
    if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.resumable && m.sessionResumptionUpdate.newHandle) handle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway) {
      status('Reconnecting');
      ready = false;
      ws = null;
      again();
      setTimeout(() => w.close(), 200);
      return;
    }
    if (m.toolCall) {
      const out = await Promise.all(
        (m.toolCall.functionCalls || []).map(async (c) => {
          if (c.name === 'end_conversation') {
            closing = true;
            return { id: c.id, name: c.name, response: { result: 'ok' } };
          }
          status('Checking your planner');
          try {
            const r = await planner({ live: 'tool', name: c.name, args: c.args, said: youT.trim(), read: pS.length || pR ? 1 : 0 });
            if (r.read) pR = 1;
            if (r.changed) ui.changed();
            if (r.act) {
              pA = pA ? { t: pA.t + ', ' + r.act.t, k: [pA.k, r.act.k].filter(Boolean).join('.') } : r.act;
              ui.act(pA);
            }
            return { id: c.id, name: c.name, response: { result: r.result } };
          } catch (x) {
            return { id: c.id, name: c.name, response: { error: x.message } };
          }
        }),
      );
      if (w.readyState === 1) w.send(JSON.stringify({ toolResponse: { functionResponses: out } }));
      if (closing)
        setTimeout(() => {
          if (on && !playing.length) finish();
        }, 2500);
      return;
    }
    const s = m.serverContent;
    if (!s) return;
    if (s.interrupted) {
      hush();
      dropped = false;
      status('Listening');
      keepTurn();
    }
    if (s.inputTranscription && s.inputTranscription.text) {
      if (fresh) {
        youT = '';
        fresh = false;
      }
      youT += s.inputTranscription.text;
      ui.you(youT.trim());
      if (pM) keepTurn();
      pY += s.inputTranscription.text;
      heardAny = true;
      spokeAt = performance.now();
      heard = true;
      muT = '';
      dropped = false;
    }
    if (s.outputTranscription && s.outputTranscription.text && !dropped) {
      muT += s.outputTranscription.text;
      pM += s.outputTranscription.text;
      ui.murph(muT.trim());
      fresh = true;
    }
    if (s.groundingMetadata) addSources((s.groundingMetadata.groundingChunks || []).map((g) => g.web && { title: g.web.title, url: g.web.uri }));
    if (s.modelTurn && !dropped)
      for (const p of s.modelTurn.parts || [])
        if (p.inlineData && /audio/.test(p.inlineData.mimeType || 'audio')) {
          heard = false;
          play(p.inlineData.data);
        }
    if (s.turnComplete) {
      fresh = true;
      muT = '';
      dropped = false;
      keepTurn();
      if (closing && !playing.length) finish();
    }
  }
  async function begin() {
    if (on) return;
    on = true;
    ready = closing = heard = dropped = greeted = heardAny = false;
    drops = [];
    pY = pM = '';
    pS = [];
    pA = null;
    handle = '';
    fresh = true;
    muT = '';
    ui.live(true);
    status('Starting');
    if (!navigator.mediaDevices) return finish('This browser can’t use the microphone. Open the planner in Safari.');
    try {
      await openMic();
    } catch (e) {
      return finish(
        e.name === 'NotAllowedError'
          ? 'The microphone is blocked. In Safari, tap the page menu by the address, then Website Settings, and allow Microphone.'
          : 'The microphone would not start (' + e.name + ').',
      );
    }
    if (!on) return shutMic();
    try {
      wake = await navigator.wakeLock.request('screen');
    } catch (e) {}
    connect().catch((e) => finish(e.message));
  }
  function shutMic() {
    if (mic)
      mic.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
    mic = null;
    if (ac) ac.close().catch(() => {});
    ac = null;
    inA = outA = null;
  }
  function finish(msg) {
    if (on) keepTurn();
    on = ready = false;
    hush();
    const w = ws;
    ws = null;
    if (w)
      try {
        w.close();
      } catch (e) {}
    shutMic();
    if (wake) wake.release().catch(() => {});
    wake = null;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'auto';
    } catch (e) {}
    ui.live(false);
    status('Murph');
    if (msg) ui.note(msg);
  }
  const bins = new Uint8Array(128);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && on) finish('I stopped listening because you left the app.');
  });
  return {
    begin,
    end: () => {
      if (on) finish();
    },
    hush: () => {
      hush();
      dropped = true;
      status('Listening');
    },
    on: () => on,
    look: () => {
      const a = playing.length ? outA : inA;
      if (a) a.getByteFrequencyData(bins);
      else bins.fill(0);
    },
    bar: (i) => Math.pow(bins[2 + Math.round(Math.abs(i - 22) * 1.5)] / 255, 1.5),
  };
};
