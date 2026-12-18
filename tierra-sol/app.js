// La Tierra y el Sol a escala real, en realidad aumentada.
// Android: WebXR. iPhone: motor 8th Wall (../comun/xr). Sin cámara: vista 3D.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inApp = /; wv\)|FBAN|FBAV|Instagram|WhatsApp|Line\/|Claude/.test(navigator.userAgent);

// ---------- datos reales ----------
const RATIO = 1392700 / 12742;      // el Sol es 109 veces más ancho que la Tierra
const DIST = 149.6e6 / 1392700;     // distancia Tierra-Sol = 107 diámetros del Sol
const fmt = m => m >= 1000 ? (m / 1000).toLocaleString('es', {maximumFractionDigits: 1}) + ' km' : m >= 1 ? m.toLocaleString('es', {maximumFractionDigits: m < 10 ? 1 : 0}) + ' m' : m >= .01 ? (m * 100).toLocaleString('es', {maximumFractionDigits: 1}) + ' cm' : (m * 1000).toLocaleString('es', {maximumFractionDigits: 1}) + ' mm';
const earthLike = d => d < .015 ? 'como un guisante' : d < .04 ? 'como una canica' : d < .12 ? 'como una naranja' : 'como una pelota';
const MOON = 3474.8 / 12742, MOON_D = 384400 / 12742;   // Luna: 27% del ancho de la Tierra, a 30 Tierras de distancia
const sunLike = s => s <= 1.2 ? 'como una pelota grande de ejercicio' : s <= 4 ? 'más alto que una persona adulta' : s <= 12 ? 'tan alto como una casa de 3 pisos' : s <= 40 ? 'tan alto como un edificio de 11 pisos' : 'más largo que un campo de fútbol y tan alto como un edificio de 36 pisos';

// ---------- estado ----------
const st = {stars: true, mode: 'juntos', S: 1, place: 'piso', placed: false, eight: false, preview: false, spin: 0, orbit: 0};

// ---------- escena ----------
const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
let camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .01, 20000);
addEventListener('resize', () => { if (st.eight) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight) });
scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a1a1a, .12));
const sunLight = new THREE.DirectionalLight(0xfff1dc, 3.4); scene.add(sunLight, sunLight.target);
const world = new THREE.Group(); world.visible = false; scene.add(world);
const tl = new THREE.TextureLoader();
const tex = (u, srgb) => { const t = tl.load(u); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t };

// ---------- ruido para el Sol ----------
const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}`;
const uT = {value: 0};

// ---------- el Sol ----------
function makeSun() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(.5, 96, 64), new THREE.ShaderMaterial({
    uniforms: {uT},
    vertexShader: `varying vec3 vP;varying vec3 vN;varying vec3 vV;
      void main(){vP=position*2.;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uT;varying vec3 vP;varying vec3 vN;varying vec3 vV;${NOISE}
      void main(){
        float big=fbm(vP*3.+vec3(0.,uT*.03,0.));
        float gran=fbm(vP*22.+vec3(uT*.12,0.,uT*.08));
        float spots=smoothstep(.66,.74,fbm(vP*1.3+vec3(11.,3.,uT*.01)));
        float mu=clamp(dot(normalize(vN),normalize(vV)),0.,1.);
        vec3 c=mix(vec3(1.,.36,.03),vec3(1.,.78,.32),clamp(big*1.1+gran*.55-.25,0.,1.));
        c=mix(c,vec3(1.,.97,.82),pow(mu,4.)*.45);
        c*=mix(.42,1.,pow(mu,.5));
        c*=1.-spots*.65;
        gl_FragColor=vec4(c*1.3,1.);}`
  }));
  g.add(body);
  // corona: un plano que siempre mira a la cámara, con llamas suaves
  const C = 3.2;   // tamaño del plano en diámetros del Sol
  const corona = new THREE.Mesh(new THREE.PlaneGeometry(C, C), new THREE.ShaderMaterial({
    uniforms: {uT, uI: {value: 1}}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uT,uI;varying vec2 vU;${NOISE}
      void main(){vec2 q=(vU-.5)*${C.toFixed(1)};float r=length(q);float a=atan(q.y,q.x);
        if(r<.49){discard;}
        float f=fbm(vec3(cos(a)*3.,sin(a)*3.,r*5.-uT*.25));
        float g=exp(-(r-.5)*14.)*.9+exp(-(r-.5)*3.2)*.32*(.55+.9*f)+exp(-(r-.5)*1.1)*.07;
        g*=smoothstep(1.6,1.1,r);
        vec3 col=mix(vec3(1.,.42,.06),vec3(1.,.86,.55),clamp(g*1.2,0.,1.));
        g*=uI;gl_FragColor=vec4(col*g,g);}`
  }));
  corona.renderOrder = 2; g.add(corona); g.userData.corona = corona;
  return g;
}

