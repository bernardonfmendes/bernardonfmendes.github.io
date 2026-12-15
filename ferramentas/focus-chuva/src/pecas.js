// Peças de sushi feitas por código (Three.js), para a chuva do All You Can Eat do Focus.
// Tudo é gerado aqui: sem modelos nem imagens externas. Unidades: uma peça mede cerca de 4.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---------- aleatório com semente (resultado igual em todas as visitas) ----------
export function aleatorio(semente) {
  let a = semente >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const entre = (r, a, b) => a + (b - a) * r();

// ---------- texturas pintadas em canvas ----------
function tela(l, a) {
  const c = document.createElement('canvas');
  c.width = l; c.height = a;
  return [c, c.getContext('2d')];
}
function textura(c, cor) {
  const t = new THREE.CanvasTexture(c);
  if (cor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// banda ondulada com bordos suaves (desenhada várias vezes com alfa a descer, em vez de filtro de desfoque)
function banda(g, pts, larg, cor, alfa) {
  for (let k = 4; k >= 0; k--) {
    g.globalAlpha = alfa * (k === 0 ? 1 : 0.16);
    g.strokeStyle = cor;
    g.lineWidth = larg + k * larg * 0.55;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
}

// Peixe: salmão (laranja com riscas de gordura) ou atum (vermelho escuro, quase sem riscas).
// Devolve [cor, relevo] na mesma geometria de riscas.
function texturaPeixe(tipo, r) {
  const L = 1024, A = 512;
  const [c, g] = tela(L, A);
  const [cb, gb] = tela(L, A);
  const salmao = tipo === 'salmao';
  const grad = g.createLinearGradient(0, 0, 0, A);
  if (salmao) { grad.addColorStop(0, '#F28A5E'); grad.addColorStop(0.5, '#EC6E43'); grad.addColorStop(1, '#F08258'); }
  else { grad.addColorStop(0, '#6E1220'); grad.addColorStop(0.5, '#5C0C19'); grad.addColorStop(1, '#6A1120'); }
  g.fillStyle = grad; g.fillRect(0, 0, L, A);
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, L, A);
  // manchas suaves de cor
  for (let i = 0; i < 160; i++) {
    const x = r() * L, y = r() * A, raio = entre(r, 20, 90);
    const rg = g.createRadialGradient(x, y, 0, x, y, raio);
    const tom = salmao ? (r() < 0.5 ? '255,150,100' : '225,80,40') : (r() < 0.5 ? '190,40,60' : '120,10,30');
    rg.addColorStop(0, `rgba(${tom},0.10)`); rg.addColorStop(1, `rgba(${tom},0)`);
    g.fillStyle = rg; g.fillRect(x - raio, y - raio, raio * 2, raio * 2);
  }
  // riscas: no salmão são o que o torna reconhecível; no atum ficam muito ténues
  const n = salmao ? 11 : 7;
  for (let i = 0; i < n; i++) {
    const x0 = (i + entre(r, -0.2, 0.2)) * (L + 260) / n - 160;
    const inc = entre(r, 150, 230);
    const pts = [];
    for (let s = 0; s <= 6; s++) {
      const y = (s / 6) * A * 1.2 - A * 0.1;
      pts.push([x0 + (y / A) * inc + Math.sin(s * 1.3 + i) * entre(r, 6, 16), y]);
    }
    const larg = salmao ? entre(r, 7, 15) : entre(r, 3, 6);
    banda(g, pts, larg, salmao ? '#FFE9DC' : '#E7A3AE', salmao ? 0.85 : 0.22);
    banda(gb, pts, larg, '#C8C8C8', 1);
    if (salmao && r() < 0.7) banda(g, pts.map(([x, y]) => [x + larg * 1.6, y]), larg * 0.35, '#FFD2BC', 0.5);
  }
  // fibra fina no sentido das riscas
  g.globalAlpha = salmao ? 0.06 : 0.08;
  for (let i = 0; i < 600; i++) {
    const x = r() * L, y = r() * A;
    g.strokeStyle = r() < 0.5 ? '#ffffff' : '#5a0d10';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18, y + 40); g.stroke();
  }
  g.globalAlpha = 1;
  return [textura(c, true), textura(cb, false)];
}

function texturaNori(r) {
  const L = 512;
  const [c, g] = tela(L, L);
  const [cb, gb] = tela(L, L);
  g.fillStyle = '#18210F'; g.fillRect(0, 0, L, L);
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, L, L);
  for (let i = 0; i < 2600; i++) {
    const x = r() * L, y = r() * L, a = r() * Math.PI, len = entre(r, 4, 22);
    const claro = r() < 0.55;
    g.strokeStyle = claro ? 'rgba(62,82,44,0.35)' : 'rgba(5,8,4,0.45)';
    gb.strokeStyle = claro ? 'rgba(200,200,200,0.5)' : 'rgba(40,40,40,0.5)';
    g.lineWidth = gb.lineWidth = entre(r, 0.6, 1.8);
    for (const ctx of [g, gb]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke(); }
  }
  for (let i = 0; i < 140; i++) { // pequenos furos e manchas
    g.fillStyle = r() < 0.5 ? 'rgba(40,56,28,0.5)' : 'rgba(0,0,0,0.5)';
    g.beginPath(); g.arc(r() * L, r() * L, entre(r, 1, 3.5), 0, 7); g.fill();
  }
  return [textura(c, true), textura(cb, false)];
}

function texturaTamago(r) {
  const [c, g] = tela(256, 256);
  for (let y = 0; y < 256; y++) {
    const camada = Math.sin(y * 0.42 + Math.sin(y * 0.07) * 3) * 0.5 + 0.5;
    const l = 56 + camada * 7 + (r() - 0.5) * 2;
    g.fillStyle = `hsl(43, 92%, ${l}%)`;
    g.fillRect(0, y, 256, 1);
  }
  g.fillStyle = 'rgba(160,90,20,0.25)';
  for (let y = 0; y < 256; y += 21) g.fillRect(0, y + r() * 4, 256, 2);
  return textura(c, true);
}


// Arroz pintado: grãos com sombra própria, usados no núcleo das peças (os grãos 3D ficam só no contorno)
function texturaArroz(r) {
  const L = 512;
  const [c, g] = tela(L, L);
  const [cb, gb] = tela(L, L);
  g.fillStyle = '#B9AE97'; g.fillRect(0, 0, L, L);
  gb.fillStyle = '#202020'; gb.fillRect(0, 0, L, L);
  for (let i = 0; i < 1500; i++) {
    const x = r() * L, y = r() * L, a = r() * Math.PI, rx = entre(r, 9, 13), ry = entre(r, 4.2, 5.8);
    for (const dx of [-L, 0, L]) for (const dy of [-L, 0, L]) {
      const cx = x + dx, cy = y + dy;
      if (cx < -20 || cx > L + 20 || cy < -20 || cy > L + 20) continue;
      g.save(); g.translate(cx, cy); g.rotate(a);
      const rg = g.createRadialGradient(-rx * 0.25, -ry * 0.35, 0, 0, 0, rx);
      const claro = entre(r, 0, 1);
      rg.addColorStop(0, claro > 0.3 ? '#FFFEF9' : '#F7F3E8');
      rg.addColorStop(0.6, '#F1EBDD');
      rg.addColorStop(1, '#CFC6B1');
      g.fillStyle = rg;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fill();
      g.restore();
      gb.save(); gb.translate(cx, cy); gb.rotate(a);
      const rb = gb.createRadialGradient(0, 0, 0, 0, 0, rx);
      rb.addColorStop(0, '#FFFFFF'); rb.addColorStop(0.7, '#B0B0B0'); rb.addColorStop(1, '#404040');
      gb.fillStyle = rb; gb.beginPath(); gb.ellipse(0, 0, rx, ry, 0, 0, 7); gb.fill();
      gb.restore();
    }
  }
  return [textura(c, true), textura(cb, false)];
}
// a textura cobre ~7 unidades; repetir conforme o tamanho real da superfície
const ESCALA_ARROZ = 7;
function materialArroz(base, su, sv) {
  const m = base.clone();
  m.map = base.map.clone(); m.map.repeat.set(su / ESCALA_ARROZ, sv / ESCALA_ARROZ); m.map.needsUpdate = true;
  m.bumpMap = base.bumpMap.clone(); m.bumpMap.repeat.copy(m.map.repeat); m.bumpMap.needsUpdate = true;
  return m;
}

// ---------- materiais (partilhados por todas as peças) ----------
export function criarMateriais(r) {
  const [salmao, salmaoRelevo] = texturaPeixe('salmao', r);
  const [atum, atumRelevo] = texturaPeixe('atum', r);
  const [nori, noriRelevo] = texturaNori(r);
  const [arroz, arrozRelevo] = texturaArroz(r);
  return {
    arroz: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.7 }),
    nucleoArroz: new THREE.MeshPhysicalMaterial({ map: arroz, bumpMap: arrozRelevo, bumpScale: 2.2, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4, envMapIntensity: 0.7 }),
    salmao: new THREE.MeshPhysicalMaterial({ map: salmao, bumpMap: salmaoRelevo, bumpScale: 1.2, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.22, sheen: 0.4, sheenRoughness: 0.4, sheenColor: new THREE.Color('#ffc3a3') }),
    atum: new THREE.MeshPhysicalMaterial({ map: atum, bumpMap: atumRelevo, bumpScale: 0.8, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.3, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color('#b0404c') }),
    nori: new THREE.MeshPhysicalMaterial({ map: nori, bumpMap: noriRelevo, bumpScale: 2, roughness: 0.72, sheen: 0.8, sheenRoughness: 0.45, sheenColor: new THREE.Color('#5d6e48'), side: THREE.DoubleSide }),
    abacate: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.3 }),
    queijo: new THREE.MeshStandardMaterial({ color: '#F3EEE2', roughness: 0.62 }),
    pepino: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }),
    tamago: new THREE.MeshPhysicalMaterial({ map: texturaTamago(r), roughness: 0.5, clearcoat: 0.2 }),
    ovas: new THREE.MeshPhysicalMaterial({ color: '#FF5A14', emissive: '#7a1800', emissiveIntensity: 0.55, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.4, specularIntensity: 1 }),
    sesamo: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
  };
}

