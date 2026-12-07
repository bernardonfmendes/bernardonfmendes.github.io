// Ecrã Agenda: a semana em cima, o dia em colunas (uma por barbeiro) ou em lista.
import { rpc } from '../../agenda/js/api.js';
import {
  html, useState, useEffect, useRef, useMemo, useApp, Icone, Carregar, Barra, Demo, Seg,
  hojeISO, somaDias, dowISO, diaISO, minutosDoDia, hhmm, tituloDia, hora, euros, TZ, ORIGENS,
} from './ui.js';
import { DetalheMarcacao, NovaMarcacao, Bloquear, DetalheBloqueio, AcoesRapidas } from './folhas.js';

const PPM = 3;                      // píxeis por minuto (1 h = 180 px): 15 min chegam para hora, nome e corte
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const lerS = (k, d) => { try { return sessionStorage.getItem(k) ?? d; } catch { return d; } };
const guardarS = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* nada */ } };
const segundaDe = (iso) => somaDias(iso, -((dowISO(iso) + 6) % 7));

const CSS = `
.sem{display:flex;align-items:center;padding:4px 2px;background:#fff;border-bottom:1px solid var(--l)}
.sem .ib{width:34px;height:44px;flex:none}
.sem-d{flex:1;display:grid;justify-items:center;gap:3px;padding:6px 0 7px;border:0;border-radius:10px;background:transparent}
.sem-d small{font-size:11px;color:var(--m);font-weight:600;line-height:1}
.sem-d b{font:800 21px/1 var(--disp)}
.sem-d .carga{width:56%;height:3px;border-radius:2px;background:var(--l2);overflow:hidden}
.sem-d .carga i{display:block;height:100%;background:#8FA3B3}
.sem-d.hoje small{color:var(--n);font-weight:800}
.sem-d.hoje b{box-shadow:inset 0 -3px 0 var(--y)}
.sem-d[aria-pressed=true]{background:var(--n);color:var(--y)}
.sem-d[aria-pressed=true] small{color:#B9C9D6}
.sem-d[aria-pressed=true] b{box-shadow:none}
.sem-d[aria-pressed=true] .carga{background:rgba(255,255,255,.18)}
.sem-d[aria-pressed=true] .carga i{background:var(--y)}
.sem-d.fechado{opacity:.4}
.res{display:flex;align-items:center;gap:8px;padding:8px 10px 8px 12px;font-size:14px;color:var(--m);border-bottom:1px solid var(--l)}
.res b{color:var(--n)}
.res .seg{flex:none;padding:2px}
.res .seg button{min-height:32px;padding:0 10px;font-size:14px}
.res .soma{margin-left:auto;display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:2px 8px;text-align:right;line-height:1.25}
.hoje-btn{min-height:34px;padding:0 13px;border-radius:999px;border:1.5px solid rgba(255,255,255,.45);background:transparent;color:#fff;font-weight:600;font-size:14px;margin-right:2px}
.ag{display:flex;flex-direction:column;overflow:hidden}
.ag-rolo{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:#fff}
.gr{position:relative;display:grid;padding-right:6px;margin:0 0 110px}
.gr-cab{position:sticky;top:0;z-index:5;display:grid;background:#fff;border-bottom:1px solid var(--l);box-shadow:0 2px 6px rgba(10,33,49,.06)}
.gr-cab div{display:flex;align-items:center;gap:7px;padding:9px 8px;font-weight:600;font-size:15px;white-space:nowrap;overflow:hidden}
.gr-cab .bola{width:10px;height:10px;border-radius:50%;flex:none}
.gr-horas,.gr-col{margin-top:12px}
.gr-horas{position:relative}
.gr-horas span{position:absolute;right:7px;transform:translateY(-50%);font-size:12px;font-weight:600;color:var(--m);font-variant-numeric:tabular-nums}
.gr-col{position:relative;border-left:1px solid #E3E8EC}
.gr-fora{position:absolute;left:0;right:0;background:#DCE2E7;display:flex;justify-content:center;padding-top:6px;font-size:12px;font-weight:600;color:#6B8092;overflow:hidden}
.gr-linhas{position:absolute;inset:0;pointer-events:none}
.gr-linhas i{position:absolute;left:0;right:0;height:1px;background:#D3DBE1}
.gr-linhas i.meia{background:#EDF1F4}
.gr-livre{position:absolute;left:4px;right:4px;z-index:1;display:flex;align-items:center;padding:0 6px;border:0;border-radius:6px;text-align:left;cursor:pointer;
  background:repeating-linear-gradient(135deg,#B9C4CD 0 2px,#E7EBEF 2px 9px);box-shadow:inset 0 0 0 1px #CDD6DD;transition:box-shadow .12s,transform .12s}
.gr-livre span{padding:2px 6px;border-radius:4px;background:rgba(248,250,251,.94);font:600 12px/1.1 var(--body);color:#4D6375;font-variant-numeric:tabular-nums}
.gr-livre:hover{box-shadow:inset 0 0 0 2px var(--n)}
.gr-livre:active{transform:scale(.98)}
.gr-livre.passado{opacity:.4}
.gr-livre.so-ver{cursor:default;opacity:.7}
.gr-livre.so-ver:hover{box-shadow:inset 0 0 0 1px #CDD6DD}
.gr-sobra{position:absolute;left:4px;right:4px;border-radius:4px;background:#EEF1F4;pointer-events:none}
.gr-b{position:absolute;left:4px;right:4px;z-index:2;border-radius:7px;padding:5px 8px;overflow:hidden;font-size:13px;line-height:1.25;cursor:pointer;
  background:#D5E1EB;color:#24445C;border:1.5px dashed #7F96AA;text-align:left}
.gr-b b{font-weight:600}
.gr-m{position:absolute;left:3px;right:3px;z-index:2;display:flex;flex-direction:column;justify-content:flex-start;gap:1px;padding:4px 6px 3px 10px;border:1px solid #DCE3E8;border-radius:7px;
  background:#fff;text-align:left;overflow:hidden;box-shadow:inset 4px 0 0 var(--c);line-height:1.15;cursor:pointer}
.gr-m:hover{border-color:#9FB0BD}
.gr-m .l{display:flex;align-items:baseline;gap:6px;min-width:0;white-space:nowrap}
.gr-m .h{flex:none;font-weight:700;font-size:13px;color:#24445C;font-variant-numeric:tabular-nums}
.gr-m .c{flex:1;min-width:0;font-weight:600;font-size:14px;color:var(--n);overflow:hidden;text-overflow:ellipsis}
.gr-m .s{flex:1;min-width:0;font-size:13px;color:#4D6375;overflow:hidden;text-overflow:ellipsis}
.gr-m .v{flex:none;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--n);white-space:normal;overflow-wrap:anywhere}
.gr-m .i{flex:none;display:flex;gap:4px;align-self:center;margin-left:auto;color:var(--m)}
.gr-m .i svg{width:13px;height:13px}
.gr-m.curta{flex-direction:row;align-items:center;gap:6px;padding-top:0;padding-bottom:0}
.gr-m.concluida{background:#F3F9F5}
.gr-m.faltou{background:#FDF1F0}
.gr-m.faltou .c{text-decoration:line-through;color:#8C1D18}
.gr-m.cancelada{background:transparent;border-style:dashed;opacity:.75;z-index:1}
.gr-m.cancelada .c{text-decoration:line-through}
.gr-m.cobrar{border:2px solid var(--y)}
.gr-m.passada:not(.cobrar){opacity:.62}
.gr-agora{position:absolute;left:-5px;right:0;height:2px;background:#E8590C;z-index:3;pointer-events:none}
.gr-agora::before{content:"";position:absolute;left:0;top:-4px;width:10px;height:10px;border-radius:50%;background:#E8590C}
.gr-fechado{position:absolute;left:50%;top:40px;transform:translateX(-50%);z-index:4;padding:8px 14px;border-radius:999px;background:#fff;color:var(--m);font-weight:600;font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,.08);white-space:nowrap}
.li{display:grid;gap:8px;padding:12px 12px 110px;background:var(--bg);min-height:100%}
.li-m{display:grid;grid-template-columns:62px minmax(0,1fr) auto;gap:4px 12px;align-items:center;width:100%;padding:12px;border:1px solid var(--l);border-radius:10px;background:#fff;text-align:left;box-shadow:inset 4px 0 0 var(--c)}
.li-m .h{font:800 22px/1 var(--disp);font-variant-numeric:tabular-nums}
.li-m .h small{display:block;font:600 12px/1.3 var(--body);color:var(--m)}
.li-m .c{font-weight:600}
.li-m .s{font-size:14px;color:var(--m)}
.li-m .e{grid-column:3;grid-row:1/span 2;display:grid;justify-items:end;gap:4px}
@media (max-width:899px){.ag ~ .fab{width:54px;height:54px;border-radius:16px;right:14px}}
`;
let cssPosto = false;
function porCss() { if (!cssPosto) { cssPosto = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); } }

