// Chuva de sushi do All You Can Eat (Focus). Carregado só quando a secção se aproxima do ecrã.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { aleatorio, criarMateriais, criarPeca, criarPecas, definirQualidade, TIPOS } from './pecas.js';

/**
 * palco: elemento onde fica o canvas (ocupa o tamanho do elemento)
 * opc.pecas: quantas peças; opc.parado: true = uma imagem fixa (reduzir movimento);
 * opc.tempo: para testes, desenha só o instante indicado (segundos) e para.
 */
export async function iniciarChuva(palco, opc = {}) {
  // o trabalho é repartido em bocados, para não prender a página enquanto se faz scroll
  const folga = () => new Promise((ok) => (window.requestIdleCallback ? requestIdleCallback(() => ok(), { timeout: 120 }) : setTimeout(ok, 16)));
  const r = aleatorio(opc.semente || 2026);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  palco.appendChild(canvas);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    canvas.remove();
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const cena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  cena.environmentIntensity = 0.85;
  pmrem.dispose();

  const sol = new THREE.DirectionalLight('#fff1dd', 2.4);
  sol.position.set(5, 8, 6);
  const contra = new THREE.DirectionalLight('#d9e6ff', 0.9);
  contra.position.set(-6, 3, -5);
  cena.add(sol, contra, new THREE.HemisphereLight('#fff6e6', '#6b4a1c', 0.35));

  const camara = new THREE.PerspectiveCamera(28, 1, 0.5, 120);
  camara.position.set(0, 0, opc.largo ? 30 : 21); // no telemóvel, mais perto: peças maiores na faixa

  definirQualidade(!!opc.largo);
  const M = criarMateriais(r);
  await folga();
  const modelos = {};
  for (const tipo of TIPOS) { modelos[tipo] = criarPeca(tipo, M, r); await folga(); }

  // peças a cair
  const n = opc.pecas || 18;
  const pecas = [];
  for (let i = 0; i < n; i++) {
    const tipo = TIPOS[i % TIPOS.length];
    const obj = modelos[tipo].clone();
    const p = {
      obj,
      z: 0, x: 0, y: 0,
      vy: 0, fase: r() * 6.28,
      rot: new THREE.Vector3((r() - 0.5) * 1.1, (r() - 0.5) * 1.1, (r() - 0.5) * 0.9),
    };
    obj.rotation.set(r() * 6.28, r() * 6.28, r() * 6.28);
    cena.add(obj);
    pecas.push(p);
  }

  let L = 1, A = 1, meiaAltura = 1, aspeto = 1, leve = false;
  function alturaEm(z) { return Math.tan(THREE.MathUtils.degToRad(camara.fov / 2)) * (camara.position.z - z); }
  function colocar(p, inicio) {
    p.z = -9 + r() * 10;                         // profundidade: mais longe = mais pequeno e mais lento
    const h = alturaEm(p.z), w = h * aspeto;
    // no computador, longe do bordo esquerdo (é onde fica o texto); no telemóvel, em toda a largura
    const esq = opc.largo ? -w + 3 : -w + 1.6, dir = w - 1.2;
    p.x = esq + r() * Math.max(0.5, dir - esq);
    p.y = inicio ? (r() * 2 - 1) * (h + 2) : h + 3 + r() * 6;
    p.vy = (1.6 + r() * 1.6) * (1 + (p.z + 10) * 0.03);
    const esc = 0.9 + r() * 0.3;
    p.obj.scale.setScalar(esc);
    p.obj.position.set(p.x, p.y, p.z);
  }
  function medir() {
    L = Math.max(1, palco.clientWidth); A = Math.max(1, palco.clientHeight);
    aspeto = L / A;
    camara.aspect = aspeto;
    // peças com tamanho parecido em ecrãs estreitos e largos
    camara.fov = aspeto < 0.8 ? 34 : (opc.largo ? 28 : 30);
    camara.updateProjectionMatrix();
    const dpr = leve ? 1 : Math.min(window.devicePixelRatio || 1, opc.dprMax || 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(L, A, false);
    meiaAltura = alturaEm(0);
  }
  medir();
  for (const p of pecas) colocar(p, true);

  let ultimo = 0, t = 0, ligado = false, pedido = 0, amostras = 0, soma = 0;
  function passo(dt) {
    t += dt;
    for (const p of pecas) {
      p.y -= p.vy * dt;
      p.obj.position.set(p.x + Math.sin(t * 0.7 + p.fase) * 0.35, p.y, p.z);
      p.obj.rotation.x += p.rot.x * dt;
      p.obj.rotation.y += p.rot.y * dt;
      p.obj.rotation.z += p.rot.z * dt;
      if (p.y < -alturaEm(p.z) - 3.5) colocar(p, false);
    }
  }
  function desenhar() { renderer.render(cena, camara); }
  function ciclo(agora) {
    if (!ligado) return;
    const bruto = ultimo ? (agora - ultimo) / 1000 : 0.016;
    const dt = Math.min(0.05, bruto);
    ultimo = agora;
    // se os primeiros 90 quadros forem lentos (menos de ~45 por segundo), desenha com menos píxeis
    if (!leve && amostras < 90) {
      amostras++; soma += bruto;
      if (amostras === 90 && soma / 90 > 0.022) { leve = true; renderer.setPixelRatio(1); renderer.setSize(L, A, false); }
    }
    passo(dt);
    desenhar();
    pedido = requestAnimationFrame(ciclo);
  }

  const ro = new ResizeObserver(() => { medir(); if (!ligado) desenhar(); });
  ro.observe(palco);

  // compila os shaders sem bloquear (quando o browser deixa)
  if (renderer.compileAsync) { try { await renderer.compileAsync(cena, camara); } catch (e) { /* segue */ } }

  if (typeof opc.tempo === 'number') {
    // testes: avança até ao instante pedido em passos de 1/60 s e desenha uma vez
    for (let s = 0; s < opc.tempo; s += 1 / 60) passo(1 / 60);
    desenhar();
  } else {
    desenhar();
  }

  return {
    ligar() { if (opc.parado || ligado || typeof opc.tempo === 'number') return; ligado = true; ultimo = 0; pedido = requestAnimationFrame(ciclo); },
    desligar() { ligado = false; cancelAnimationFrame(pedido); },
    destruir() { this.desligar(); ro.disconnect(); renderer.dispose(); canvas.remove(); },
    canvas, renderer, modelos, cena, camara,
  };
}

// Para a página de testes: uma peça sozinha, a rodar devagar
export function vitrine(palco, tipo, opc = {}) {
  const r = aleatorio(opc.semente || 7);
  const canvas = document.createElement('canvas');
  palco.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opc.exp || 1.08;
  if (opc.agx) renderer.toneMapping = THREE.AgXToneMapping;
  renderer.setPixelRatio(opc.dpr || 1);
  renderer.setSize(palco.clientWidth, palco.clientHeight, false);
  const cena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  cena.environmentIntensity = 0.85;
  const sol = new THREE.DirectionalLight('#fff1dd', 2.4); sol.position.set(5, 8, 6);
  const contra = new THREE.DirectionalLight('#d9e6ff', 0.9); contra.position.set(-6, 3, -5);
  cena.add(sol, contra, new THREE.HemisphereLight('#fff6e6', '#6b4a1c', 0.35));
  const camara = new THREE.PerspectiveCamera(30, palco.clientWidth / palco.clientHeight, 0.1, 100);
  const cp = opc.cam || [0, 3.2, 8.5]; camara.position.set(cp[0], cp[1], cp[2]); camara.lookAt(0, 0.2, 0);
  const M = criarMateriais(aleatorio(2026));
  const modelos = criarPecas(M, r);
  const obj = modelos[tipo];
  obj.rotation.y = opc.angulo || 0.5;
  cena.add(obj);
  renderer.render(cena, camara);
}