// ---------- arroz, grão a grão ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0);
const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _rot = new THREE.Matrix4();

// qualidade dos grãos: menos faces no telemóvel
let SEG = [8, 6];
export function definirQualidade(alta) { SEG = alta ? [8, 6] : [6, 4]; }

// grãos espalhados por uma superfície: amostra(r) devolve [ponto, normal].
// Escreve tudo de uma vez em arrays (sem clonar geometrias), para ser rápido.
const _nm = new THREE.Matrix3(), _v = new THREE.Vector3();
function graos(n, amostra, r, opc = {}) {
  const base = new THREE.SphereGeometry(1, SEG[0], SEG[1]);
  const bp = base.attributes.position.array, bn = base.attributes.normal.array, bi = base.index.array;
  const nv = bp.length / 3, ni = bi.length;
  const pos = new Float32Array(n * nv * 3), nor = new Float32Array(n * nv * 3), cor = new Float32Array(n * nv * 3);
  const idx = new Uint32Array(n * ni);
  const tam = opc.tamanho || [0.155, 0.072, 0.068];
  for (let i = 0; i < n; i++) {
    const [p, nrm] = amostra(r);
    _t.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(nrm).normalize();
    if (_t.lengthSq() < 0.01) _t.set(1, 0, 0);
    _b.crossVectors(nrm, _t).normalize();
    _rot.makeBasis(_t, nrm, _b);
    _q.setFromRotationMatrix(_rot);
    const k = entre(r, 0.82, 1.15);
    _s.set(tam[0] * k, tam[1] * entre(r, 0.85, 1.1), tam[2] * entre(r, 0.85, 1.1));
    const fundo = entre(r, -0.03, 0.04);
    p.addScaledVector(nrm, fundo);
    _m.compose(p, _q, _s);
    _nm.getNormalMatrix(_m);
    const tom = entre(r, 0.8, 0.94) * (fundo < 0 ? 0.86 : 1), quente = entre(r, 0.01, 0.04);
    const o = i * nv;
    for (let v = 0; v < nv; v++) {
      _v.set(bp[v * 3], bp[v * 3 + 1], bp[v * 3 + 2]).applyMatrix4(_m);
      pos[(o + v) * 3] = _v.x; pos[(o + v) * 3 + 1] = _v.y; pos[(o + v) * 3 + 2] = _v.z;
      _v.set(bn[v * 3], bn[v * 3 + 1], bn[v * 3 + 2]).applyMatrix3(_nm).normalize();
      nor[(o + v) * 3] = _v.x; nor[(o + v) * 3 + 1] = _v.y; nor[(o + v) * 3 + 2] = _v.z;
      cor[(o + v) * 3] = tom; cor[(o + v) * 3 + 1] = tom - quente * 0.6; cor[(o + v) * 3 + 2] = tom - quente * 1.6;
    }
    for (let j = 0; j < ni; j++) idx[i * ni + j] = bi[j] + o;
  }
  base.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// superelipsoide (bloco de arroz do nigiri): forma arredondada, base achatada
function blocoArroz(a, b, c, e = 0.55) {
  const f = (v, d) => Math.sign(v) * Math.pow(Math.abs(v), e) * d;
  const ponto = (d) => {
    const p = new THREE.Vector3(f(d.x, a), f(d.y, b), f(d.z, c));
    if (p.y < 0) p.y *= 0.55;
    return p;
  };
  const geo = new THREE.SphereGeometry(1, 48, 32);
  const pos = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const p = ponto(v); pos.setXYZ(i, p.x, p.y, p.z); }
  geo.computeVertexNormals();
  const amostra = (r) => {
    let d;
    do { d = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.05);
    d.normalize();
    if (d.y < -0.45) d.y = -d.y * 0.4; // quase sem grãos por baixo
    const p = ponto(d);
    const n = new THREE.Vector3(
      Math.sign(p.x) * Math.pow(Math.abs(p.x / a), 2 / e - 1) / a,
      Math.sign(p.y) * Math.pow(Math.abs(p.y / b), 2 / e - 1) / b,
      Math.sign(p.z) * Math.pow(Math.abs(p.z / c), 2 / e - 1) / c).normalize();
    return [p, n];
  };
  return [geo, amostra];
}