// ---------- la Tierra ----------
const sunDirW = new THREE.Vector3(1, 0, 0);
function makeEarth() {
  const g = new THREE.Group();
  const tilt = new THREE.Group(); tilt.rotation.z = THREE.MathUtils.degToRad(23.4); g.add(tilt);
  const uSun = {value: new THREE.Vector3()};
  const mat = new THREE.MeshStandardMaterial({map: tex('tex/tierra_dia.jpg', true), bumpMap: tex('tex/tierra_relieve.jpg'), bumpScale: 2.5,
    roughnessMap: tex('tex/tierra_rugosidad.jpg'), roughness: 1, metalness: 0,
    emissive: 0xffc670, emissiveMap: tex('tex/tierra_noche.jpg', true), emissiveIntensity: 1.6});
  mat.onBeforeCompile = sh => { sh.uniforms.uSun = uSun;
    sh.fragmentShader = 'uniform vec3 uSun;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= smoothstep(.05,-.3,dot(normal,uSun));') };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.5, 128, 96), mat);
  ball.onBeforeRender = (r, s, cam) => uSun.value.copy(sunDirW).transformDirection(cam.matrixWorldInverse);
  tilt.add(ball);
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(.506, 96, 64), new THREE.MeshStandardMaterial({color: 0xffffff, alphaMap: tex('tex/nubes.jpg'), transparent: true, depthWrite: false, roughness: 1}));
  tilt.add(clouds);
  const uSunA = {value: new THREE.Vector3()};
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(.53, 96, 64), new THREE.ShaderMaterial({
    uniforms: {uSun: uSunA}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying vec3 vN;varying vec3 vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 uSun;varying vec3 vN;varying vec3 vV;
      void main(){float rim=pow(1.-clamp(dot(vN,vV),0.,1.),2.6);float lit=smoothstep(-.35,.45,dot(vN,uSun));
        float a=rim*(.12+.88*lit);gl_FragColor=vec4(vec3(.32,.6,1.)*a*1.4,a);}`
  }));
  atmo.onBeforeRender = (r, s, cam) => uSunA.value.copy(sunDirW).transformDirection(cam.matrixWorldInverse);
  g.add(atmo);
  g.userData = {ball, clouds};
  return g;
}

// ---------- letreros ----------
function label(text, color = '#fff') {
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 128; const c = cv.getContext('2d');
  const draw = t => { c.clearRect(0, 0, 768, 128); c.font = 'bold 52px system-ui,sans-serif'; const w = Math.min(760, c.measureText(t).width + 50);
    c.fillStyle = 'rgba(8,12,30,.78)'; c.beginPath(); c.roundRect((768 - w) / 2, 14, w, 100, 50); c.fill();
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 384, 66); sp.material.map.needsUpdate = true };
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(cv), sizeAttenuation: false, depthTest: false, transparent: true}));
  sp.material.map.colorSpace = THREE.SRGBColorSpace; sp.scale.set(.3, .05, 1); sp.renderOrder = 10; sp.center.set(.5, 0);
  sp.userData.set = draw; draw(text); return sp;
}

const sun = makeSun(), earth = makeEarth();
// ---------- la Luna ----------
const moon = new THREE.Mesh(new THREE.SphereGeometry(.5, 96, 64), new THREE.MeshStandardMaterial({map: tex('tex/luna.jpg', true), bumpMap: tex('tex/luna_relieve.jpg'), bumpScale: 3, roughness: 1, metalness: 0}));
const moonLbl = label('🌙 Luna', '#e6e6e6'); moonLbl.center.set(.5, 1);
// ---------- cielo de estrellas (va pegado a la cámara) ----------
const sky = new THREE.Group(); sky.renderOrder = -10;
{ const bg = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vD;${NOISE}
      void main(){vec3 d=normalize(vD);vec3 axis=normalize(vec3(.3,.9,.35));float b=1.-abs(dot(d,axis));
        float band=pow(smoothstep(.55,1.,b),3.);float n=fbm(d*6.)*.6+fbm(d*18.)*.4;float dust=smoothstep(.45,.75,fbm(d*9.+3.));
        vec3 c=vec3(.006,.008,.02)+band*(vec3(.16,.14,.2)*n*n*1.3)*(1.-dust*.55)+band*vec3(.05,.03,.06)*fbm(d*3.+7.);
        gl_FragColor=vec4(c,1.);}`}));
  bg.renderOrder = -10; sky.add(bg);
  const n = 9000, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n);
  const axis = new THREE.Vector3(.3, .9, .35).normalize();
  for (let i = 0; i < n; i++) { let v; do { v = new THREE.Vector3().randomDirection() } while (Math.random() < .55 * (1 - Math.abs(v.dot(axis)) ** .5) && i % 3 === 0 && false);
    if (i < 3500) { const t = new THREE.Vector3().randomDirection(); t.addScaledVector(axis, -t.dot(axis) * .9).normalize(); v = t }   // más estrellas en la Vía Láctea
    v.multiplyScalar(800); pos.set([v.x, v.y, v.z], i * 3);
    const m = Math.pow(Math.random(), 6); sz[i] = 1 + m * 5.5; const k = Math.random();
    const c = k < .15 ? [.75, .85, 1] : k < .3 ? [1, .9, .75] : k < .35 ? [1, .7, .55] : [1, 1, 1]; const bri = .35 + m * .9 + Math.random() * .25;
    col.set(c.map(x => x * bri), i * 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({transparent: false, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexColors: true, uniforms: {uT, uPR: {value: Math.min(devicePixelRatio, 2)}},
    vertexShader: `attribute float sz;varying vec3 vC;uniform float uT,uPR;void main(){vC=color*(.85+.15*sin(uT*2.+position.x*.37+position.z*.11));gl_PointSize=sz*uPR;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vC;void main(){vec2 q=gl_PointCoord-.5;float r=length(q);float a=smoothstep(.5,0.,r);a*=a;gl_FragColor=vec4(vC*a,a);}`}));
  pts.renderOrder = -9; sky.add(pts) }
