// Chuva de sushi do All You Can Eat (Focus).
// Fotografias das peças (geradas no Higgsfield, sem fundo) a cair devagar, com um leve balanço.
// As peças não se sobrepõem: quando uma apanha outra, bate, ressalta e escorrega para o lado.
// Cada peça é uma imagem movida só com transform (corre na placa gráfica, sem redesenhar).

// 19 peças; cada visita carrega só as que vai mostrar, escolhidas ao acaso.
const PECAS = [
  'nigiri-salmao', 'uramaki', 'nigiri-atum', 'gunkan', 'hosomaki', 'temaki',
  'sashimi', 'nigiri-braseado', 'ebi', 'uramaki-topo', 'nigiri-salmao-lado', 'hosomaki-topo',
  'hot-roll', 'sashimi-atum', 'unagi', 'futomaki', 'nigiri-robalo',
  'flor-salmao', 'tamago',
];

const GRAU = Math.PI / 180;

function aleatorio(semente) {
  let a = semente >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function carregar(nome) {
  return new Promise((ok) => {
    const img = new Image();
    img.decoding = 'async';
    img.alt = '';
    img.draggable = false;
    img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => ok(img));
    img.onerror = () => ok(null);
    img.src = new URL('../img/sushi/' + nome + '.webp', import.meta.url).href;
  });
}

// Forma de cada peça para as colisões: alguns círculos por dentro do recorte (lidos da transparência
// da fotografia), em frações da largura, a partir do centro. Cobrem quase toda a peça sem sair dela.
function forma(img) {
  const nw = img.naturalWidth || 1, nh = img.naturalHeight || 1;
  const G = 32;                                         // células no lado maior
  const cw = nw >= nh ? G : Math.max(4, Math.round(G * nw / nh));
  const ch = nw >= nh ? Math.max(4, Math.round(G * nh / nw)) : G;
  let alfa = null;
  try {
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, cw, ch);
    alfa = x.getImageData(0, 0, cw, ch).data;
  } catch (e) { /* sem leitura: fica uma elipse aproximada */ }
  if (!alfa) {
    return { circ: [{ x: 0, y: 0, r: 0.47 * Math.min(1, nh / nw) }], razao: nh / nw };
  }
  const opaco = (i, j) => i >= 0 && j >= 0 && i < cw && j < ch && alfa[(j * cw + i) * 4 + 3] > 110;
  const cheio = [], vazio = [];
  // só contam as células vazias encostadas à peça (as mais próximas estão sempre na borda),
  // incluindo a moldura à volta da imagem
  for (let j = -1; j <= ch; j++) for (let i = -1; i <= cw; i++) {
    if (opaco(i, j)) { cheio.push([i + 0.5, j + 0.5]); continue; }
    if (opaco(i - 1, j) || opaco(i + 1, j) || opaco(i, j - 1) || opaco(i, j + 1)) vazio.push([i + 0.5, j + 0.5]);
  }
  if (!cheio.length) return { circ: [{ x: 0, y: 0, r: 0.45 * Math.min(1, nh / nw) }], razao: nh / nw };
  const dist = cheio.map(([a, b]) => {
    let m = Infinity;
    for (const [u, v] of vazio) { const d = (a - u) * (a - u) + (b - v) * (b - v); if (d < m) m = d; }
    return Math.sqrt(m);
  });
  const coberto = new Uint8Array(cheio.length);
  const circ = [];
  let feitos = 0;
  while (circ.length < 14 && feitos < cheio.length * 0.985) {
    let k = -1, melhor = 0;
    for (let q = 0; q < cheio.length; q++) if (!coberto[q] && dist[q] > melhor) { melhor = dist[q]; k = q; }
    if (k < 0 || melhor < 1.2) break;
    const [a, b] = cheio[k], r = melhor - 0.3;
    circ.push({ x: a, y: b, r });
    for (let q = 0; q < cheio.length; q++) {
      if (coberto[q]) continue;
      const dx = cheio[q][0] - a, dy = cheio[q][1] - b;
      if (dx * dx + dy * dy <= (r + 0.6) * (r + 0.6)) { coberto[q] = 1; feitos++; }
    }
  }
  if (!circ.length) return { circ: [{ x: 0, y: 0, r: 0.45 * Math.min(1, nh / nw) }], razao: nh / nw };
  // passa para frações da largura, com o centro da imagem como origem
  return {
    razao: nh / nw,
    circ: circ.map((c) => ({ x: (c.x - cw / 2) / cw, y: (c.y - ch / 2) / cw, r: c.r / cw })),
  };
}