// Laje com bordos arredondados e muitos vértices em todo o comprimento (para poder dobrar).
// Superelipsoide com expoentes por eixo: quase retangular em planta, bordos redondos na espessura.
function laje(comp, esp, larg, ex = 0.18, ey = 0.7, ez = 0.3) {
  const geo = new THREE.SphereGeometry(1, 96, 48);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const f = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < pos.count; i++) {
    const x = f(pos.getX(i), ex) * comp / 2, y = f(pos.getY(i), ey) * esp / 2, z = f(pos.getZ(i), ez) * larg / 2;
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, x / comp + 0.5, z / larg + 0.5);
  }
  return geo;
}

// ---------- fatia de peixe dobrada sobre o arroz ----------
function fatia(comp, larg, esp, dobra, corte = 0.28) {
  const geo = laje(comp, esp, larg);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = x / (comp / 2); // -1..1
    z *= 1 - 0.16 * t * t;               // estreita nas pontas
    y *= 1 - 0.35 * t * t;               // mais fina nas pontas
    x += z * corte;                       // corte em bisel, como se corta o peixe
    y -= dobra * t * t;                   // cai sobre o arroz
    y += Math.sin(t * 2.2) * 0.04;        // pequena ondulação
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function corPorRaio(geo, fn) {
  const pos = geo.attributes.position;
  const cores = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
    cores[i * 3] = c.r; cores[i * 3 + 1] = c.g; cores[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return geo;
}

// ---------- peças ----------
// fatia de peixe pousada sobre o arroz: a base segue a forma do arroz e cai para lá dele
function fatiaSobre(comp, larg, esp, a, b, c, n, corte = 0.26) {
  const geo = laje(comp, esp, larg);
  const pos = geo.attributes.position;
  // a base do peixe é uma cúpula mais larga e mais redonda que o arroz: fica sempre por cima dele
  // e, para lá do arroz, cai só um pouco, como o peixe verdadeiro
  const A = a * 1.35, C = c * 1.35, nb = 2.6;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = x / (comp / 2);
    z *= 1 - 0.05 * t * t;
    x += z * corte;
    const h = 1 - Math.pow(Math.abs(x / A), nb) - Math.pow(Math.abs(z / C), nb);
    const base = h > 0 ? b * Math.pow(h, 1 / nb) : -0.16 * Math.sqrt(-h);
    const grosso = esp * (1 - 0.22 * t * t);
    const s = (y + esp / 2) / esp; // 0 = por baixo, 1 = por cima
    pos.setXYZ(i, x, base + 0.015 + s * grosso + Math.sin(t * 2.4 + z) * 0.02, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function nigiri(M, r, peixe) {
  const g = new THREE.Group();
  const a = 1.45, b = 0.56, c = 0.74, e = 0.55;
  const [nucleo, amostra] = blocoArroz(a, b, c, e);
  const arroz = new THREE.Mesh(nucleo, materialArroz(M.nucleoArroz, 6.5, 3.2));
  g.add(arroz);
  // grãos só onde se vêem: lados e baixo (o topo fica tapado pelo peixe)
  const visivel = (rr) => { let p; do { p = amostra(rr); } while (p[1].y > 0.55); return p; };
  g.add(new THREE.Mesh(graos(300, visivel, r), M.arroz));
  g.add(new THREE.Mesh(fatiaSobre(4.1, 1.85, 0.36, a, b, c, 2 / e), peixe));
  g.position.y = -0.15;
  return g;
}

function tamago(M, r) {
  const g = new THREE.Group();
  const [nucleo, amostra] = blocoArroz(1.45, 0.52, 0.7);
  g.add(new THREE.Mesh(nucleo, materialArroz(M.nucleoArroz, 6.5, 3.2)));
  const visivel = (rr) => { let p; do { p = amostra(rr); } while (p[1].y > 0.6); return p; };
  g.add(new THREE.Mesh(graos(260, visivel, r), M.arroz));
  const bloco = new THREE.Mesh(new RoundedBoxGeometry(3.6, 0.62, 1.7, 4, 0.12), M.tamago);
  bloco.position.y = 0.8;
  g.add(bloco);
  // cinta de nori à volta do meio
  const fora = new THREE.Shape();
  const w = 1.92, h = 1.42, rr = 0.18;
  fora.moveTo(-w / 2 + rr, -h / 2); fora.lineTo(w / 2 - rr, -h / 2); fora.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + rr);
  fora.lineTo(w / 2, h / 2 - rr); fora.quadraticCurveTo(w / 2, h / 2, w / 2 - rr, h / 2); fora.lineTo(-w / 2 + rr, h / 2);
  fora.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - rr); fora.lineTo(-w / 2, -h / 2 + rr); fora.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + rr, -h / 2);
  const dentro = new THREE.Path();
  const wi = w - 0.07, hi = h - 0.07;
  dentro.moveTo(-wi / 2, -hi / 2); dentro.lineTo(-wi / 2, hi / 2); dentro.lineTo(wi / 2, hi / 2); dentro.lineTo(wi / 2, -hi / 2); dentro.lineTo(-wi / 2, -hi / 2);
  fora.holes.push(dentro);
  const cinta = new THREE.Mesh(new THREE.ExtrudeGeometry(fora, { depth: 0.7, bevelEnabled: false, curveSegments: 6 }), M.nori);
  cinta.rotation.y = Math.PI / 2;
  cinta.position.set(-0.35, 0.38, 0);
  g.add(cinta);
  g.position.y = -0.35;
  return g;
}

function sashimi(M, r) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(fatia(3.2, 1.5, 0.55, 0.18, 0.4), M.salmao);
    f.position.set(i * 0.62 - 0.62, 0.05 + i * 0.06, i * 0.08);
    f.rotation.set(0, i * 0.06, -0.42 + i * 0.05);
    g.add(f);
  }
  return g;
}