scene.add(sky);
const sunLbl = label('☀️ Sol'), earthLbl = label('🌍 Tierra', '#9fd0ff');
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), new THREE.MeshBasicMaterial({color: 0x4aa3ff, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false}));
const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 48), new THREE.MeshBasicMaterial({color: 0x9fd0ff, transparent: true, opacity: .9, side: THREE.DoubleSide, depthTest: false}));
ring.renderOrder = 9;
const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), new THREE.LineDashedMaterial({color: 0xffd27a, dashSize: .1, gapSize: .1, transparent: true, opacity: .7}));
world.add(sun, earth, moon, moonLbl, sunLbl, earthLbl, beam, ring, line);

// silueta de un niño (solo en la vista sin cámara) para comparar tamaños
const kid = (() => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const c = cv.getContext('2d'); c.fillStyle = '#d8dcff';
  c.beginPath(); c.arc(64, 34, 26, 0, 7); c.fill(); c.beginPath(); c.roundRect(30, 66, 68, 100, 26); c.fill(); c.fillRect(38, 150, 22, 104); c.fillRect(68, 150, 22, 104);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(.6, 1.2), new THREE.MeshBasicMaterial({map: t, transparent: true, side: THREE.DoubleSide, opacity: .9}));
  m.visible = false; world.add(m); return m })();