/**
 * palco: elemento onde as peças caem (position:absolute; ocupa o espaço da chuva)
 * opc.pecas: quantas peças; opc.parado: true = ficam paradas (reduzir movimento); opc.largo: computador
 */
export async function iniciarChuva(palco, opc = {}) {
  const r = aleatorio(opc.semente || Math.floor(Math.random() * 4294967295));
  const n = Math.max(1, opc.pecas || 12);
  // Baralha a lista e fica com as primeiras n: peças diferentes em cada visita, sem repetir.
  const lista = PECAS.slice();
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  const fotos = (await Promise.all(lista.slice(0, n).map(carregar))).filter(Boolean);
  if (!fotos.length) return null;

  const pecas = [];
  for (let i = 0; i < n; i++) {
    const foto = fotos[i % fotos.length];
    const el = foto.cloneNode();
    el.className = 'peca';
    el.setAttribute('aria-hidden', 'true');
    palco.appendChild(el);
    // Peças altas (temaki) ou compridas (sashimi): a largura compensa para todas terem o mesmo "peso".
    const k = Math.min(1.35, Math.max(0.7, Math.sqrt((foto.naturalWidth || 1) / (foto.naturalHeight || 1))));
    pecas.push({
      el, k, f: forma(foto),
      W: 1, H: 1, m: 1, I: 1, Rb: 1, circ: [],
      x: 0, y: 0, vx: 0, vy: 0, th: 0, w: 0, th0: 0, bal: 0, vt: 0, prof: 0,
      fase: r() * 6.28, freq: 0.5 + r() * 0.5,
    });
  }

  let L = 1, A = 1, base = 160, esq = 0, dir = 1;
  function medir() {
    L = Math.max(1, palco.clientWidth); A = Math.max(1, palco.clientHeight);
    base = Math.max(110, Math.min(240, L * (opc.largo ? 0.26 : 0.34)));
    esq = opc.largo ? L * 0.1 : 0; dir = L;
  }
  function tamanho(p) {
    p.W = base * (0.62 + p.prof * 0.5) * p.k;
    p.H = p.W * p.f.razao;
    p.m = p.W * p.H / 1e4;
    p.I = p.m * (p.W * p.W + p.H * p.H) / 12;
    p.circ = p.f.circ.map((c) => ({ x: c.x * p.W, y: c.y * p.W, r: c.r * p.W, wx: 0, wy: 0 }));
    p.Rb = Math.max(...p.circ.map((c) => Math.hypot(c.x, c.y) + c.r));
    p.el.style.width = p.W.toFixed(0) + 'px';
    p.el.style.zIndex = String(Math.round(p.prof * 10));
  }
  // círculos da peça na posição e rotação atuais
  function mundo(p) {
    const c = Math.cos(p.th), s = Math.sin(p.th);
    for (const q of p.circ) { q.wx = p.x + q.x * c - q.y * s; q.wy = p.y + q.x * s + q.y * c; }
  }
  // a peça cabe aqui sem tocar em nenhuma outra (com uma pequena folga)?
  function livre(p) {
    mundo(p);
    for (const o of pecas) {
      if (o === p || !o.vivo) continue;
      if (Math.hypot(o.x - p.x, o.y - p.y) >= o.Rb + p.Rb + 6) continue;
      for (const qa of p.circ) for (const qb of o.circ) {
        if (Math.hypot(qb.wx - qa.wx, qb.wy - qa.wy) < qa.r + qb.r + 6) return false;
      }
    }
    return true;
  }
  function colocar(p, inicio) {
    p.vivo = false;
    p.prof = r();                                       // 0 = pequena e lenta, 1 = grande e mais rápida
    tamanho(p);
    p.vt = 38 + p.prof * 52 + r() * 14;                 // velocidade de queda, píxeis por segundo
    p.vx = 0; p.vy = p.vt; p.w = 0;
    p.th0 = (r() - 0.5) * 50 * GRAU;                    // inclinação de base
    p.th = p.th0;
    p.bal = (6 + r() * 12) * GRAU;                      // quanto balança
    const a = esq + p.Rb * 0.8, b = Math.max(a + 1, dir - p.Rb * 0.8);
    let topo = inicio ? A : -p.Rb;
    for (let tent = 0; tent < 60; tent++) {
      p.x = a + r() * (b - a);
      p.y = inicio ? -p.Rb * 0.5 + r() * (A + p.Rb * 0.5) : topo - r() * A * 0.3;
      if (livre(p)) break;
      if (!inicio && tent % 12 === 11) topo -= p.Rb;    // se não houver espaço, nasce mais acima
      if (inicio && tent > 40) p.y = -p.Rb - r() * A;
    }
    mundo(p);
    p.vivo = true;
  }
  medir();
  for (const p of pecas) p.vivo = false;
  for (const p of pecas) colocar(p, true);

  const E = 0.35, ATRITO = 0.3, FOLGA = 4;
  let choques = 0;
  function bater(a, b) {
    if (Math.hypot(b.x - a.x, b.y - a.y) >= a.Rb + b.Rb) return;
    // o par de círculos mais enterrado
    let pen = 0, ca = null, cb = null;
    for (const qa of a.circ) for (const qb of b.circ) {
      const d = qa.r + qb.r + FOLGA - Math.hypot(qb.wx - qa.wx, qb.wy - qa.wy);
      if (d > pen) { pen = d; ca = qa; cb = qb; }
    }
    if (!ca) return;
    let nx = cb.wx - ca.wx, ny = cb.wy - ca.wy;
    const d = Math.hypot(nx, ny) || 1e-6;
    nx /= d; ny /= d;
    // separa as duas peças (a mais leve mexe-se mais)
    const ia = 1 / a.m, ib = 1 / b.m, soma = ia + ib;
    a.x -= nx * pen * ia / soma; a.y -= ny * pen * ia / soma;
    b.x += nx * pen * ib / soma; b.y += ny * pen * ib / soma;
    // ponto de contacto e choque com rotação
    const px = ca.wx + nx * ca.r, py = ca.wy + ny * ca.r;
    const rax = px - a.x, ray = py - a.y, rbx = px - b.x, rby = py - b.y;
    const vax = a.vx - a.w * ray, vay = a.vy + a.w * rax;
    const vbx = b.vx - b.w * rby, vby = b.vy + b.w * rbx;
    const vrel = (vbx - vax) * nx + (vby - vay) * ny;
    if (vrel < 0) {
      choques++;
      const ran = rax * ny - ray * nx, rbn = rbx * ny - rby * nx;
      const j = -(1 + E) * vrel / (soma + ran * ran / a.I + rbn * rbn / b.I);
      a.vx -= j * nx * ia; a.vy -= j * ny * ia; a.w -= ran * j / a.I;
      b.vx += j * nx * ib; b.vy += j * ny * ib; b.w += rbn * j / b.I;
      // atrito no contacto: faz a peça rodar ao raspar na outra
      const tx = -ny, ty = nx;
      const vt = (vbx - vax) * tx + (vby - vay) * ty;
      const rat = rax * ty - ray * tx, rbt = rbx * ty - rby * tx;
      let jt = -vt / (soma + rat * rat / a.I + rbt * rbt / b.I);
      jt = Math.max(-ATRITO * j, Math.min(ATRITO * j, jt));
      a.vx -= jt * tx * ia; a.vy -= jt * ty * ia; a.w -= rat * jt / a.I;
      b.vx += jt * tx * ib; b.vy += jt * ty * ib; b.w += rbt * jt / b.I;
      if (Math.abs(nx) < 0.75) {
        const cima = a.y < b.y ? a : b, baixo = cima === a ? b : a;
        // a de cima perde velocidade com a pancada, para não voltar a apanhar a outra e se colarem
        cima.vt = Math.min(cima.vt, baixo.vt * 0.85);
        // choque quase a direito (uma em cima da outra): a de cima escorrega para o lado
        if (Math.abs(nx) < 0.45) {
          let lado = Math.sign(cima.x - baixo.x);
          if (Math.abs(cima.x - baixo.x) < 4) lado = r() < 0.5 ? -1 : 1;
          // se desse lado só há parede, vai para o outro
          if (lado < 0 && cima.x - cima.Rb < esq + 20) lado = 1;
          else if (lado > 0 && cima.x + cima.Rb > dir - 20) lado = -1;
          const empurra = 55 + Math.min(90, -vrel * 0.8);
          cima.vx += lado * empurra;
          baixo.vx -= lado * empurra * 0.35 * cima.m / baixo.m;
        }
      }
    }
    mundo(a); mundo(b);
  }

  let t = 0, ultimo = 0, ligado = false, pedido = 0;
  function desenhar() {
    for (const p of pecas) {
      const vira = 0.92 + 0.08 * Math.cos(t * p.freq * 0.8 + p.fase); // leve volta em 3D
      p.el.style.transform = `translate3d(${(p.x - p.W / 2).toFixed(1)}px, ${(p.y - p.H / 2).toFixed(1)}px, 0) rotate(${p.th.toFixed(4)}rad) scaleX(${vira.toFixed(3)})`;
    }
  }
  function mover(dt) {
    t += dt;
    for (const p of pecas) {
      // volta devagar à velocidade de queda e a um balanço suave
      p.vy += (p.vt - p.vy) * Math.min(1, 1.6 * dt);
      p.vx += (Math.sin(t * 0.6 + p.fase) * 9 - p.vx) * Math.min(1, 0.7 * dt);
      const alvo = p.th0 + Math.sin(t * p.freq + p.fase) * p.bal;
      p.w += ((alvo - p.th) * 4 - p.w * 1.6) * dt;
      p.w = Math.max(-4, Math.min(4, p.w));
      p.x += p.vx * dt; p.y += p.vy * dt; p.th += p.w * dt;
      // nunca vira de pernas para o ar
      const lim = 55 * GRAU;
      if (p.th > p.th0 + lim) { p.th = p.th0 + lim; p.w = Math.min(0, p.w); }
      if (p.th < p.th0 - lim) { p.th = p.th0 - lim; p.w = Math.max(0, p.w); }
      mundo(p);
    }
    for (let volta = 0; volta < 2; volta++) {
      for (let i = 0; i < pecas.length; i++) for (let j = i + 1; j < pecas.length; j++) bater(pecas[i], pecas[j]);
    }
    for (const p of pecas) {
      // paredes dos lados: ressalta
      let minx = Infinity, maxx = -Infinity;
      for (const q of p.circ) { minx = Math.min(minx, q.wx - q.r); maxx = Math.max(maxx, q.wx + q.r); }
      if (minx < esq) { p.x += esq - minx; p.vx = Math.abs(p.vx) * 0.4; mundo(p); }
      else if (maxx > dir) { p.x -= maxx - dir; p.vx = -Math.abs(p.vx) * 0.4; mundo(p); }
      if (p.y - p.Rb > A + 10) colocar(p, false);
    }
  }
  function ciclo(agora) {
    if (!ligado) return;
    const dt = Math.min(0.05, ultimo ? (agora - ultimo) / 1000 : 0.016);
    ultimo = agora;
    const passos = dt > 0.02 ? 2 : 1;
    for (let s = 0; s < passos; s++) mover(dt / passos);
    desenhar();
    pedido = requestAnimationFrame(ciclo);
  }

  const ro = new ResizeObserver(() => {
    const L0 = L;
    medir();
    for (const p of pecas) { p.x = esq + (p.x - (opc.largo ? L0 * 0.1 : 0)) * (dir - esq) / Math.max(1, L0 - (opc.largo ? L0 * 0.1 : 0)); tamanho(p); mundo(p); }
    desenhar();
  });
  ro.observe(palco);
  desenhar();

  return {
    ligar() { if (opc.parado || ligado) return; ligado = true; ultimo = 0; pedido = requestAnimationFrame(ciclo); },
    desligar() { ligado = false; cancelAnimationFrame(pedido); },
    destruir() { this.desligar(); ro.disconnect(); for (const p of pecas) p.el.remove(); },
    // para testes: posição e forma de cada peça
    _estado() { return { choques, pecas: pecas.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, th: p.th })) }; },
  };
}