// rolos: tampas de arroz com grãos, nori por fora (hosomaki) ou arroz e sésamo por fora (uramaki)
function anel(rIn, rOut, y) {
  return (rr) => {
    const a = rr() * Math.PI * 2, rad = Math.sqrt(entre(rr, rIn * rIn, rOut * rOut));
    const s = rr() < 0.5 ? 1 : -1;
    return [new THREE.Vector3(Math.cos(a) * rad, y * s, Math.sin(a) * rad), new THREE.Vector3(0, s, 0)];
  };
}

function hosomaki(M, r) {
  const g = new THREE.Group();
  const R = 1.08, H = 1.35;
  const nori = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 48, 1, true), M.nori);
  const nucleo = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.04, R - 0.04, H - 0.06, 40), materialArroz(M.nucleoArroz, 2 * R, 2 * R));
  const recheio = new THREE.Mesh(new RoundedBoxGeometry(0.62, H - 0.02, 0.62, 2, 0.06), M.salmao);
  recheio.rotation.y = 0.4;
  const amostra = (rr) => { let p; do { p = anel(0.2, R - 0.08, H / 2 - 0.02)(rr); } while (Math.abs(p[0].x) < 0.42 && Math.abs(p[0].z) < 0.42); return p; };
  g.add(nori, nucleo, recheio, new THREE.Mesh(graos(120, amostra, r, { tamanho: [0.14, 0.06, 0.065] }), M.arroz));
  return g;
}