// ---------- acomodar según el modo ----------
function layout() {
  const floor = st.place === 'piso';
  const S = st.mode === 'sol' ? 1.2 : st.S, r = S / 2;
  const E = st.mode === 'tierra' ? (floor ? .5 : 1) : S / RATIO;
  sun.visible = st.mode !== 'tierra'; earth.visible = true;
  beam.visible = ring.visible = line.visible = false; kid.visible = st.preview && floor;
  sun.scale.setScalar(S); earth.scale.setScalar(E);
  let back = 0, sunY = floor ? r : 0;
  if (floor && S > 3) back = Math.sqrt(Math.max(0, r * r - (r - 1.6) ** 2));   // que el niño no quede "dentro" del Sol
  sun.position.set(0, sunY, -back);
  const earthY = floor ? Math.min(sunY, 1) : 0;
  const ext = Math.sqrt(Math.max(0, r * r - (earthY - sunY) ** 2));
  if (st.mode === 'tierra') { earth.position.set(0, floor ? E / 2 + .35 : 0, 0) }
  else if (st.mode === 'sol') { earth.position.set(r + .25, sunY, -back + .1) }
  else if (st.mode === 'juntos') { const a = st.orbit, R = ext + Math.max(.3, S * .08) + E;
    earth.position.set(Math.sin(a + 1.2) * R, earthY, -back + Math.cos(a + 1.2) * R) }
  else {   // distancia real: la Tierra a 107 diámetros del Sol, hacia donde está el niño y más allá
    const D = DIST * S; earth.position.set(0, earthY, -back + D);
    const bh = Math.max(3, S * .8), bw = Math.max(.02, S * .004);
    beam.visible = !st.preview; beam.scale.set(bw, bh, bw); beam.position.set(0, earthY + bh / 2 + E, -back + D);
    line.visible = true; line.geometry.setFromPoints([new THREE.Vector3(0, earthY, -back + r), new THREE.Vector3(0, earthY, -back + D - E)]); line.computeLineDistances();
    line.material.dashSize = line.material.gapSize = Math.max(.1, S * .05) }
  if (st.mode !== 'tierra' && E < .05 && !(st.preview && st.mode === 'real')) { ring.visible = true; ring.scale.setScalar(Math.max(.03, E * 3)); ring.position.copy(earth.position) }
  // la Luna: 27% del ancho de la Tierra; en "distancia real" a 30 Tierras de ella, en los demás modos más cerca
  const M = E * MOON; moon.scale.setScalar(M); moon.visible = moonLbl.visible = st.mode !== 'sol';
  const mGap = st.mode === 'real' ? E * MOON_D : Math.max(E * 1.6, .06);
  moon.position.copy(earth.position).add(new THREE.Vector3(mGap * .8, Math.min(E * .25, .2), mGap * .6 * (st.mode === 'real' ? -1 : 1)));
  if (floor && moon.position.y < M / 2 + .02) moon.position.y = M / 2 + .02;
  moonLbl.position.copy(moon.position).add(new THREE.Vector3(0, -(Math.max(M, .02) * .8 + .01), 0));
  moonLbl.userData.set(st.mode === 'real' ? '🌙 Luna · ' + fmt(E * MOON_D) + ' de la Tierra' : '🌙 Luna');
  sunLbl.visible = sun.visible; sunLbl.position.set(0, sunY + r * 1.08, -back);
  earthLbl.visible = st.mode !== 'tierra'; earthLbl.position.copy(earth.position).add(new THREE.Vector3(0, Math.max(E, .02) * .8 + .01, 0));
  earthLbl.userData.set(st.mode === 'real' ? '🌍 Tierra · ' + fmt(DIST * S) + ' del Sol' : '🌍 Tierra');
  kid.position.set(Math.max(1, r + .9) * -1, .6, -back + Math.min(1, r));
  info(); if (st.preview) aimPreview();
}
function sunDirUpdate() {   // luz del Sol hacia la Tierra
  const ep = earth.getWorldPosition(new THREE.Vector3());
  if (st.mode === 'tierra') { const q = new THREE.Vector3(-1, .25, .55).applyQuaternion(world.quaternion).normalize(); sunDirW.copy(q) }
  else sunDirW.copy(sun.getWorldPosition(new THREE.Vector3()).sub(ep).normalize());
  sunLight.position.copy(ep).addScaledVector(sunDirW, 5); sunLight.target.position.copy(ep);
}

