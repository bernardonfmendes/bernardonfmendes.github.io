// Peças partilhadas da app: ícones, folhas, campos, avisos e formatos.
import { html, useEffect, useRef, useState, createContext, useContext } from '../../agenda/vendor/preact.js';
export { html, useEffect, useRef, useState, useMemo, useCallback, useContext } from '../../agenda/vendor/preact.js';
export { diaLongo, diaCurto, hora, euros, partes, telBonito, telDigitos, esc } from '../../agenda/js/datas.js';
import { partes } from '../../agenda/js/datas.js';
import { MODO_DEMO, reporDemo } from '../../agenda/js/api.js';

export const TZ = 'Europe/Lisbon';
export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

// ---------------------------------------------------------------- datas
const dois = (n) => String(n).padStart(2, '0');
export const hojeISO = () => { const p = partes(new Date().toISOString(), TZ); return `${p.ano}-${dois(p.mes)}-${dois(p.dia)}`; };
export const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dowISO = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();
export const diaISO = (instante) => { const p = partes(instante, TZ); return `${p.ano}-${dois(p.mes)}-${dois(p.dia)}`; };
export const minutosDoDia = (instante) => { const p = partes(instante, TZ); return p.h * 60 + p.m; };
export const hhmm = (min) => `${Math.floor(min / 60)}h${dois(min % 60)}`;
export const hhmmInput = (min) => `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;
// "2026-12-05" + "10:30" (hora de Lisboa) → instante ISO certo, com a mudança de hora
export function instante(diaIso, hm) {
  const [h, m] = hm.split(':').map(Number);
  const palpite = Date.UTC(+diaIso.slice(0, 4), +diaIso.slice(5, 7) - 1, +diaIso.slice(8, 10), h, m);
  let t = palpite;
  for (let i = 0; i < 2; i++) {
    const p = partes(new Date(t).toISOString(), TZ);
    const visto = Date.UTC(p.ano, p.mes - 1, p.dia, p.h, p.m);
    t += palpite - visto;
  }
  return new Date(t).toISOString();
}
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const tituloDia = (iso) => {
  const h = hojeISO();
  const pre = iso === h ? 'Hoje' : iso === somaDias(h, 1) ? 'Amanhã' : iso === somaDias(h, -1) ? 'Ontem' : DIAS[dowISO(iso)].replace(/^./, (c) => c.toUpperCase());
  return `${pre}, ${+iso.slice(8)} ${MESES[+iso.slice(5, 7) - 1]}`;
};
export const diaSemana = (iso) => DIAS[dowISO(iso)];
export const mesCurto = (n) => MESES[n - 1];
export const haQuanto = (instanteIso) => {
  if (!instanteIso) return '—';
  const d = Math.round((Date.now() - new Date(instanteIso)) / 864e5);
  if (d <= 0) return 'hoje';
  if (d === 1) return 'ontem';
  if (d < 14) return `há ${d} dias`;
  if (d < 60) return `há ${Math.round(d / 7)} semanas`;
  if (d < 365) return `há ${Math.round(d / 30)} meses`;
  return `há ${Math.round(d / 365)} anos`;
};
export const centimos = (txt) => {
  const v = Number(String(txt).replace(/\s|€/g, '').replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
};
export const eurInput = (c) => (c / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');
export const iniciais = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export const ESTADOS = { marcada: 'Marcada', concluida: 'Concluída', faltou: 'Faltou', cancelada: 'Cancelada' };
export const ORIGENS = { online: 'Online', balcao: 'Balcão', telefone: 'Telefone', instagram: 'Instagram', outro: 'Outro' };
export const METODOS = { dinheiro: 'Dinheiro', mbway: 'MB Way', cartao: 'Cartão', transferencia: 'Transferência', outro: 'Outro' };

// ---------------------------------------------------------------- ícones
const P = {
  agenda: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  clientes: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-3.4 3.1-5.6 6.5-5.6s6.1 2.2 6.5 5.6M15.5 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20c-.3-2.4-1.6-4.2-3.7-5',
  caixa: 'M3 7h18v11H3zM12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 10v5M17.5 10v5',
  relatorios: 'M5 20v-8M11 20V5M17 20v-5M3 20h18',
  mais: 'M5 12h.01M12 12h.01M19 12h.01',
  mais_b: 'M12 5v14M5 12h14',
  esq: 'M15 18l-6-6 6-6',
  dir: 'M9 6l6 6-6 6',
  fechar: 'M6 6l12 12M18 6L6 18',
  tel: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  whats: 'M20 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.2A8.5 8.5 0 1 1 20 11.5zM9 9.5c.3 2 2.3 4.2 4.5 4.6l1-1.2 1.6.9-.5 1.4c-3.4.4-7-3.2-6.6-6.6l1.4-.5.9 1.6z',
  mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3.5 6.5l8.5 6 8.5-6',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
  cadeado: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  online: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 9h17M3.5 15h17M12 3c-2.5 3-2.5 15 0 18M12 3c2.5 3 2.5 15 0 18',
  nota: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  procurar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  desfazer: 'M4 10h11a5 5 0 0 1 0 10H9M8 6l-4 4 4 4',
  pessoa: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c.6-4 3.9-6.5 8-6.5s7.4 2.5 8 6.5',
  tesoura: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.5 7.5L20 18M8.5 16.5L20 6',
  descarregar: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  sair: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  grelha: 'M4 4h7v16H4zM13 4h7v16h-7z',
  lapis: 'M4 20h4L19 9l-4-4L4 16v4z',
  calendario_hoje: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 13v3',
  equipa: 'M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 20c.4-3 2.9-5 6-5s5.6 2 6 5M5 10a2.2 2.2 0 1 0 0-4.4M2.5 16.5c.3-1.6 1.2-2.7 2.6-3.2M19 10a2.2 2.2 0 1 1 0-4.4M21.5 16.5c-.3-1.6-1.2-2.7-2.6-3.2',
  regras: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  telemovel: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  site: 'M4 5h16v14H4zM4 9h16M7 7h.01M10 7h.01',
  aviso: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
export const Icone = ({ n, t = 24, ...r }) => html`<svg width=${t} height=${t} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width=${n === 'mais' ? 3.4 : 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ...${r}><path d=${P[n]} /></svg>`;

// ---------------------------------------------------------------- folha
export function Folha({ titulo, aoFechar, children, rodape, largo }) {
  const ref = useRef(null);
  useEffect(() => {
    const ant = document.activeElement;
    const k = (e) => { if (e.key === 'Escape') aoFechar(); };
    addEventListener('keydown', k);
    ref.current?.querySelector('h2')?.focus();
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; ant?.focus?.(); };
  }, []);
  return html`<div class="veu" onClick=${aoFechar}></div>
    <section class="folha" ref=${ref} role="dialog" aria-modal="true" aria-label=${titulo} style=${largo ? 'width:min(620px,100vw)' : ''}>
      <header class="folha-c"><h2 tabindex="-1">${titulo}</h2>
        <button type="button" class="ib" onClick=${aoFechar} aria-label="Fechar"><${Icone} n="fechar" /></button></header>
      <div class="folha-b">${children}</div>
      ${rodape ? html`<footer class="folha-r">${rodape}</footer>` : null}
    </section>`;
}

export function Campo({ rotulo, ajuda, children }) {
  return html`<label class="campo"><span>${rotulo}</span>${children}${ajuda ? html`<small>${ajuda}</small>` : null}</label>`;
}

export function Seg({ opcoes, valor, aoMudar, rotulo }) {
  return html`<div class="seg" role="group" aria-label=${rotulo}>
    ${opcoes.map(([v, t]) => html`<button type="button" aria-pressed=${valor === v} onClick=${() => aoMudar(v)}>${t}</button>`)}</div>`;
}

export function Carregar({ texto = 'A carregar…' }) {
  return html`<div class="carregar" role="status">${texto}</div>`;
}

export function Avatar({ nome, cor, t = 36 }) {
  return html`<span style=${`display:inline-grid;place-items:center;flex:none;width:${t}px;height:${t}px;border-radius:50%;background:${cor || '#E3E9EE'};font-weight:600;font-size:${Math.round(t * 0.38)}px;color:#0A2131`} aria-hidden="true">${iniciais(nome)}</span>`;
}

// Chama uma função da base de dados e mostra o erro (ou uma mensagem de sucesso).
export function useAcao() {
  const { toast } = useApp();
  const [a, setA] = useState(false);
  const [erro, setErro] = useState(null);
  async function correr(fn, ok) {
    setA(true); setErro(null);
    try {
      const r = await fn();
      if (ok) toast(ok);
      return r;
    } catch (e) {
      setErro(e.message || String(e));
      throw e;
    } finally { setA(false); }
  }
  return { a, erro, setErro, correr };
}

// Barra de cima de cada ecrã, com o aviso da demonstração por baixo.
export function Barra({ titulo, children }) {
  return html`<div class="barra"><h1>${titulo}</h1>${children}</div>`;
}
export function Demo() {
  if (!MODO_DEMO) return null;
  return html`<div class="demo"><span>Demonstração com dados inventados</span>
    <button onClick=${async () => { await reporDemo(); location.reload(); }}>Recomeçar</button></div>`;
}

// O que cada um é, para mostrar: o dono, quem corta, e quem não corta (receção, gerente…).
export const papelDe = (e) => (e?.papel === 'dono' ? 'Dono' : e?.faz_cortes === false ? 'Colaborador' : 'Barbeiro');