function uramaki(M, r) {
  const g = new THREE.Group();
  const R = 1.5, H = 1.45, Rn = 0.98;
  const nucleo = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.05, R - 0.05, H - 0.06, 56), materialArroz(M.nucleoArroz, 2 * Math.PI * R, H));
  const nori = new THREE.Mesh(new THREE.CylinderGeometry(Rn, Rn, H - 0.02, 48, 1, true), M.nori);
  const dentro = new THREE.Mesh(new THREE.CylinderGeometry(Rn - 0.03, Rn - 0.03, H - 0.07, 40), materialArroz(M.nucleoArroz, 2 * Rn, 2 * Rn));
  // recheio: salmão, abacate e queijo creme, a atravessar o rolo
  const salmao = new THREE.Mesh(new RoundedBoxGeometry(0.9, H, 0.5, 2, 0.05), M.salmao);
  salmao.position.set(-0.05, 0, 0.28);
  const queijo = new THREE.Mesh(new RoundedBoxGeometry(0.8, H - 0.005, 0.32, 2, 0.05), M.queijo);
  queijo.position.set(0.05, 0, -0.18);
  const abacateGeo = corPorRaio(new THREE.CylinderGeometry(0.42, 0.42, H - 0.01, 24, 1, false, 0, Math.PI), (x, y, z, c) => {
    const d = Math.min(1, Math.hypot(x, z) / 0.42);
    c.set('#D7DC74').lerp(new THREE.Color('#4F7D24'), Math.pow(d, 3));
  });
  const abacate = new THREE.Mesh(abacateGeo, M.abacate);
  abacate.position.set(0.25, 0, -0.55);
  abacate.rotation.y = Math.PI;
  g.add(nucleo, nori, dentro, salmao, queijo, abacate);
  // grãos: por fora (lado do cilindro) e nas duas tampas
  const lado = (rr) => { const a = rr() * Math.PI * 2, y = entre(rr, -H / 2 + 0.05, H / 2 - 0.05); return [new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R), new THREE.Vector3(Math.cos(a), 0, Math.sin(a))]; };
  const tampas = anel(Rn + 0.06, R - 0.04, H / 2 - 0.03);
  const tampasDentro = (rr) => { let p; do { p = anel(0.1, Rn - 0.06, H / 2 - 0.035)(rr); } while (Math.hypot(p[0].x - 0, p[0].z - 0) < 0.75 && p[0].z > -0.95); return p; };
  g.add(new THREE.Mesh(graos(460, lado, r, { tamanho: [0.125, 0.056, 0.052] }), M.arroz));
  g.add(new THREE.Mesh(graos(120, tampas, r, { tamanho: [0.14, 0.06, 0.065] }), M.arroz));
  g.add(new THREE.Mesh(graos(24, tampasDentro, r, { tamanho: [0.14, 0.06, 0.065] }), M.arroz));
  // sésamo branco e preto por cima do arroz
  const base = new THREE.SphereGeometry(1, 6, 4), lista = [];
  for (let i = 0; i < 140; i++) {
    const [p, n] = lado(r);
    const sg = base.clone();
    _t.set(0, 1, 0).cross(n).normalize(); _b.crossVectors(n, _t);
    _rot.makeBasis(_t, n, _b); _q.setFromRotationMatrix(_rot).multiply(new THREE.Quaternion().setFromAxisAngle(n, r() * Math.PI));
    p.addScaledVector(n, 0.065);
    _m.compose(p, _q, _s.set(0.08, 0.026, 0.048));
    sg.applyMatrix4(_m);
    const preto = r() < 0.3, cs = new Float32Array(sg.attributes.position.count * 3);
    for (let v = 0; v < cs.length; v += 3) { if (preto) { cs[v] = 0.06; cs[v + 1] = 0.05; cs[v + 2] = 0.045; } else { cs[v] = 0.93; cs[v + 1] = 0.84; cs[v + 2] = 0.62; } }
    sg.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    lista.push(sg);
  }
  g.add(new THREE.Mesh(mergeGeometries(lista), M.sesamo));
  return g;
}