// ---------- textos ----------
function info() {
  const S = st.S, E = S / RATIO; let t = '';
  if (st.mode === 'juntos') t = `Si el Sol midiera <b>${fmt(S)}</b> (${sunLike(S)}), la Tierra mediría solo <b>${fmt(E)}</b>, ${earthLike(E)}. ¡Dentro del Sol caben más de <b>1 millón de Tierras</b>! La Luna mediría <b>${fmt(E * MOON)}</b>. <br><small>👆 Mueve el dedo para que la Tierra gire alrededor del Sol. Aquí están juntos: la distancia de verdad es mucho más grande (toca 📏).</small>`;
  else if (st.mode === 'real') t = `¡Esta es la distancia de verdad! Con un Sol de <b>${fmt(S)}</b>, la Tierra está a <b>${fmt(DIST * S)}</b>${S <= 1 ? ', más largo que un campo de fútbol' : ''}. La luz del Sol tarda <b>8 minutos</b> en llegar a la Tierra. La Luna está a <b>${fmt(E * MOON_D)}</b> de la Tierra. <br><small>Sigue la flecha azul 🔵 para encontrar la Tierra. Afuera, en un parque, ¡puedes caminar hasta ella!</small>`;
  else if (st.mode === 'tierra') t = `La Tierra mide <b>12.742 km</b> de ancho. Gira una vez cada <b>24 horas</b>: por eso tenemos día y noche. El azul es agua: cubre casi <b>3 de cada 4 partes</b>. Las lucecitas del lado oscuro son las ciudades de noche. A su lado está la <b>Luna</b>: es 4 veces más pequeña (aquí está más cerca que en la realidad). <br><small>👆 Mueve el dedo para girarla.</small>`;
  else t = `El Sol es una <b>estrella</b>: una bola gigante de gas muy caliente. Su superficie está a <b>5.500 °C</b> y las manchas oscuras son zonas un poco menos calientes. La bolita azul a su lado es la Tierra, a su tamaño correcto. <br><small>⚠️ Nunca mires el Sol de verdad directamente: te puede dañar los ojos.</small>`;
  $('infoT').innerHTML = t; $('info').classList.remove('hide');
}
$('infoX').onclick = () => $('info').classList.add('hide');

// ---------- botones ----------
const chips = (row, key, fn) => row.querySelectorAll('.chip').forEach(b => b.onclick = () => { row.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset[key]) });
chips($('rowMode'), 'mode', m => { st.mode = m; $('rowSize').classList.toggle('off', m === 'tierra' || m === 'sol'); st.spin = 0; layout() });
chips($('rowSize'), 'size', s => { st.S = +s; layout() });
chips($('rowPlace'), 'place', p => { st.place = p; if (st.preview) { layout(); return } unplace() });
$('bMove').onclick = () => { if (!st.preview) unplace() };
$('exit').onclick = () => { try { renderer.xr.getSession() && renderer.xr.getSession().end() } catch (e) {} try { window.XR8 && XR8.stop() } catch (e) {} location.reload() };
function guide(icon, text, tap) { if (!icon) { $('guide').classList.add('hide'); return } $('guide').classList.remove('hide'); $('gIcon').textContent = icon; $('gIcon').classList.toggle('tap', !!tap); $('gText').textContent = text }
function unplace() { st.placed = false; world.visible = false;
  if (st.place === 'cielo') guide('☁️', 'Apunta el teléfono hacia el cielo y toca la pantalla', true);
  else guide(floorSeen ? '👆' : '📱', floorSeen ? 'Toca la pantalla para ponerlo en el piso o la mesa' : 'Mueve el teléfono despacio mirando el piso o una mesa', floorSeen) }

