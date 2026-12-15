// Chuva de sushi do All You Can Eat (Focus).
// Fotografias das peças (geradas no Higgsfield, sem fundo) a cair devagar, com um leve balanço.
// Cada peça é uma imagem movida só com transform (corre na placa gráfica, sem redesenhar).

// 19 peças; cada visita carrega só as que vai mostrar, escolhidas ao acaso.
const PECAS = [
  'nigiri-salmao', 'uramaki', 'nigiri-atum', 'gunkan', 'hosomaki', 'temaki',
  'sashimi', 'nigiri-braseado', 'ebi', 'uramaki-topo', 'nigiri-salmao-lado', 'hosomaki-topo',
  'hot-roll', 'sashimi-atum', 'unagi', 'futomaki', 'nigiri-robalo',
  'flor-salmao', 'tamago',
];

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
    pecas.push({ el, k, x: 0, y: 0, prof: 0, tam: 0, vel: 0, ang: 0, bal: 0, fase: r() * 6.28, freq: 0.5 + r() * 0.5 });
  }

  let L = 1, A = 1, base = 160;
  function medir() {
    L = Math.max(1, palco.clientWidth); A = Math.max(1, palco.clientHeight);
    base = Math.max(110, Math.min(240, L * (opc.largo ? 0.26 : 0.34)));
  }
  function colocar(p, inicio) {
    p.prof = r();                                     // 0 = longe (pequena e lenta), 1 = perto
    p.tam = base * (0.62 + p.prof * 0.5);
    const w = p.tam * p.k;
    const esq = opc.largo ? L * 0.1 : -w * 0.15, dir = L - w * 0.85;
    p.x = esq + r() * Math.max(10, dir - esq);
    p.y = inicio ? r() * (A + p.tam) - p.tam : -p.tam - r() * A * 0.6;
    p.vel = 38 + p.prof * 52 + r() * 14;              // píxeis por segundo
    p.ang = (r() - 0.5) * 50;                         // inclinação de base, em graus
    p.bal = 6 + r() * 12;                             // quanto balança
    p.el.style.width = (p.tam * p.k).toFixed(0) + 'px';
    p.el.style.zIndex = String(Math.round(p.prof * 10));
  }
  medir();
  for (const p of pecas) colocar(p, true);

  let t = 0, ultimo = 0, ligado = false, pedido = 0;
  function desenhar() {
    for (const p of pecas) {
      const rot = p.ang + Math.sin(t * p.freq + p.fase) * p.bal;
      const vira = 0.9 + 0.1 * Math.cos(t * p.freq * 0.8 + p.fase); // leve volta em 3D
      const dx = Math.sin(t * 0.6 + p.fase) * 10;
      p.el.style.transform = `translate3d(${(p.x + dx).toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scaleX(${vira.toFixed(3)})`;
    }
  }
  function passo(dt) {
    t += dt;
    for (const p of pecas) {
      p.y += p.vel * dt;
      if (p.y > A + 10) colocar(p, false);
    }
  }
  function ciclo(agora) {
    if (!ligado) return;
    const dt = Math.min(0.05, ultimo ? (agora - ultimo) / 1000 : 0.016);
    ultimo = agora;
    passo(dt);
    desenhar();
    pedido = requestAnimationFrame(ciclo);
  }

  const ro = new ResizeObserver(() => { medir(); for (const p of pecas) { p.tam = base * (0.62 + p.prof * 0.5); p.el.style.width = (p.tam * p.k).toFixed(0) + 'px'; } desenhar(); });
  ro.observe(palco);
  desenhar();

  return {
    ligar() { if (opc.parado || ligado) return; ligado = true; ultimo = 0; pedido = requestAnimationFrame(ciclo); },
    desligar() { ligado = false; cancelAnimationFrame(pedido); },
    destruir() { this.desligar(); ro.disconnect(); for (const p of pecas) p.el.remove(); },
  };
}
