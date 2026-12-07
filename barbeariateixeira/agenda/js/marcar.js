// Marcação no site: serviço → barbeiro → dia e hora → dados → talão.
// Usado pelo painel "Marcar" do site e pela página "Mudar ou cancelar" (EscolherQuando).
import { html, render, useState, useEffect, useRef, useMemo } from '../vendor/preact.js';
import { rpc, AgendaErro, MODO_DEMO, progressoDemo } from './api.js';
import { partes, diaLongo, diaCurto, hora, euros } from './datas.js';
import { links } from './emails.js';

const TZ = 'Europe/Lisbon';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const ler = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };
const iniciais = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dowDe = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();

// ------------------------------------------------------------------ estilos
const CSS = `
.mx{--n:#0A2131;--n2:#0F2C42;--y:#FECC17;--p:#FAF8F2;--m:#4A6275;--l:#D9E0E5;font-family:var(--body,Barlow,system-ui,sans-serif);color:var(--n);display:flex;flex-direction:column;min-height:100%}
.mx *{box-sizing:border-box;min-width:0}
.mx button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
.mx :focus-visible{outline:3px solid var(--n);outline-offset:2px}
.mx-tk{display:flex;flex-wrap:wrap;gap:6px;padding:12px 18px;background:var(--y);min-height:52px;align-items:center}
.mx-tk p{margin:0;font-size:15px;line-height:1.35}
.mx-chip{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:4px 10px;border:1.5px solid rgba(10,33,49,.3);border-radius:999px;background:rgba(255,255,255,.55);font-size:14px;font-weight:600;line-height:1.2;text-align:left}
.mx-chip:hover{background:#fff}
.mx-chip svg{flex:none;opacity:.6}
.mx-c{flex:1;padding:20px 18px 28px}
.mx-t{font:800 34px/1 var(--disp,Impact,sans-serif);margin:0 0 4px;outline:none}
.mx-s{color:var(--m);font-size:15px;margin:0 0 16px}
.mx-g{margin:18px 0 6px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--m)}
.mx-lista{display:grid;gap:8px}
.mx-op{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;align-items:center;width:100%;padding:13px 14px;border:1.5px solid var(--l);border-radius:6px;background:#fff;text-align:left;transition:border-color .15s,background-color .15s}
.mx-op:hover{border-color:#8FA3B3}
.mx-op[aria-pressed=true]{border-color:var(--n);background:#FFF8D6;box-shadow:inset 0 0 0 1px var(--n)}
.mx-op b{font-weight:600;font-size:17px;line-height:1.25}
.mx-op small{grid-column:1;color:var(--m);font-size:14px;line-height:1.35}
.mx-op .mx-pr{grid-column:2;grid-row:1/span 2;text-align:right;white-space:nowrap}
.mx-op .mx-pr strong{display:block;font:800 26px/1 var(--disp,Impact,sans-serif)}
.mx-op .mx-pr span{font-size:13px;color:var(--m)}
.mx-op.casa{background:var(--n);color:#fff;border-color:var(--n)}
.mx-op.casa small,.mx-op.casa .mx-pr span{color:#B9C9D6}
.mx-op.casa[aria-pressed=true]{box-shadow:0 0 0 3px var(--y)}
.mx-av{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;font-weight:600;font-size:16px;color:var(--n);flex:none}
.mx-pess{display:flex;align-items:center;gap:14px;grid-column:1/-1}
.mx-pess div{display:grid}
.mx-mes{display:flex;justify-content:space-between;align-items:baseline;margin:6px 0 10px}
.mx-mes b{font-size:17px;font-weight:600}
.mx-mes span{font-size:13px;color:var(--m)}
.mx-dias{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x proximity;margin:0 -18px;padding:2px 18px 10px;scrollbar-width:none}
.mx-dias::-webkit-scrollbar{display:none}
.mx-dia{flex:0 0 58px;scroll-snap-align:start;display:grid;justify-items:center;gap:2px;padding:9px 0 8px;border:1.5px solid var(--l);border-radius:6px;background:#fff}
.mx-dia small{font-size:13px;color:var(--m)}
.mx-dia b{font:800 26px/1 var(--disp,Impact,sans-serif)}
.mx-dia:disabled{background:transparent;border-style:dashed;color:#A5B3BE;cursor:default}
.mx-dia:disabled small{color:#A5B3BE}
.mx-dia[aria-pressed=true]{background:var(--n);border-color:var(--n);color:var(--y)}
.mx-dia[aria-pressed=true] small{color:#B9C9D6}
.mx-horas{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:8px}
.mx-h{min-height:46px;border:1.5px solid var(--l);border-radius:6px;background:#fff;font-weight:600;font-size:17px;font-variant-numeric:tabular-nums}
.mx-h:hover{border-color:var(--n)}
.mx-h[aria-pressed=true]{background:var(--n);border-color:var(--n);color:var(--y)}
.mx-sk{height:46px;border-radius:6px;background:linear-gradient(90deg,#EEF1F3,#F7F8F9,#EEF1F3);background-size:200% 100%;animation:mxsk 1.2s infinite}
@keyframes mxsk{to{background-position:-200% 0}}
.mx-vazio{padding:18px;border:1.5px dashed var(--l);border-radius:6px;color:var(--m);text-align:center}
.mx-f{display:grid;gap:14px}
.mx-f label{display:grid;gap:5px;font-weight:600;font-size:15px}
.mx-f .mx-lb span{font-weight:400;color:var(--m)}
.mx-f input:not([type=checkbox]),.mx-f textarea{width:100%;min-height:48px;padding:11px 12px;border:1.5px solid #B9C6D0;border-radius:6px;background:#fff;font:400 16px/1.3 var(--body,Barlow,system-ui,sans-serif);color:var(--n)}
.mx-f textarea{min-height:76px;resize:vertical}
.mx-f input:focus,.mx-f textarea:focus{border-color:var(--n);outline:3px solid rgba(254,204,23,.7);outline-offset:0}
.mx-f input[aria-invalid=true]{border-color:#B3261E}
.mx-cx{display:flex!important;grid-template-columns:none;align-items:flex-start;gap:10px!important;font-weight:400!important;line-height:1.4}
.mx-cx input{width:22px;height:22px;margin:1px 0 0;flex:none;accent-color:var(--n)}
.mx-priv{font-size:13px;color:var(--m);line-height:1.45;margin:0}
.mx-err{margin:0 0 14px;padding:11px 13px;border-radius:6px;background:#FDECEA;color:#8C1D18;font-size:15px;line-height:1.4}
.mx-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:54px;padding:0 20px;border:0;border-radius:6px;background:var(--n);color:var(--y)!important;font-weight:600!important;font-size:18px!important;text-decoration:none}
.mx-btn:hover{background:var(--n2)}
.mx-btn:disabled{opacity:.6;cursor:progress}
.mx-btn.claro{background:#fff;color:var(--n)!important;border:1.5px solid #B9C6D0}
.mx-volta{display:inline-flex;align-items:center;gap:6px;min-height:44px;margin:-8px 0 6px -6px;padding:0 6px;border:0;background:none;color:var(--m)!important;font-size:15px!important;font-weight:600}
.mx-tal{position:relative;margin:4px 0 18px;padding:20px 20px 16px;background:#fff;border-radius:8px;box-shadow:0 10px 30px rgba(10,33,49,.14);-webkit-mask:radial-gradient(circle 9px at 0 77px,#0000 97%,#000) left/51% 100% no-repeat,radial-gradient(circle 9px at 100% 77px,#0000 97%,#000) right/51% 100% no-repeat;mask:radial-gradient(circle 9px at 0 77px,#0000 97%,#000) left/51% 100% no-repeat,radial-gradient(circle 9px at 100% 77px,#0000 97%,#000) right/51% 100% no-repeat}
.mx-tal h4{height:44px;margin:0 0 12px;font:800 44px/1 var(--disp,Impact,sans-serif);color:var(--n)}
.mx-tal dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:7px 16px;margin:0;padding-top:14px;border-top:2px dashed #C9D3DB}
.mx-tal dt{color:var(--m);font-size:15px}
.mx-tal dd{margin:0;font-weight:600;font-size:16px}
.mx-ok{display:grid;gap:10px;margin-top:6px}
.mx-load{display:grid;place-items:center;gap:12px;padding:60px 0;color:var(--m);text-align:center}
.mx-load::before{content:"";width:34px;height:34px;border-radius:50%;border:3px solid #D7DEE4;border-top-color:var(--n);animation:mxsp .8s linear infinite}
@keyframes mxsp{to{transform:rotate(1turn)}}
.mx-tua{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 16px;padding:12px 14px;border-radius:6px;background:#E8F1F7;font-size:15px}
.mx-tua a{font-weight:600;color:var(--n)}
.mx-demo{margin:0;padding:8px 18px;background:#1F3A50;color:#DCE6EE;font-size:13px;line-height:1.4}
@media (prefers-reduced-motion:reduce){.mx *{animation:none!important;transition:none!important}}
`;
let cssPosto = false;
export function porCss() {
  if (cssPosto) return;
  cssPosto = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
}

