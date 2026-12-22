/* The live sky. Everything is computed per pixel from the sun's real height; there are no pictures. */
const FRAG = `
precision highp float;
uniform vec2 R; uniform float T,HZ,NIGHT,MIST,DIM,AUR,FLASH,MOONUP,WARM;
uniform vec2 S,L; uniform vec3 Z,M,H,G,F; uniform vec4 CL;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
const mat2 RO=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=RO*p*2.03+17.3;a*=.5;}return s;}
float fbm3(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=RO*p*2.03+17.3;a*=.5;}return s;}
vec3 sky(vec2 d,float sharp){
 float e=max(d.y,0.),t=1.-exp(-e*5.2);
 vec3 c=mix(H,M,smoothstep(0.,.55,t));c=mix(c,Z,smoothstep(.35,.95,t));
 vec2 q=d-S;float r=length(q);
 float day=1.-NIGHT;
 c+=G*(.34*exp(-r*7.)+.16*exp(-r*2.6))*day;
 c+=G*WARM*.55*exp(-e*9.)*exp(-abs(q.x)*2.4);
 /* stars */
 if(NIGHT>.02&&sharp>.5){
  vec2 g=d*92.;vec2 id=floor(g);float s=h1(id+3.7);
  vec2 o=vec2(h1(id+11.),h1(id+29.))*.7+.15;float m=pow(s,26.);
  float tw=.72+.28*sin(T*(1.+3.*h1(id+5.))+s*90.);
  float px=length(fract(g)-o);
  c+=vec3(.92,.95,1.)*m*tw*NIGHT*(exp(-px*px*170.)*1.7+exp(-px*px*26.)*.07)*smoothstep(.02,.16,e)*(1.-.8*smoothstep(.26,.34,e)*smoothstep(.16,-.02,d.x));
  float band=exp(-pow((d.x*.75+d.y-.28)*7.,2.));
  c+=vec3(.10,.115,.17)*band*fbm3(d*13.+4.)*NIGHT*.55;
 }
 /* aurora, the reward for a finished day */
 if(AUR>.01){
  float bx=d.x+.035*sin(T*.11+d.x*9.);
  float w=.10*fbm3(vec2(bx*4.+T*.03,T*.03))+.055*sin(bx*7.+T*.07),y=e-.105-w;
  float ray=.62+.38*fbm3(vec2(bx*26.+w*30.,T*.22));
  float a=smoothstep(-.035,.045,y)*exp(-max(y,0.)*7.5)*ray;
  c+=(vec3(.03,.42,.27)*a+vec3(.20,.10,.40)*a*smoothstep(.03,.24,y)*1.5)*AUR*.75;
 }
 /* cloud sheet seen in perspective, lit from the sun's side */
 float k=1./(e+.11);
 vec2 u=vec2(d.x*k*1.15,k*.92)+vec2(T*.006,T*.002);
 vec2 wv=vec2(fbm3(u*1.3+3.),fbm3(u*1.3+9.))-.5;
 vec2 p=u*vec2(.95,CL.w)+wv*1.1+CL.xy;
 float a=fbm(p),cov=smoothstep(.47+CL.z,.80+CL.z,a);
 vec2 ld=normalize(vec2(q.x*-1.,(d.y-S.y)*1.2+.02))*.22;
 float b=fbm3(p+ld);
 float lit=clamp(.52+(a-b)*2.6,0.,1.);
 float near=exp(-r*3.4);
 vec3 hi=mix(vec3(.93,.95,.98),G*1.05,clamp(WARM*.9+near*.35,0.,1.))*mix(1.,.10,NIGHT);
 vec3 lo=mix(M,Z,.35)*mix(.92,.55,NIGHT)+H*.12;
 vec3 cc=mix(lo,hi,lit)+G*near*(1.-cov)*.7*day;
 cov*=smoothstep(.015,.12,e)*mix(.86,.42,NIGHT)*(1.-.78*smoothstep(.20,.36,e));
 float veil=smoothstep(.35,.75,a)*.14*smoothstep(.02,.2,e)*day;
 c=mix(c,cc,clamp(cov+veil,0.,1.));
 /* sun */
 float dr=.0165;
 float disc=smoothstep(dr,dr-.0035,r);
 c+=(G*.6+.55)*(disc*3.2*(1.-cov*.75)+exp(-r*32.)*.55)*day;
 /* moon */
 vec2 m=d-L;float mr=length(m);const float MR=.021;
 if(MOONUP>.01){
  float md=smoothstep(MR,MR-.0022,mr);
  vec2 n=m/MR;float z=sqrt(max(0.,1.-dot(n,n)));
  float ph=smoothstep(-.12,.38,dot(vec3(n,z),normalize(vec3(.75,.28,.42))));
  float sea=.80+.34*(fbm3(n*2.1+8.)-.5)*2.;
  c+=vec3(.96,.93,.86)*sea*ph*md*MOONUP*(1.-cov*.5);
  c+=vec3(.55,.62,.80)*(exp(-mr*24.)*.20+exp(-mr*6.)*.055)*MOONUP;
 }
 c+=G*FLASH*.35*exp(-r*3.);
 return c;}
float shore(float x,float s){return .0045+.013*fbm3(vec2(x*7.+s,s))+.0022*vn(vec2(x*210.,s));}
void main(){
 vec2 g=gl_FragCoord.xy/R.y;float x=g.x-.5*R.x/R.y,y=g.y-HZ;vec3 c;
 float asp=R.x/R.y;
 float hy=shore(x,2.)*.95,hy2=shore(x*1.4,9.)*smoothstep(.02,.26,x+.06)*1.25;
 vec3 far=mix(H,Z*.62,.42),nr=mix(H,Z*.42,.70);
 far+=G*WARM*.10*exp(-abs(x-S.x)*5.);
 if(y>=0.){
  c=sky(vec2(x,y),1.);
  c*=1.-.34*smoothstep(.16,.42,y)*(1.-NIGHT);
  float aa=1.2/R.y;
  c=mix(c,far,smoothstep(aa,-aa,y-hy));
  c=mix(c,nr,smoothstep(aa,-aa,y-hy2));
 }else if(MIST>.99&&-y>.205){c=F;
 }else{
  float w=-y,k=1./(w+.010);
  vec2 u=vec2(x*k*.85,k*.95);
  float n1=vn(u*vec2(1.2,5.)+vec2(T*.10,T*.55))-.5,n2=vn(u*vec2(3.1,11.)-vec2(T*.16,-T*.8))-.5;
  float fade=smoothstep(.0,.03,w);
  float n=(n1*.65+n2*.35)*fade;
  vec2 d=vec2(x+n*w*.35,w*1.02+n*.055+n*w*.4);
  c=sky(vec2(d.x,abs(d.y)),0.);
  c=mix(far,c,smoothstep(-.002,.003,abs(d.y)-shore(d.x,2.)*.95));
  c=mix(nr,c,smoothstep(-.002,.003,abs(d.y)-shore(d.x*1.4,9.)*smoothstep(.02,.26,d.x+.06)*1.25));
  c*=mix(vec3(.93),vec3(.52,.60,.68),smoothstep(0.,.34,w));
  /* glitter path */
  vec2 sp=NIGHT>.5?L:S;vec3 sc=NIGHT>.5?vec3(.62,.68,.80)*MOONUP*.7:G*1.1+.12;
  float wd=.012+w*.24;
  float gl=exp(-pow((x-sp.x)/wd,2.));
  float sk=vn(vec2(x*k*3.4,k*7.5+T*1.7))*vn(vec2(x*k*7.+4.,k*13.-T*1.1));
  c+=sc*gl*(smoothstep(.34,.72,sk)*1.5+.07)*fade*smoothstep(-.06,.02,sp.y)*exp(-w*2.2);
  float mi=smoothstep(.028,.150,w+(fbm3(vec2(x*5.+T*.03,w*16.-T*.012))-.45)*.075);
  c=mix(c,F,mi*MIST);
 }
 /* thin haze sitting on the horizon */
 c=mix(c,H*1.02,.38*exp(-abs(y)*62.)*(1.-NIGHT*.4));
 c*=DIM;
 vec3 o=max(c-.7,0.);c=min(c,.7)+.3*(1.-exp(-o/.3));
 c=sqrt(max(c,0.));
 c+=(h1(gl_FragCoord.xy+fract(T)*61.)-.5)*.013;
 gl_FragColor=vec4(c,1.);
}`;
/* colour script by sun height in degrees: top, middle, horizon, glow */
const PAL = [
 [-18,'#0a1531','#142650','#2c4470','#3a4a70'],
 [-10,'#0e1a40','#20316a','#4c5487','#7a5568'],
 [-5, '#13244f','#3a4b85','#8d7aa6','#f0a07c'],
 [-1, '#25437f','#6a7cae','#e8b094','#ffa566'],
 [3,  '#33609f','#8598bd','#f3bd90','#ffb066'],
 [9,  '#3a74b4','#83acd0','#eed8bd','#ffd9a0'],
 [18, '#2f6fb2','#74a8d4','#d2e2ea','#fff0d2'],
 [40, '#2566ac','#5f9dd2','#c8dfec','#fff7e8']];