// ---------- colocar ----------
const reticle = new THREE.Mesh(new THREE.RingGeometry(.1, .13, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xffd27a}));
reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
let reticlePos = null, floorSeen = false;
function camPos() { return (st.eight ? camera : renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldPosition(new THREE.Vector3()) }
function camDir() { return (st.eight ? camera : renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldDirection(new THREE.Vector3()) }
function place() {
  let p;
  if (st.place === 'cielo') { const d = st.mode === 'sol' ? 4 : st.mode === 'tierra' ? 3 : Math.max(4, st.S * 2.2); p = camPos().addScaledVector(camDir(), d) }
  else { if (!reticlePos) return; p = reticlePos.clone() }
  world.position.copy(p); const c = camPos(); world.rotation.set(0, Math.atan2(c.x - p.x, c.z - p.z), 0);
  st.placed = true; world.visible = true; reticle.visible = false; guide(null); layout();
}
// toque y arrastre
let tDown = null, tLast = null;
const tz = $('touch');
tz.addEventListener('pointerdown', e => { tDown = tLast = {x: e.clientX, y: e.clientY, t: performance.now()} });
tz.addEventListener('pointermove', e => { if (!tDown || !st.placed) return; const dx = e.clientX - tLast.x; tLast = {x: e.clientX, y: e.clientY};
  if (st.mode === 'juntos') { st.orbit += dx * .01; layout() } else st.spin += dx * .01 });
tz.addEventListener('pointerup', e => { if (!tDown) return; const moved = Math.hypot(e.clientX - tDown.x, e.clientY - tDown.y); const down = tDown; tDown = null;
  if (moved < 12 && performance.now() - down.t < 500 && !st.placed && !st.preview) place() });

// ---------- sonido del Sol (fuego), hecho con código ----------
let AC = null, fireGain = null;
function initAudio() { if (AC) return; try { AC = new (window.AudioContext || window.webkitAudioContext)() } catch (e) { return }
  const len = AC.sampleRate * 4, buf = AC.createBuffer(2, len, AC.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = .985 * b + .015 * w; d[i] = b * 6 + w * .08 } }
  const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = .7;
  const lfo = AC.createOscillator(); lfo.frequency.value = .23; const lg = AC.createGain(); lg.gain.value = 180; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  const rum = AC.createOscillator(); rum.type = 'sine'; rum.frequency.value = 42; const rg = AC.createGain(); rg.gain.value = .25; rum.connect(rg); rum.start();
  fireGain = AC.createGain(); fireGain.gain.value = 0; src.connect(lp); lp.connect(fireGain); rg.connect(fireGain); fireGain.connect(AC.destination); src.start();
  // chisporroteo
  const crack = () => { if (fireGain.gain.value > .02) { const n = AC.createBufferSource(), b2 = AC.createBuffer(1, 1200, AC.sampleRate), d = b2.getChannelData(0);
      for (let i = 0; i < 1200; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 140); n.buffer = b2; const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 2500;
      const g = AC.createGain(); g.gain.value = .25 * Math.random(); n.connect(f); f.connect(g); g.connect(fireGain); n.start() }
    setTimeout(crack, 40 + Math.random() * 260) }; crack() }
function fire(dist, S) { if (!fireGain) return; const reach = Math.max(1.5, S * .6); const v = dist > reach ? 0 : Math.pow(1 - dist / reach, 1.4) * .9;
  fireGain.gain.setTargetAtTime(v, AC.currentTime, .15) }

// ---------- flecha hacia la Tierra ----------
let msgT = 0;
function hud(dt) {
  const show = st.placed && st.mode !== 'tierra' && !st.preview;
  if (!show) { $('arrow').classList.add('hide'); if (st.placed && !st.preview) $('msg').textContent = ''; return }
  const cam = st.eight ? camera : renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  const ep = earth.getWorldPosition(new THREE.Vector3()); const dist = ep.distanceTo(camPos());
  if ((msgT -= dt) < 0) { msgT = .3; $('msg').textContent = st.mode === 'real' || dist > 4 ? `🌍 La Tierra está a ${fmt(dist)} de ti` : '' }
  const v = ep.clone().project(cam); const behind = v.z > 1;
  const off = behind || Math.abs(v.x) > .9 || Math.abs(v.y) > .85;
  if (!off) { $('arrow').classList.add('hide'); return }
  let x = v.x, y = v.y; if (behind) { x = -x; y = -y; if (Math.abs(x) < .01 && Math.abs(y) < .01) y = -1 }
  const k = Math.max(Math.abs(x) / .82, Math.abs(y) / .7); x /= k; y /= k;
  const a = $('arrow'); a.classList.remove('hide');
  a.style.left = ((x + 1) / 2 * innerWidth) + 'px'; a.style.top = ((1 - y) / 2 * innerHeight) + 'px';
  a.style.transform = `rotate(${Math.atan2(-y, x)}rad)`;
}

// ---------- animación ----------
const clock = new THREE.Clock();
function tick(dt) {
  uT.value += dt;
  sun.userData.corona.quaternion.copy((st.eight ? camera : renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldQuaternion(new THREE.Quaternion()));
  sun.userData.corona.quaternion.premultiply(sun.getWorldQuaternion(new THREE.Quaternion()).invert());
  sun.rotation.y += dt * .02;
  { const k = camPos().distanceTo(sun.getWorldPosition(new THREE.Vector3())) / sun.scale.x; sun.userData.corona.material.uniforms.uI.value = THREE.MathUtils.clamp((k - .55) / 1.2, .12, 1) }
  const turn = st.mode === 'tierra' ? .12 : .05;
  earth.userData.ball.rotation.y += dt * turn; earth.userData.clouds.rotation.y += dt * turn * 1.15;
  if (st.spin) { earth.userData.ball.rotation.y += st.spin; earth.userData.clouds.rotation.y += st.spin; st.spin = 0 }
  ring.lookAt(camPos()); sunDirUpdate(); hud(dt);
  const cp = camPos(); sky.position.copy(cp); sky.visible = st.stars && (st.placed || st.preview);
  fire(st.placed && sun.visible ? Math.max(0, cp.distanceTo(sun.getWorldPosition(new THREE.Vector3())) - sun.scale.x / 2) : 1e9, sun.scale.x);
}
let xrHit = null;
renderer.setAnimationLoop((t, frame) => {
  if (st.eight) return; const dt = Math.min(.05, clock.getDelta());
  if (frame && xrHit && !st.placed && st.place === 'piso') { const hits = frame.getHitTestResults(xrHit);
    if (hits.length) { const pose = hits[0].getPose(renderer.xr.getReferenceSpace()); reticle.matrix.fromArray(pose.transform.matrix); reticle.visible = true;
      reticlePos = new THREE.Vector3().setFromMatrixPosition(reticle.matrix); if (!floorSeen) { floorSeen = true; unplace() } }
    else { reticle.visible = false; reticlePos = null } }
  else if (st.placed || st.place === 'cielo') reticle.visible = false;
  tick(dt); if (controls) controls.update();
  renderer.render(scene, camera);
});

// ---------- Android: WebXR ----------
async function startAR() {
  if (inApp) { $('sNote').textContent = '⚠️ Copia el enlace y ábrelo en Chrome (o Safari en iPhone) para usar la cámara.'; return }
  const ok = navigator.xr && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
  if (!ok) return start8W();
  const session = await navigator.xr.requestSession('immersive-ar', {requiredFeatures: ['hit-test', 'local-floor'], optionalFeatures: ['dom-overlay'], domOverlay: {root: $('ui')}})
    .catch(e => { $('sNote').textContent = '❌ No se pudo abrir la cámara: ' + e.message; return null });
  if (!session) return;
  renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(session);
  $('start').classList.add('hide'); $('ui').classList.remove('hide');
  xrHit = await session.requestHitTestSource({space: await session.requestReferenceSpace('viewer')});
  unplace(); session.addEventListener('end', () => location.reload());
}
// ---------- iPhone: motor 8th Wall ----------
function loadScript(src, attrs = {}) { return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.async = true; sc.crossOrigin = 'anonymous';
  for (const k in attrs) sc.setAttribute(k, attrs[k]); sc.onload = res; sc.onerror = () => rej(new Error('no carga')); document.head.appendChild(sc) }) }