function gunkan(M, r) {
  const g = new THREE.Group();
  const nori = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.25, 48, 1, true), M.nori);
  nori.scale.set(1.3, 1, 0.95);
  const arroz = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.9, 40), materialArroz(M.nucleoArroz, 6, 2));
  arroz.scale.set(1.3, 1, 0.95);
  arroz.position.y = -0.17;
  g.add(nori, arroz);
  // ovas de salmão em monte
  const base = new THREE.SphereGeometry(0.17, 14, 10), lista = [];
  for (let i = 0; i < 34; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    const x = Math.cos(a) * d * 1.12, z = Math.sin(a) * d * 0.78;
    const y = 0.36 + (1 - d) * 0.32 + r() * 0.12;
    const o = base.clone();
    o.scale(1, entre(r, 0.9, 1), 1);
    o.translate(x, y, z);
    lista.push(o);
  }
  g.add(new THREE.Mesh(mergeGeometries(lista), M.ovas));
  return g;
}

function temaki(M, r) {
  const g = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(1.25, 3.6, 56, 12, true);
  const pos = coneGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const subida = (y + 1.8) / 3.6;                    // 0 na ponta, 1 na boca
    // boca em bisel: um lado mais alto que o outro
    if (subida > 0.98) y += Math.cos(Math.atan2(z, x)) * 0.45;
    x += Math.pow(1 - subida, 2) * 0.25;               // ponta ligeiramente torta
    pos.setXYZ(i, x, y, z);
  }
  coneGeo.computeVertexNormals();
  const cone = new THREE.Mesh(coneGeo, M.nori);
  cone.rotation.x = Math.PI;
  g.add(cone);
  const topo = 1.75;
  const arroz = new THREE.Mesh(new THREE.SphereGeometry(1.08, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), materialArroz(M.nucleoArroz, 6.8, 3.4));
  arroz.scale.set(1, 0.45, 1);
  arroz.position.y = topo - 0.25;
  g.add(arroz);
  const cupula = (rr) => {
    let d; do { d = new THREE.Vector3(rr() * 2 - 1, rr(), rr() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.2);
    d.normalize();
    return [new THREE.Vector3(d.x * 1.08, topo - 0.25 + d.y * 0.49, d.z * 1.08), new THREE.Vector3(d.x, d.y / 0.45, d.z).normalize()];
  };
  g.add(new THREE.Mesh(graos(150, cupula, r), M.arroz));
  // salmão e pepino a sair inclinados, como num temaki de verdade
  for (let i = 0; i < 2; i++) {
    const sal = new THREE.Mesh(fatia(2.3, 0.7, 0.4, 0.05, 0.08), M.salmao);
    sal.rotation.set(0.15 + i * 0.25, 0.5 + i * 1.6, 1.05 - i * 0.15);
    sal.position.set(-0.2 + i * 0.35, topo + 0.55, 0.15 - i * 0.3);
    g.add(sal);
  }
  const pepGeo = corPorRaio(new RoundedBoxGeometry(0.22, 1.7, 0.22, 2, 0.04), (x, y, z, c) => c.set(Math.abs(x) > 0.08 || Math.abs(z) > 0.08 ? '#3F7B2A' : '#C8E3A2'));
  for (let i = 0; i < 2; i++) {
    const pe = new THREE.Mesh(pepGeo, M.pepino);
    pe.rotation.set(0.25, i * 0.8, -0.55 + i * 0.3);
    pe.position.set(0.45 + i * 0.15, topo + 0.5, -0.25 + i * 0.35);
    g.add(pe);
  }
  g.scale.setScalar(0.85);
  return g;
}

export const TIPOS = ['nigiriSalmao', 'uramaki', 'nigiriAtum', 'gunkan', 'hosomaki', 'temaki', 'sashimi', 'tamago'];

const FABRICA = {
  nigiriSalmao: (M, r) => nigiri(M, r, M.salmao),
  nigiriAtum: (M, r) => nigiri(M, r, M.atum),
  tamago, sashimi, hosomaki, uramaki, gunkan, temaki,
};
export function criarPeca(tipo, M, r) { return FABRICA[tipo](M, r); }

export function criarPecas(M, r) {
  return {
    nigiriSalmao: nigiri(M, r, M.salmao),
    nigiriAtum: nigiri(M, r, M.atum),
    tamago: tamago(M, r),
    sashimi: sashimi(M, r),
    hosomaki: hosomaki(M, r),
    uramaki: uramaki(M, r),
    gunkan: gunkan(M, r),
    temaki: temaki(M, r),
  };
}