const Seta = () => html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;
const Lapis = () => html`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>`;

function Carregar({ texto }) {
  const [p, setP] = useState(null);
  useEffect(() => { progressoDemo(setP); return () => progressoDemo(() => {}); }, []);
  return html`<div class="mx-load" role="status">${p || texto || 'A abrir a agenda…'}</div>`;
}

// ------------------------------------------------------------------ dia e hora (também na página de gerir)
export function EscolherQuando({ servico, equipaId, valor, aoEscolher, aviso, diaInicial }) {
  const [dias, setDias] = useState(null);
  const [dia, setDia] = useState(null);
  const [horas, setHoras] = useState(null);
  const [erro, setErro] = useState(null);
  const tira = useRef(null);

  useEffect(() => {
    let vivo = true;
    setDias(null); setErro(null);
    rpc('publico_dias', { p_servico: servico.id, p_equipa: equipaId || null })
      .then((r) => {
        if (!vivo) return;
        const livres = new Set(r.dias);
        const lista = [];
        for (let d = r.de; d <= r.ate; d = somaDias(d, 1)) lista.push({ d, livre: livres.has(d) });
        setDias(lista);
        const inicial = valor ? valor.slice(0, 10) : diaInicial || null;
        setDia((inicial && livres.has(inicial) && inicial) || r.dias[0] || null);
      })
      .catch((e) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [servico.id, equipaId]);

  useEffect(() => {
    if (!dia) { setHoras(dias ? [] : null); return; }
    let vivo = true;
    setHoras(null);
    rpc('publico_horas', { p_servico: servico.id, p_equipa: equipaId || null, p_dia: dia })
      .then((r) => vivo && setHoras(r))
      .catch((e) => vivo && setErro(e.message));
    const b = tira.current?.querySelector(`[data-d="${dia}"]`);
    b?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    return () => { vivo = false; };
  }, [dia, aviso]);

  if (erro) return html`<p class="mx-err" role="alert">${erro}</p>`;
  if (!dias) return html`<div class="mx-horas">${[...Array(8)].map(() => html`<div class="mx-sk"></div>`)}</div>`;
  if (!dias.some((x) => x.livre)) {
    return html`<p class="mx-vazio">Não há vagas para este serviço nas próximas semanas. Liga para a barbearia: às vezes abre-se uma exceção.</p>`;
  }
  const pd = dia ? partes(dia + 'T12:00:00Z', 'UTC') : null;
  const manha = (horas || []).filter((h) => +h.hora.slice(0, 2) < 13);
  const tarde = (horas || []).filter((h) => +h.hora.slice(0, 2) >= 13);
  const grelha = (lista) => html`<div class="mx-horas">${lista.map((h) => html`
    <button type="button" class="mx-h" aria-pressed=${valor === h.inicio}
      onClick=${() => aoEscolher(h)}>${hora(h.inicio, TZ)}</button>`)}</div>`;
  return html`
    <div class="mx-mes"><b>${pd ? `${MESES[pd.mes - 1][0].toUpperCase()}${MESES[pd.mes - 1].slice(1)} de ${pd.ano}` : ''}</b><span>${dias.filter((x) => x.livre).length} dias com vagas</span></div>
    <div class="mx-dias" ref=${tira} role="group" aria-label="Dia">
      ${dias.map((x) => {
        const p = partes(x.d + 'T12:00:00Z', 'UTC');
        return html`<button type="button" class="mx-dia" data-d=${x.d} disabled=${!x.livre} aria-pressed=${dia === x.d}
          aria-label=${`${diaLongo(x.d + 'T12:00:00Z', 'UTC')}${x.livre ? '' : ', sem vagas'}`} onClick=${() => setDia(x.d)}>
          <small>${SEM[dowDe(x.d)]}</small><b>${p.dia}</b></button>`;
      })}
    </div>
    ${aviso ? html`<p class="mx-err" role="alert">${aviso}</p>` : null}
    ${horas === null
      ? html`<div class="mx-horas">${[...Array(8)].map(() => html`<div class="mx-sk"></div>`)}</div>`
      : horas.length === 0
        ? html`<p class="mx-vazio">Já não há horas livres neste dia. Escolhe outro.</p>`
        : html`${manha.length ? html`<p class="mx-g">Manhã</p>${grelha(manha)}` : null}
               ${tarde.length ? html`<p class="mx-g">Tarde</p>${grelha(tarde)}` : null}`}`;
}

// ------------------------------------------------------------------ o talão final
export function Talao({ m, titulo = 'A tua vez' }) {
  return html`<div class="mx-tal">
    <h4>${titulo}</h4>
    <dl>
      <dt>Serviço</dt><dd>${m.servico}</dd>
      <dt>Com</dt><dd>${m.equipa}</dd>
      <dt>Dia</dt><dd>${diaLongo(m.inicio, TZ)}</dd>
      <dt>Hora</dt><dd>${hora(m.inicio, TZ)}, cerca de ${m.duracao_min} min</dd>
      <dt>Preço</dt><dd>${euros(m.preco_cent)}, paga-se na barbearia</dd>
    </dl>
  </div>`;
}

// ------------------------------------------------------------------ o fluxo
function Marcacao({ servicoInicial, aoFechar }) {
  const [cat, setCat] = useState(null);
  const [erroCat, setErroCat] = useState(null);
  const [passo, setPasso] = useState('servico');
  const [servico, setServico] = useState(null);
  const [equipa, setEquipa] = useState(undefined);   // undefined = por escolher, null = tanto faz
  const [vaga, setVaga] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [feito, setFeito] = useState(null);
  const titulo = useRef(null);

  useEffect(() => {
    rpc('publico_catalogo').then((c) => {
      setCat(c);
      const s = servicoInicial && c.servicos.find((x) => x.id === servicoInicial || x.nome === servicoInicial);
      if (s) { setServico(s); setPasso(s.equipa.length > 1 ? 'barbeiro' : 'quando'); if (s.equipa.length === 1) setEquipa(s.equipa[0]); }
    }).catch((e) => setErroCat(e.message));
  }, []);
  useEffect(() => {
    const t = titulo.current;
    if (!t) return;
    for (let p = t.parentElement; p; p = p.parentElement) {
      if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) { p.scrollTop = 0; break; }
    }
    t.focus({ preventScroll: true });
  }, [passo]);

  if (erroCat) return html`<div class="mx"><div class="mx-c"><p class="mx-err" role="alert">${erroCat}</p>
    <p class="mx-s">Se preferires, liga para a barbearia.</p></div></div>`;
  if (!cat) return html`<div class="mx"><${Carregar} /></div>`;

  const pessoas = Object.fromEntries(cat.equipa.map((e) => [e.id, e]));
  const nomeEq = (id) => (id ? pessoas[id]?.nome : 'Tanto faz');
  const ir = (p) => { setAviso(null); setPasso(p); };

  const escolherServico = (s) => {
    setServico(s); setVaga(null);
    if (equipa && !s.equipa.includes(equipa)) setEquipa(undefined);
    if (s.equipa.length === 1) { setEquipa(s.equipa[0]); ir('quando'); } else ir('barbeiro');
  };

  const tk = html`<div class="mx-tk" aria-label="A tua escolha">
    ${!servico ? html`<p>Escolhe o serviço, depois o barbeiro, o dia e a hora. Demora menos de um minuto.</p>` : html`
      <button type="button" class="mx-chip" onClick=${() => ir('servico')} aria-label=${`Mudar o serviço: ${servico.nome}`}>
        ${servico.nome} · ${servico.duracao_min} min · ${euros(servico.preco_cent)} <${Lapis} /></button>
      ${equipa !== undefined && servico.equipa.length > 1 ? html`
        <button type="button" class="mx-chip" onClick=${() => ir('barbeiro')} aria-label="Mudar o barbeiro">
          ${equipa ? `Com ${nomeEq(equipa).split(' ')[0]}` : 'Tanto faz quem'} <${Lapis} /></button>` : null}
      ${vaga ? html`<button type="button" class="mx-chip" onClick=${() => ir('quando')} aria-label="Mudar o dia e a hora">
          ${diaCurto(vaga.inicio, TZ)} · ${hora(vaga.inicio, TZ)} <${Lapis} /></button>` : null}`}
  </div>`;

  let corpo;
  if (passo === 'servico') {
    const minhas = ler('agenda-minhas', []).filter((x) => new Date(x.inicio) > new Date());
    const grupos = [];
    for (const s of cat.servicos) {
      const g = s.destaque ? 'O serviço da casa' : s.categoria;
      let k = grupos.find((x) => x[0] === g);
      if (!k) grupos.push(k = [g, []]);
      k[1].push(s);
    }
    corpo = html`
      ${minhas[0] ? html`<p class="mx-tua"><span>Já tens marcado: ${diaCurto(minhas[0].inicio, TZ)}, ${hora(minhas[0].inicio, TZ)}</span>
        <a href=${new URL('../gerir/index.html#' + minhas[0].token, import.meta.url).href}>Ver ou mudar</a></p>` : null}
      <h3 class="mx-t" ref=${titulo} tabindex="-1">O que vai ser?</h3>
      <p class="mx-s">Os tempos são aproximados. Paga-se na barbearia.</p>
      ${grupos.map(([g, lista]) => html`<p class="mx-g">${g}</p><div class="mx-lista">
        ${lista.map((s) => html`<button type="button" class=${'mx-op' + (s.destaque ? ' casa' : '')} aria-pressed=${servico?.id === s.id}
            onClick=${() => escolherServico(s)}>
          <b>${s.nome}</b>${s.descricao ? html`<small>${s.descricao}</small>` : null}
          <span class="mx-pr"><strong>${euros(s.preco_cent)}</strong><span>${s.duracao_min} min</span></span></button>`)}
      </div>`)}`;
  } else if (passo === 'barbeiro') {
    const lista = servico.equipa.map((id) => pessoas[id]).filter(Boolean);
    corpo = html`
      <button type="button" class="mx-volta" onClick=${() => ir('servico')}><${Seta} /> Serviço</button>
      <h3 class="mx-t" ref=${titulo} tabindex="-1">Com quem?</h3>
      <p class="mx-s">Escolhe o barbeiro, ou deixa connosco e ficas com a primeira vaga.</p>
      <div class="mx-lista">
        <button type="button" class="mx-op" aria-pressed=${equipa === null} onClick=${() => { setEquipa(null); setVaga(null); ir('quando'); }}>
          <span class="mx-pess"><span class="mx-av" style="background:#E3E9EE" aria-hidden="true">?</span>
          <span><b>Tanto faz</b><br /><small>Fica com quem tiver a hora que escolheres</small></span></span></button>
        ${lista.map((p) => html`<button type="button" class="mx-op" aria-pressed=${equipa === p.id}
            onClick=${() => { setEquipa(p.id); setVaga(null); ir('quando'); }}>
          <span class="mx-pess"><span class="mx-av" style=${`background:${p.cor}`} aria-hidden="true">${iniciais(p.nome)}</span>
          <span><b>${p.nome}</b></span></span></button>`)}
      </div>`;
  } else if (passo === 'quando') {
    corpo = html`
      <button type="button" class="mx-volta" onClick=${() => ir(servico.equipa.length > 1 ? 'barbeiro' : 'servico')}><${Seta} /> ${servico.equipa.length > 1 ? 'Barbeiro' : 'Serviço'}</button>
      <h3 class="mx-t" ref=${titulo} tabindex="-1">Que dia e hora?</h3>
      <p class="mx-s">${equipa ? `Horas livres de ${nomeEq(equipa).split(' ')[0]}.` : 'Horas em que algum barbeiro está livre.'}</p>
      <${EscolherQuando} servico=${servico} equipaId=${equipa} valor=${vaga?.inicio} aviso=${aviso}
        aoEscolher=${(h) => { setVaga(h); ir('dados'); }} />`;
  } else if (passo === 'dados') {
    corpo = html`
      <button type="button" class="mx-volta" onClick=${() => ir('quando')}><${Seta} /> Dia e hora</button>
      <h3 class="mx-t" ref=${titulo} tabindex="-1">Os teus dados</h3>
      <p class="mx-s">Para confirmar a marcação e te avisarmos na véspera.</p>
      <${Dados} servico=${servico} equipa=${equipa} vaga=${vaga} negocio=${cat.negocio}
        aoMarcar=${(m) => { setFeito(m); ir('feito'); }}
        aoOcupada=${(msg) => { setVaga(null); setAviso(msg); setPasso('quando'); }} />`;
  } else {
    const L = links(feito);
    corpo = html`
      <h3 class="mx-t" ref=${titulo} tabindex="-1">Está marcado</h3>
      <p class="mx-s">Enviámos a confirmação para <b>${feito.email}</b>, com o link para mudar ou cancelar.</p>
      <${Talao} m=${feito} />
      <div class="mx-ok">
        <a class="mx-btn" href=${L.calendario} target="_blank" rel="noopener">Pôr no calendário</a>
        <a class="mx-btn claro" href=${new URL('../gerir/index.html#' + feito.token, import.meta.url).href}>Mudar ou cancelar</a>
        <button type="button" class="mx-btn claro" onClick=${aoFechar}>Fechar</button>
      </div>`;
  }

  return html`<div class="mx">
    ${MODO_DEMO ? html`<p class="mx-demo">Demonstração: as marcações ficam só neste browser e os emails não saem.</p>` : null}
    ${passo !== 'feito' ? tk : null}
    <div class="mx-c">${corpo}</div>
  </div>`;
}

function Dados({ servico, equipa, vaga, negocio, aoMarcar, aoOcupada }) {
  const lembrado = ler('agenda-cliente', {});
  const [f, setF] = useState({ nome: lembrado.nome || '', telemovel: lembrado.telemovel || '', email: lembrado.email || '', notas: '', regresso: false, isco: '' });
  const [nota, setNota] = useState(false);
  const [erro, setErro] = useState(null);
  const [campo, setCampo] = useState(null);
  const [a, setA] = useState(false);
  const muda = (k) => (e) => setF({ ...f, [k]: e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value });

  async function enviar(e) {
    e.preventDefault();
    if (f.isco) return;                      // robôs preenchem o campo escondido
    setErro(null); setCampo(null); setA(true);
    try {
      const m = await rpc('publico_marcar', {
        p_servico: servico.id, p_equipa: equipa || null, p_inicio: vaga.inicio,
        p_nome: f.nome, p_telemovel: f.telemovel, p_email: f.email, p_notas: f.notas || null, p_regresso: f.regresso,
      });
      guardar('agenda-cliente', { nome: f.nome.trim(), telemovel: f.telemovel.trim(), email: f.email.trim() });
      guardar('agenda-minhas', [{ token: m.token, inicio: m.inicio }, ...ler('agenda-minhas', [])].slice(0, 5));
      aoMarcar(m);
    } catch (err) {
      setA(false);
      if (err instanceof AgendaErro && err.codigo === 'hora_ocupada') return aoOcupada(err.message);
      setErro(err.message); setCampo(err.codigo);
      requestAnimationFrame(() => document.querySelector('.mx-f [aria-invalid=true]')?.focus());
    }
  }

  return html`<form class="mx-f" onSubmit=${enviar} novalidate>
    ${erro ? html`<p class="mx-err" role="alert">${erro}</p>` : null}
    <label>Nome<input name="name" autocomplete="name" required value=${f.nome} onInput=${muda('nome')} aria-invalid=${campo === 'nome'} /></label>
    <label>Telemóvel<input name="tel" type="tel" inputmode="tel" autocomplete="tel" required value=${f.telemovel} onInput=${muda('telemovel')} aria-invalid=${campo === 'telemovel'} placeholder="912 345 678…" /></label>
    <label><span class="mx-lb">Email <span>(recebes lá a confirmação)</span></span><input name="email" type="email" inputmode="email" autocomplete="email" spellcheck="false" required value=${f.email} onInput=${muda('email')} aria-invalid=${campo === 'email'} /></label>
    ${nota
      ? html`<label><span class="mx-lb">Nota para o barbeiro <span>(opcional)</span></span><textarea maxlength="300" value=${f.notas} onInput=${muda('notas')} placeholder="Ex.: venho com o meu filho…"></textarea></label>`
      : html`<button type="button" class="mx-volta" style="margin:0" onClick=${() => setNota(true)}>+ Deixar uma nota para o barbeiro</button>`}
    ${negocio.regresso_ativo ? html`<label class="mx-cx"><input type="checkbox" checked=${f.regresso} onChange=${muda('regresso')} />
      <span>Avisem-me por email quando estiver na hora do próximo corte</span></label>` : null}
    <input type="text" name="empresa" tabindex="-1" autocomplete="off" value=${f.isco} onInput=${muda('isco')}
      style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0" aria-hidden="true" />
    <button class="mx-btn" type="submit" disabled=${a}>${a ? 'A marcar…' : `Marcar ${diaCurto(vaga.inicio, TZ)}, ${hora(vaga.inicio, TZ)}`}</button>
    <p class="mx-priv">Os teus dados ficam só com a ${negocio.nome}, para gerir as tuas marcações. Podes mudar ou cancelar até ${negocio.cancelar_ate_horas} h antes, pelo link do email.</p>
  </form>`;
}

// ------------------------------------------------------------------ para o site
export function abrirMarcacao(el, { servico, aoFechar } = {}) {
  porCss();
  render(null, el);
  el.textContent = '';
  render(html`<${Marcacao} servicoInicial=${servico} aoFechar=${aoFechar} key=${Date.now()} />`, el);
}
export function fecharMarcacao(el) { render(null, el); }