async function start8W() {
  try { if (window.DeviceMotionEvent && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission();
    if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission() } catch (e) {}
  $('sNote').textContent = '⏳ Cargando la cámara… (la primera vez tarda un poco)'; $('bAR').disabled = true;
  try { window.THREE = THREE;
    if (!window.XR8) { await loadScript('../comun/xr/xr.js', {'data-preload-chunks': 'slam'}); if (!window.XR8) await new Promise(r => addEventListener('xrloaded', r, {once: true})) }
    await XR8.loadChunk('slam').catch(() => {});
  } catch (e) { return fail8W() }
  let started = false; const tmo = setTimeout(() => { if (!started) fail8W() }, 25000);
  const cv = document.createElement('canvas'); cv.id = 'xrcanvas'; Object.assign(cv.style, {position: 'fixed', inset: '0', width: '100vw', height: '100vh'}); document.body.insertBefore(cv, $('ui'));
  let last = 0;
  XR8.XrController.configure({scale: 'absolute'});
  XR8.addCameraPipelineModules([XR8.GlTextureRenderer.pipelineModule(), XR8.Threejs.pipelineModule(), XR8.XrController.pipelineModule(), {
    name: 'espacio',
    onStart: () => { started = true; clearTimeout(tmo); const xs = XR8.Threejs.xrScene();
      for (const o of [...scene.children]) xs.scene.add(o);
      camera = xs.camera; camera.near = .01; camera.far = 20000; camera.updateProjectionMatrix(); xs.renderer.outputColorSpace = THREE.SRGBColorSpace;
      camera.position.set(0, 1.4, 0); XR8.XrController.updateCameraProjectionMatrix({origin: camera.position, facing: camera.quaternion});
      st.eight = true; renderer.setAnimationLoop(null); renderer.domElement.style.display = 'none';
      $('start').classList.add('hide'); $('ui').classList.remove('hide'); unplace(); setTimeout(() => { if (!floorSeen) { floorSeen = true; if (!st.placed) unplace() } }, 3500) },
    onUpdate: () => { const now = performance.now(); const dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
      if (!st.placed && st.place === 'piso') { const hits = XR8.XrController.hitTest(.5, .6, ['DETECTED_SURFACE', 'ESTIMATED_SURFACE', 'FEATURE_POINT']) || [];
        const h = hits.find(x => x.type !== 'FEATURE_POINT') || hits[0];
        if (h) { reticle.matrix.makeTranslation(h.position.x, h.position.y, h.position.z); reticle.visible = true; reticlePos = new THREE.Vector3(h.position.x, h.position.y, h.position.z);
          if (!floorSeen && h.type !== 'FEATURE_POINT') { floorSeen = true; unplace() } } else { reticle.visible = false; reticlePos = null } }
      else reticle.visible = false;
      tick(dt) },
    onCameraStatusChange: ({status}) => { if (status === 'failed') { clearTimeout(tmo); fail8W() } },
    onException: () => { if (!started) { clearTimeout(tmo); fail8W() } },
  }]);
  try { XR8.run({canvas: cv, allowedDevices: XR8.XrConfig.device().ANY}) } catch (e) { clearTimeout(tmo); fail8W() }
}
function fail8W() { try { window.XR8 && XR8.stop() } catch (e) {} const cv = $('xrcanvas'); if (cv) cv.remove();
  $('ui').classList.add('hide'); $('start').classList.remove('hide'); $('bAR').disabled = false;
  $('sNote').textContent = '❌ No se pudo abrir la cámara 3D en este teléfono. Prueba "Ver sin cámara".' }

// ---------- vista sin cámara ----------
let controls = null;
function stars() { const n = 4000, p = new Float32Array(n * 3), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(5000); p.set([v.x, v.y, v.z], i * 3); const b = .5 + Math.random() * .5; c.set([b, b, b * (Math.random() < .2 ? .8 : 1)], i * 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({size: 1.6, sizeAttenuation: false, vertexColors: true})) }
function aimPreview() {
  const floor = st.place === 'piso';
  if (st.mode === 'tierra') { const t = earth.position.clone(); controls.target.copy(t); camera.position.copy(t).add(new THREE.Vector3(.5, .15, floor ? 1.7 : 2.9)); controls.target.x += .35; controls.minDistance = .4; return }
  if (st.mode === 'sol') { const t = sun.position.clone(); controls.target.copy(t); camera.position.copy(t).add(new THREE.Vector3(.4, .3, 2.6)); controls.minDistance = .8; return }
  const S = st.S; const t = sun.position.clone().lerp(earth.position, st.mode === 'juntos' ? .5 : 0);
  if (st.mode === 'real') { const ep = earth.position.clone(); controls.target.copy(ep); camera.position.copy(ep).add(new THREE.Vector3(S * .008, S * .004, S * .05)); controls.minDistance = .01; return }
  const ep = earth.position.clone(), away = ep.clone().sub(sun.position).setY(0).normalize();
  controls.target.copy(ep).lerp(sun.position, .25); const cd = Math.min(S * .75 + .15, Math.max(1.5, S / RATIO * 5)); controls.target.copy(ep).add(new THREE.Vector3(-cd * .2, cd * .1, 0)); camera.position.copy(ep).add(new THREE.Vector3(-cd * .35, cd * .25, cd)); controls.minDistance = .02;
}
function start3D() {
  st.preview = true; st.placed = true; $('touch').style.pointerEvents = 'none'; $('start').classList.add('hide'); $('ui').classList.remove('hide'); $('bMove').classList.add('hide');
  scene.background = new THREE.Color(0x02030a);
  const grid = new THREE.GridHelper(60, 60, 0x334477, 0x1c2544); grid.material.transparent = true; grid.material.opacity = .5; world.add(grid);
  grid.userData.floorOnly = true; chipsHook = () => grid.visible = st.place === 'piso';
  world.visible = true; controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  layout(); $('msg').textContent = '👀 Gira con un dedo, acerca con dos';
}
let chipsHook = null;
$('rowPlace').addEventListener('click', () => chipsHook && chipsHook());
$('bAR').onclick = () => { initAudio(); startAR() }; $('b3D').onclick = () => { initAudio(); start3D() };
$('bStars').onclick = () => { st.stars = !st.stars; $('bStars').classList.toggle('off', !st.stars) };
window.__st = st; window.__layout = layout;