export function Agenda({ titulo }) {
  porCss();
  const app = useApp();
  const { cat, versao, abrir, eu, pode } = app;
  const [dia, setDiaRaw] = useState(() => lerS('agenda-dia', hojeISO()));
  const [vista, setVistaRaw] = useState(() => lerS('agenda-vista', innerWidth < 380 ? 'lista' : 'grelha'));
  const [filtro, setFiltro] = useState(() => lerS('agenda-filtro', 'todos'));
  const [canceladas, setCanceladas] = useState(false);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  const rolou = useRef(null);
  const dataInput = useRef(null);
  const seg = segundaDe(dia);

  const setDia = (d) => { setDiaRaw(d); guardarS('agenda-dia', d); };
  const setVista = (v) => { setVistaRaw(v); guardarS('agenda-vista', v); };
  const mudarFiltro = (f) => { setFiltro(f); guardarS('agenda-filtro', f); };

  useEffect(() => {
    let vivo = true;
    setErro(null);
    rpc('gestao_agenda', { p_de: seg, p_ate: somaDias(seg, 6) })
      .then((r) => vivo && setDados({ ...r, seg }))
      .catch((e) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [seg, versao]);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 60000); return () => clearInterval(t); }, []);

  const membros = useMemo(() => (dados?.equipa || []).filter((e) => e.faz_cortes), [dados]);
  const visiveis = filtro === 'todos' || !membros.some((e) => e.id === filtro) ? membros : membros.filter((e) => e.id === filtro);
  const porDia = useMemo(() => {
    const m = {};
    for (const x of dados?.marcacoes || []) (m[diaISO(x.inicio)] ??= []).push(x);
    return m;
  }, [dados]);
  const doDia = (porDia[dia] || []).filter((x) => (canceladas || x.estado !== 'cancelada') && visiveis.some((e) => e.id === x.equipa_id));
  const bloqDia = (dados?.bloqueios || []).filter((b) => diaISO(b.inicio) <= dia && diaISO(new Date(new Date(b.fim) - 1).toISOString()) >= dia);
  const ativas = doDia.filter((x) => x.estado !== 'cancelada' && x.estado !== 'faltou');
  const porCobrar = doDia.filter((x) => (x.estado === 'marcada' && new Date(x.inicio) < agora) || (x.estado === 'concluida' && !x.cobrada));
  const previsto = ativas.reduce((s, x) => s + x.preco_cent, 0);
  const hoje = hojeISO();

  // limites do dia: da hora de abrir à hora de fechar (as marcações fora de horas alargam-nos)
  const turnos = (dados?.horarios || []).filter((h) => h.dia_semana === dowISO(dia) && visiveis.some((e) => e.id === h.equipa_id));
  const minDe = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  let ini = turnos.length ? Math.min(...turnos.map((t) => minDe(t.inicio))) : 9 * 60;
  let fim = turnos.length ? Math.max(...turnos.map((t) => minDe(t.fim))) : 19 * 60;
  for (const x of doDia) { ini = Math.min(ini, minutosDoDia(x.inicio)); fim = Math.max(fim, minutosDoDia(x.inicio) + x.duracao_min); }
  ini = Math.max(0, ini);
  fim = Math.min(24 * 60, fim);
  const altura = (fim - ini) * PPM;
  const agoraMin = minutosDoDia(new Date(agora).toISOString());

  // ao abrir hoje, rola até perto da hora atual
  useEffect(() => {
    if (!dados || vista !== 'grelha' || rolou.current === dia) return;
    rolou.current = dia;
    const c = document.querySelector('.ag-rolo');
    if (c && dia === hoje && agoraMin > ini) c.scrollTop = Math.max(0, (agoraMin - ini - 60) * PPM);
    else if (c) c.scrollTop = 0;
  }, [dados, dia, vista]);

  // espaços livres de cada barbeiro, em botões todos do mesmo tamanho (o intervalo entre vagas,
  // nunca menos de 15 min), a começar logo a seguir a cada marcação para não ficar tempo morto.
  // O resto que não chega a um botão (ex.: 10 min antes da marcação seguinte) fica liso, sem botão.
  const passo = Math.max(15, eu.passo_min || 15);
  const livres = (membro, tr) => {
    const ocup = [
      ...doDia.filter((x) => x.equipa_id === membro.id && x.estado !== 'cancelada')
        .map((x) => [minutosDoDia(x.inicio), minutosDoDia(x.inicio) + x.duracao_min]),
      ...bloqDia.filter((b) => !b.equipa_id || b.equipa_id === membro.id)
        .map((b) => [diaISO(b.inicio) < dia ? 0 : minutosDoDia(b.inicio), diaISO(b.fim) > dia ? 24 * 60 : (minutosDoDia(b.fim) || 24 * 60)]),
    ].sort((p, q) => p[0] - q[0]);
    const slots = [];
    const sobras = [];
    for (const t of tr) {
      let k = minDe(t.inicio);
      const fimT = minDe(t.fim);
      while (k < fimT) {
        const o = ocup.find(([a0, a1]) => a0 <= k && a1 > k);
        if (o) { k = o[1]; continue; }
        const lim = Math.min(fimT, ...ocup.filter(([a0]) => a0 > k).map(([a0]) => a0));
        for (; k + passo <= lim; k += passo) slots.push([k, k + passo]);
        if (k < lim) { sobras.push([k, lim]); k = lim; }
      }
    }
    return { slots, sobras };
  };
  const foraDoHorario = (tr) => {
    const ts = [...tr].map((t) => [minDe(t.inicio), minDe(t.fim)]).sort((p, q) => p[0] - q[0]);
    const r = [];
    let k = ini;
    // o intervalo entre dois períodos do mesmo dia é a pausa (almoço); antes do 1.º e depois do último é fora do horário
    ts.forEach(([a0, a1], i) => { if (a0 > k) r.push([k, a0, i ? 'Pausa' : 'Fora do horário']); k = Math.max(k, a1); });
    if (k < fim) r.push([k, fim, 'Fora do horário']);
    return ts.length ? r : [[ini, fim, 'Fora do horário']];
  };
  const fmtH = (m) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;

  const mostrarMarcacao = (x) => {
    const cor = membros.find((e) => e.id === x.equipa_id)?.cor || '#FECC17';
    const passada = new Date(x.fim) < agora;
    const cobrar = (x.estado === 'marcada' && new Date(x.inicio) < agora) || (x.estado === 'concluida' && !x.cobrada);
    const rot = `${hora(x.inicio, TZ)}, ${x.nome}, ${x.servico}${x.estado !== 'marcada' ? ', ' + x.estado : ''}${cobrar ? ', por cobrar' : ''}`;
    const top = (minutosDoDia(x.inicio) - ini) * PPM;
    const h = Math.max(22, x.duracao_min * PPM - 2);
    // Sempre as três coisas: hora, nome e corte. Com altura para 3 linhas (20 min ou mais), cada uma tem a sua
    // linha e o nome e o corte podem ocupar mais do que uma; nas de 15 min, hora e nome na 1.ª linha e o corte na 2.ª.
    const icones = html`<span class="i">
      ${x.origem === 'online' ? html`<${Icone} n="online" />` : null}
      ${x.notas_cliente || x.cliente_notas || x.notas_internas ? html`<${Icone} n="nota" />` : null}
      ${x.estado === 'concluida' && x.cobrada ? html`<${Icone} n="ok" style="color:var(--ok)" />` : null}</span>`;
    const disp = h - 9;                                     // tira a borda e o espaço de dentro
    const LH = 15, LN = 16.1, LS = 15;                      // altura de uma linha: hora, nome, corte
    const pilha = disp >= LH + LN + LS + 2;
    const linhasNome = disp >= LH + 2 * LN + LS + 3 ? 2 : 1;
    const linhasCorte = Math.max(1, Math.floor((disp - LH - LN * linhasNome - 3) / LS));
    const cls = `gr-m ${x.estado}${!pilha && disp < LN + LS + 1 ? ' curta' : ''}${passada ? ' passada' : ''}${cobrar ? ' cobrar' : ''}`;
    return html`<button type="button" class=${cls} style=${`top:${top}px;height:${h}px;--c:${cor}`} aria-label=${rot}
        onClick=${() => abrir(DetalheMarcacao, { m: x })}>
      ${pilha
        ? html`<span class="l"><span class="h">${hora(x.inicio, TZ)}–${hora(x.fim, TZ)}</span>${icones}</span>
          <span class="c v" style=${`--n:${linhasNome}`}>${x.nome}</span>
          <span class="s v" style=${`--n:${linhasCorte}`}>${x.servico}</span>`
        : disp >= LN + LS + 1
          ? html`<span class="l"><span class="h">${hora(x.inicio, TZ)}</span><span class="c">${x.nome}</span></span>
            <span class="l"><span class="s">${x.servico}</span>${icones}</span>`
          : html`<span class="h">${hora(x.inicio, TZ)}</span><span class="c">${x.nome}</span><span class="s">${x.servico}</span>`}
    </button>`;
  };

  const contagem = (d) => (porDia[d] || []).filter((x) => x.estado !== 'cancelada' && visiveis.some((e) => e.id === x.equipa_id)).length;
  const maxSemana = Math.max(1, ...[0, 1, 2, 3, 4, 5, 6].map((i) => contagem(somaDias(seg, i))));
  const tira = html`<div class="sem" role="group" aria-label="Dias da semana">
    <button class="ib" onClick=${() => setDia(somaDias(dia, -7))} aria-label="Semana anterior"><${Icone} n="esq" /></button>
    ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = somaDias(seg, i);
      const n = contagem(d);
      const fechado = !(dados?.horarios || []).some((h) => h.dia_semana === dowISO(d));
      return html`<button class=${`sem-d${d === hoje ? ' hoje' : ''}${fechado ? ' fechado' : ''}`} aria-pressed=${d === dia} onClick=${() => setDia(d)}
        aria-label=${`${tituloDia(d)}, ${n} marcações`}><small>${d === hoje ? 'hoje' : SEMANA[dowISO(d)]}</small><b>${+d.slice(8)}</b>
        <span class="carga" aria-hidden="true"><i style=${`width:${dados ? Math.round((n / maxSemana) * 100) : 0}%`}></i></span></button>`;
    })}
    <button class="ib" onClick=${() => setDia(somaDias(dia, 7))} aria-label="Semana seguinte"><${Icone} n="dir" /></button>
  </div>`;

  let corpo;
  if (erro) corpo = html`<div class="pad"><p class="erro" role="alert">${erro}</p></div>`;
  else if (!dados || dados.seg !== seg) corpo = html`<${Carregar} />`;
  else if (!membros.length) {
    corpo = html`<div class="pad"><p class="vazio">Não tens nenhuma agenda para ver.${pode('agenda_todos') ? '' : ' Se precisas de ver a dos barbeiros, pede ao Miguel a permissão «Ver a agenda de toda a equipa».'}</p></div>`;
  }
  else if (vista === 'lista') {
    corpo = html`<div class="li">
      ${doDia.length === 0 ? html`<p class="vazio">Sem marcações neste dia.</p>` : null}
      ${[...doDia].sort((a, b) => a.inicio.localeCompare(b.inicio)).map((x) => {
        const e = membros.find((m) => m.id === x.equipa_id);
        const cobrar = (x.estado === 'marcada' && new Date(x.inicio) < agora) || (x.estado === 'concluida' && !x.cobrada);
        return html`<button class="li-m" style=${`--c:${e?.cor || '#ccc'}`} onClick=${() => abrir(DetalheMarcacao, { m: x })}>
          <span class="h">${hora(x.inicio, TZ)}<small>${x.duracao_min} min</small></span>
          <span><span class="c">${x.nome}</span><br /><span class="s">${x.servico} · ${e?.nome.split(' ')[0] || ''}</span></span>
          <span class="e">
            ${x.estado === 'concluida' ? html`<span class="selo ok">${x.cobrada ? 'Cobrada' : 'Concluída'}</span>` : null}
            ${x.estado === 'faltou' ? html`<span class="selo err">Faltou</span>` : null}
            ${x.estado === 'cancelada' ? html`<span class="selo cinza">Cancelada</span>` : null}
            ${cobrar && x.estado === 'marcada' ? html`<span class="selo warn">Por cobrar</span>` : null}
            ${x.origem === 'online' ? html`<span class="selo info">Online</span>` : null}
          </span></button>`;
      })}
      ${bloqDia.filter((b) => !b.equipa_id || visiveis.some((e) => e.id === b.equipa_id)).map((b) => html`
        <button class="li-m" style="--c:#9FB0BD;background:#F4F6F8" onClick=${() => abrir(DetalheBloqueio, { b })}>
          <span class="h"><${Icone} n="cadeado" /></span>
          <span><span class="c">${b.motivo || 'Bloqueado'}</span><br /><span class="s">${diaISO(b.inicio) === dia ? hora(b.inicio, TZ) : 'dia todo'} – ${diaISO(b.fim) === dia ? hora(b.fim, TZ) : '…'} · ${b.equipa_id ? membros.find((e) => e.id === b.equipa_id)?.nome.split(' ')[0] : 'Barbearia toda'}</span></span>
          <span></span></button>`)}
    </div>`;
  } else {
    const colunas = `44px repeat(${visiveis.length}, minmax(${visiveis.length > 2 ? 110 : 140}px, 1fr))`;
    corpo = html`<div class="gr" style=${`grid-template-columns:${colunas};min-width:${44 + visiveis.length * 110}px`}>
      <div class="gr-cab" style=${`grid-column:1/-1;grid-template-columns:${colunas}`}>
        <div></div>
        ${visiveis.map((e) => html`<div><span class="bola" style=${`background:${e.cor}`}></span>${e.nome.split(' ')[0]}</div>`)}
      </div>
      <div class="gr-horas" style=${`height:${altura}px`}>
        ${[ini, ...Array.from({ length: 25 }, (_, h) => h * 60).filter((m) => m > ini && m <= fim)].map((m) => html`<span style=${`top:${(m - ini) * PPM}px`}>${fmtH(m)}</span>`)}
      </div>
      ${visiveis.map((e) => {
        const tr = turnos.filter((t) => t.equipa_id === e.id);
        const lv = livres(e, tr);
        return html`<div class="gr-col" style=${`height:${altura}px`}>
          ${foraDoHorario(tr).map(([a0, a1, rot]) => html`
            <div class="gr-fora" style=${`top:${(a0 - ini) * PPM}px;height:${(a1 - a0) * PPM}px`}>${(a1 - a0) >= 15 ? rot : ''}</div>`)}
          <div class="gr-linhas">${Array.from({ length: 49 }, (_, i) => i * 30).filter((m) => m > ini && m < fim).map((m) => html`
            <i class=${m % 60 ? 'meia' : ''} style=${`top:${(m - ini) * PPM}px`}></i>`)}</div>
          ${lv.sobras.map(([a0, a1]) => html`<div class="gr-sobra" aria-hidden="true" style=${`top:${(a0 - ini) * PPM + 1}px;height:${Math.max(2, (a1 - a0) * PPM - 2)}px`}></div>`)}
          ${lv.slots.map(([a0, a1]) => {
            const cls = `gr-livre${dia < hoje || (dia === hoje && a1 <= agoraMin) ? ' passado' : ''}`;
            const st = `top:${(a0 - ini) * PPM + 1}px;height:${passo * PPM - 2}px`;
            const rot = html`<span>${Math.floor(a0 / 60)}h${String(a0 % 60).padStart(2, '0')}</span>`;
            // na agenda dos outros, sem permissão para marcar nem bloquear, a hora livre só se vê
            return e.id === eu.id || pode('marcar_todos') || pode('bloquear_todos')
              ? html`<button type="button" class=${cls} style=${st} aria-label=${`Livre às ${fmtH(a0)} com ${e.nome.split(' ')[0]}: marcar ou bloquear`}
                  onClick=${() => abrir(AcoesRapidas, { dia, minutos: a0, equipa_id: e.id })}>${rot}</button>`
              : html`<div class=${cls + ' so-ver'} style=${st}>${rot}</div>`;
          })}
          ${tr.length === 0 ? html`<span class="gr-fechado">Não trabalha</span>` : null}
          ${bloqDia.filter((b) => !b.equipa_id || b.equipa_id === e.id).map((b) => {
            const a = Math.max(ini, diaISO(b.inicio) < dia ? 0 : minutosDoDia(b.inicio));
            const z = Math.min(fim, diaISO(b.fim) > dia ? 24 * 60 : minutosDoDia(b.fim) || 24 * 60);
            if (z <= a) return null;
            return html`<button type="button" class="gr-b" style=${`top:${(a - ini) * PPM}px;height:${(z - a) * PPM - 2}px`}
              onClick=${(ev) => { ev.stopPropagation(); abrir(DetalheBloqueio, { b }); }}><${Icone} n="cadeado" t="13" /> <b>${b.motivo || 'Bloqueado'}</b></button>`;
          })}
          ${doDia.filter((x) => x.equipa_id === e.id).map((x) => mostrarMarcacao(x))}
          ${dia === hoje && agoraMin >= ini && agoraMin <= fim ? html`<div class="gr-agora" style=${`top:${(agoraMin - ini) * PPM}px`}></div>` : null}
        </div>`;
      })}
    </div>`;
  }

  return html`
    <${Barra} titulo=${tituloDia(dia)}>
      ${dia !== hoje ? html`<button class="hoje-btn" onClick=${() => setDia(hoje)}>Hoje</button>` : null}
      <span style="position:relative;display:inline-grid">
        <button class="ib" aria-label="Escolher data" onClick=${() => { try { dataInput.current.showPicker(); } catch { dataInput.current.focus(); } }}><${Icone} n="agenda" /></button>
        <input ref=${dataInput} type="date" value=${dia} onChange=${(e) => e.currentTarget.value && setDia(e.currentTarget.value)}
          style="position:absolute;inset:0;opacity:0;pointer-events:none" tabindex="-1" aria-hidden="true" />
      </span>
      <button class="ib" onClick=${() => setVista(vista === 'grelha' ? 'lista' : 'grelha')} aria-label=${vista === 'grelha' ? 'Ver em lista' : 'Ver em grelha'}>
        <${Icone} n=${vista === 'grelha' ? 'lista' : 'grelha'} /></button>
    <//>
    <div class="conteudo ag">
      <${Demo} />
      ${tira}
      <div class="res">
        ${membros.length > 1 ? html`<${Seg} rotulo="Barbeiro" valor=${filtro} aoMudar=${mudarFiltro}
           opcoes=${[['todos', 'Todos'], ...membros.map((e) => [e.id, e.nome.split(' ')[0]])]} />` : null}
        <span class="soma"><span><b>${ativas.length}</b> marc. · <b>${euros(previsto)}</b></span>
          ${porCobrar.length ? html`<span class="selo warn">${porCobrar.length} por cobrar</span>` : null}
          ${(porDia[dia] || []).some((x) => x.estado === 'cancelada') ? html`<button class="chip" style="min-height:26px;padding:0 9px;font-size:12px" aria-pressed=${canceladas}
            onClick=${() => setCanceladas(!canceladas)}>${((n) => `${n} ${n === 1 ? 'cancelada' : 'canceladas'}`)((porDia[dia] || []).filter((x) => x.estado === 'cancelada').length)}</button>` : null}</span>
      </div>
      <div class="ag-rolo">${corpo}</div>
    </div>
    <button class="fab" aria-label="Nova marcação ou bloqueio" onClick=${() => abrir(AcoesRapidas, { dia, equipa_id: filtro !== 'todos' ? filtro : (pode('marcar_todos') ? null : eu.id) })}><${Icone} n="mais_b" /></button>`;
}