/* seven sunset moods [top, middle, horizon, glow]; each day blends two and gets its own clouds */
const MOODS = [
 ['#25437f','#6a7cae','#e8b094','#ffa566'], ['#28477a','#8b86ad','#f0c284','#ffb850'],
 ['#30407f','#7f78bd','#d3a9d2','#ffb8a0'], ['#1f5578','#6fa0b4','#efd7a2','#ffcf74'],
 ['#33387a','#7c6fae','#c997c4','#ff9f70'], ['#2d4d80','#8ba0c6','#d3d6e4','#ffe0b4'],
 ['#1d3d74','#5c86b4','#f2bd98','#ff9d58']];
let MOOD = null;
function setDay(d) {
  const n = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)) / 864e5), rnd = i => { const v = Math.sin(n * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
  const a = MOODS[(n * 3) % 7], b = MOODS[(n * 3 + 1 + Math.floor(rnd(1) * 5)) % 7], f = rnd(2) * .45;
  MOOD = { c: a.map((v, i) => { const x = rgb(v), y = rgb(b[i]); return x.map((p, j) => lerp(p, y[j], f)); }), cl: [rnd(3) * 40, rnd(4) * 40, lerp(-.055, .075, rnd(5)), lerp(1.15, 2.7, rnd(6))] };
}
const LAT = 43.07 * Math.PI / 180;
function sunAt(h) {
  const d = new Date(), n = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const dec = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI * (n + 10) / 365), H = (h - 12) * 15 * Math.PI / 180;
  return Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H)) * 180 / Math.PI;
}
let ARC = .205, RISE = 7, SET = 17;
for (let h = 3; h < 12; h += .01) if (sunAt(h) > -.5) { RISE = h; break; }
SET = 24 - RISE;
const rgb = s => [1, 3, 5].map(i => parseInt(s.substr(i, 2), 16) / 255);
const lin = a => a.map(v => v * v);
const lerp = (a, b, f) => a + (b - a) * f, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
function palette(el) {
  let i = 0; while (i < PAL.length - 2 && el > PAL[i + 1][0]) i++;
  const f = clamp((el - PAL[i][0]) / (PAL[i + 1][0] - PAL[i][0]), 0, 1);
  const w = MOOD ? smooth(-12, -4, el) * (1 - smooth(5, 13, el)) * .9 : 0, dk = lerp(.72, 1, smooth(-7, 1, el));
  return [1, 2, 3, 4].map(k => { const a = rgb(PAL[i][k]), b = rgb(PAL[i + 1][k]); return a.map((v, j) => { const base = lerp(v, b[j], f); return w ? lerp(base, MOOD.c[k - 1][j] * (k < 4 ? dk : 1), w) : base; }); });
}
/* where the sun and moon sit, as offsets from the horizon, in screen heights */
function sunPos(h, asp) { h = clamp(h, 4.5, 24.5); const u = (h - RISE) / (SET - RISE); return [(u - .5) * asp * .86, Math.sin(Math.PI * clamp(u, -.5, 1.5)) * ARC - .004]; }
function moonPos(h, asp) { h = clamp(h, 4.5, 26); const u = (h - SET - .1) / 14; return [(u * 1.5 - .5) * asp * .9 + .02, Math.sin(Math.PI * clamp(u * 1.35, -.2, 1)) * ARC * 1.14 - .02]; }

class Sky {
  constructor(cv) {
    this.cv = cv; const gl = this.gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) return;
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    try {
      const p = this.p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
      gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    } catch (e) { console.warn(e); this.gl = null; return; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(this.p, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(this.p, 'a'), 2, gl.FLOAT, false, 0, 0);
    this.u = {}; this.q = Math.min(1.25, devicePixelRatio * .5 + .1); this.size();
  }
  size() { if (!this.gl) return; const w = this.cv.clientWidth, h = this.cv.clientHeight; this.cv.width = Math.round(w * this.q); this.cv.height = Math.round(h * this.q); this.gl.viewport(0, 0, this.cv.width, this.cv.height); }
  set(n, ...v) { const l = this.u[n] || (this.u[n] = this.gl.getUniformLocation(this.p, n)); this.gl['uniform' + v.length + 'f'](l, ...v); }
  draw(s) {
    if (!this.gl) return; const el = sunAt(s.hour), P = palette(el).map(lin), asp = this.cv.width / this.cv.height;
    const night = 1 - smooth(-11, -2, el), sp = sunPos(s.hour, asp), mp = moonPos(s.hour, asp);
    this.set('R', this.cv.width, this.cv.height); this.set('T', s.t); this.set('HZ', s.hz); this.set('NIGHT', night); this.set('MIST', s.mist); this.set('DIM', s.dim);
    this.set('AUR', s.aurora * night); this.set('FLASH', s.flash); this.set('MOONUP', smooth(-4, -10, el) || (1 - smooth(-10, -4, el))); this.set('WARM', smooth(-13, -3, el) * (1 - smooth(1, 15, el)));
    this.set('CL', ...(MOOD ? MOOD.cl : [0, 0, 0, 1.75])); this.set('S', ...sp); this.set('L', ...mp);
    'ZMHG'.split('').forEach((n, i) => this.set(n, ...P[i])); this.set('F', ...lin(s.fog));
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
}
