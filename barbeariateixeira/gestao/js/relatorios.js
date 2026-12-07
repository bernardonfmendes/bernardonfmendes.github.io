// Ecrã Relatórios: marcações, faturação, barbeiros, serviços, pagamentos e horas mais procuradas.
import { rpc } from '../../agenda/js/api.js';
import {
  html, useState, useEffect, useApp, Icone, Carregar, Barra, Demo, Seg,
  euros, METODOS, ORIGENS, hojeISO, somaDias, dowISO, mesCurto,
} from './ui.js';

const CSS = `
.rel{max-width:980px;margin:0 auto;padding:12px 14px calc(var(--nav-h) + 40px)}
.rel-f{display:grid;gap:8px;margin-bottom:14px}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
@media (min-width:700px){.kpis{grid-template-columns:repeat(4,minmax(0,1fr))}}
.kpi{padding:12px 14px;background:#fff;border:1px solid var(--l);border-radius:10px}
.kpi p:first-child{font-size:13px;color:var(--m);font-weight:600}
.kpi b{display:block;font:800 34px/1.05 var(--disp);margin:4px 0 2px;font-variant-numeric:tabular-nums}
.kpi small{font-size:13px;color:var(--m)}
.bloco{margin-top:12px;padding:14px 16px 16px;background:#fff;border:1px solid var(--l);border-radius:10px}
.bloco h2{font:800 24px/1.1 var(--disp);margin-bottom:2px}
.bloco .sub{font-size:13px;color:var(--m);margin-bottom:12px}
.leg{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--m);margin-bottom:8px}
.leg span{display:inline-flex;align-items:center;gap:6px}
.leg i{display:inline-block;width:12px;height:12px;border-radius:3px}
.col-g{position:relative;height:170px;margin-left:44px;display:flex;align-items:flex-end;gap:2px;border-bottom:1px solid #9FB0BD}
.col-g .gl{position:absolute;left:0;right:0;border-top:1px solid var(--l2);pointer-events:none}
.col-g .gl span{position:absolute;right:calc(100% + 6px);top:-8px;font-size:11px;color:var(--m);white-space:nowrap;font-variant-numeric:tabular-nums}
.col-g button{flex:1;height:100%;display:flex;align-items:flex-end;padding:0;border:0;background:transparent;position:relative;z-index:1}
.col-g button i{display:block;width:100%;border-radius:4px 4px 0 0;background:var(--cor,#1F4E70);min-height:1px}
.col-g button.fut i{background:repeating-linear-gradient(135deg,#8FB3D1 0 4px,#C3D6E6 4px 8px)}
.col-g button[aria-pressed=true] i{outline:2px solid var(--y);outline-offset:1px}
.col-x{display:flex;gap:2px;margin-left:44px;margin-top:4px}
.col-x span{flex:1;text-align:center;font-size:11px;color:var(--m);white-space:nowrap;overflow:visible}
.leitura{min-height:22px;font-size:14px;margin-bottom:6px}
.barras{display:grid;gap:10px}
.barra-l{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 10px;font-size:14px}
.barra-l .v{font-weight:600;font-variant-numeric:tabular-nums;text-align:right}
.barra-l .t{grid-column:1/-1;height:10px;border-radius:4px;background:var(--l2)}
.barra-l .t i{display:block;height:100%;border-radius:4px;background:var(--cor,#1F4E70)}
.mapa{display:grid;gap:3px;font-size:11px;color:var(--m)}
.mapa div{border-radius:3px;min-height:26px}
.tab{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}
.tab th,.tab td{padding:6px 8px;border-bottom:1px solid var(--l2);text-align:right;font-variant-numeric:tabular-nums}
.tab th:first-child,.tab td:first-child{text-align:left}
`;
let cssPosto = false;
const porCss = () => { if (!cssPosto) { cssPosto = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); } };

// cor de gráfico de cada barbeiro: o mesmo tom da agenda, mais escuro para se ver bem no branco
const CORES_GRAF = ['#257de0', '#c98500', '#00a888', '#e24d8b', '#6a4ce2'];
function corGrafico(cor, i) {
  const c = String(cor || '').toLowerCase();
  if (c === '#fecc17') return '#c98500';
  if (c === '#5fb0e6') return '#257de0';
  return CORES_GRAF[i % CORES_GRAF.length];
}
const AZUL_SEQ = ['#eef4fb', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const ultimoDiaMes = (iso) => { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)); return d.toISOString().slice(0, 10); };
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function periodo(p) {
  const h = hojeISO();
  const mes1 = h.slice(0, 8) + '01';
  if (p === 'hoje') return [h, h];
  if (p === '7') return [somaDias(h, -6), h];
  if (p === 'mes') return [mes1, ultimoDiaMes(h)];
  if (p === 'mes_ant') { const a = somaDias(mes1, -1); return [a.slice(0, 8) + '01', a]; }
  if (p === '90') return [somaDias(h, -89), h];
  return [h.slice(0, 4) + '-01-01', h];
}

function Colunas({ dados }) {
  const [sel, setSel] = useState(null);
  const max = Math.max(1, ...dados.map((d) => d.valor));
  const passo = max > 200000 ? 100000 : max > 100000 ? 50000 : max > 40000 ? 20000 : max > 10000 ? 5000 : 2000;
  const topo = Math.ceil(max / passo) * passo;
  const linhas = [0.5, 1].map((f) => topo * f);
  const cada = Math.ceil(dados.length / 8);
  const d = sel != null ? dados[sel] : null;
  return html`<div>
    <p class="leitura" aria-live="polite">${d ? html`<b>${d.rotuloLongo}</b>: ${euros(d.valor)} ${d.futuro ? 'previstos' : 'cobrados'}${d.n != null ? ` · ${d.n} marcações` : ''}`
      : html`<span class="mut">Toca numa coluna para ver o dia.</span>`}</p>
    <div class="col-g" onMouseLeave=${() => setSel(null)}>
      ${linhas.map((v) => html`<div class="gl" style=${`bottom:${(v / topo) * 100}%`}><span>${euros(v).replace(/\s?€/, '')}€</span></div>`)}
      ${dados.map((x, i) => html`<button type="button" class=${x.futuro ? 'fut' : ''} aria-pressed=${sel === i}
        aria-label=${`${x.rotuloLongo}: ${euros(x.valor)}`} onMouseEnter=${() => setSel(i)} onFocus=${() => setSel(i)} onClick=${() => setSel(i)}>
        <i style=${`height:${(x.valor / topo) * 100}%`}></i></button>`)}
    </div>
    <div class="col-x" aria-hidden="true">${dados.map((x, i) => html`<span>${i % cada === 0 ? x.rotulo : ''}</span>`)}</div>
  </div>`;
}

function Barras({ linhas }) {
  const max = Math.max(1, ...linhas.map((l) => l.valor));
  return html`<div class="barras">${linhas.map((l) => html`<div class="barra-l" style=${l.cor ? `--cor:${l.cor}` : ''}>
    <span>${l.rotulo}</span><span class="v">${l.texto}</span>
    <span class="t"><i style=${`width:${Math.max(1, (l.valor / max) * 100)}%`}></i></span></div>`)}</div>`;
}

export function Relatorios({ titulo }) {
  porCss();
  const { pode, cat, versao, toast } = useApp();
  const todos = pode('relatorios_todos');
  const [p, setP] = useState('mes');
  const [quem, setQuem] = useState(null);
  const [r, setR] = useState(null);
  const [erro, setErro] = useState(null);
  const [de, ate] = periodo(p);
  const membros = cat.equipa.filter((e) => e.faz_cortes);

  useEffect(() => {
    let vivo = true;
    setR(null); setErro(null);
    rpc('gestao_relatorio', { p_de: de, p_ate: ate, p_equipa: quem })
      .then((x) => vivo && setR(x)).catch((e) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [p, quem, versao]);

  async function exportar() {
    try {
      const linhas = await rpc('gestao_exportar', { p_de: de, p_ate: ate });
      const cols = ['data', 'hora', 'barbeiro', 'servico', 'minutos', 'preco', 'cliente', 'telemovel', 'email', 'estado', 'origem', 'cobrado'];
      const q = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const csv = '﻿' + [cols.join(';'), ...linhas.map((l) => cols.map((c) => q(typeof l[c] === 'number' && c !== 'minutos' ? String(l[c]).replace('.', ',') : l[c])).join(';'))].join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `marcacoes-${de}-a-${ate}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      toast(`${linhas.length} marcações exportadas`);
    } catch (e) { toast(e.message); }
  }

  let corpo;
  if (erro) corpo = html`<p class="erro">${erro}</p>`;
  else if (!r) corpo = html`<${Carregar} />`;
  else {
    const t = r.totais;
    const minH = r.por_membro.reduce((s, m) => s + m.minutos_horario - m.minutos_bloqueados, 0);
    const minM = r.por_membro.reduce((s, m) => s + m.minutos_marcados, 0);
    const hoje = hojeISO();
    const dias = r.por_dia.map((d) => {
      const fut = d.dia > hoje;
      return { rotulo: r.por_dia.length > 31 ? `${+d.dia.slice(8)}/${+d.dia.slice(5, 7)}` : `${+d.dia.slice(8)}`,
               rotuloLongo: `${SEM[dowISO(d.dia)]} ${+d.dia.slice(8)} ${mesCurto(+d.dia.slice(5, 7))}`,
               valor: fut ? d.previsto_cent : d.registado_cent, futuro: fut, n: d.marcacoes };
    });
    const totalMet = Object.values(r.por_metodo).reduce((s, v) => s + v, 0);
    const totalOrig = Object.values(r.por_origem).reduce((s, v) => s + v, 0);
    const maxMapa = Math.max(1, ...r.mapa.map((x) => x.n));
    const horas = [...new Set(r.mapa.map((x) => x.hora))].sort((a, b) => a - b);
    const hs = horas.length ? Array.from({ length: horas[horas.length - 1] - horas[0] + 1 }, (_, i) => horas[0] + i) : [];
    const dsem = [1, 2, 3, 4, 5, 6, 0].filter((d) => r.mapa.some((x) => x.dia_semana === d));

    corpo = html`
      <div class="kpis">
        <div class="kpi"><p>Faturado</p><b>${euros(t.registado_cent)}</b><small>${t.produtos_cent ? `${euros(t.produtos_cent)} em produtos · ` : ''}previsto ${euros(t.previsto_cent)}</small></div>
        <div class="kpi"><p>Cortes feitos</p><b>${t.concluidas}</b><small>${t.por_fazer} por fazer</small></div>
        <div class="kpi"><p>Clientes</p><b>${t.clientes}</b><small>${t.novos} novos</small></div>
        <div class="kpi"><p>Valor médio</p><b>${euros(t.concluidas ? Math.round(t.servicos_cent / t.concluidas) : 0)}</b><small>por corte cobrado</small></div>
        <div class="kpi"><p>Ocupação</p><b>${pct(minM, minH)}%</b><small>das horas de trabalho</small></div>
        <div class="kpi"><p>Marcado online</p><b>${pct(t.online, t.marcacoes)}%</b><small>${t.online} pelo site${t.antecedencia_horas != null ? ` · ${Math.round(t.antecedencia_horas / 24)} dias antes, em média` : ''}</small></div>
        <div class="kpi"><p>Faltas</p><b>${pct(t.faltas, t.faltas + t.concluidas)}%</b><small>${t.faltas} ${t.faltas === 1 ? 'pessoa faltou' : 'pessoas faltaram'}</small></div>
        <div class="kpi"><p>Cancelamentos</p><b>${t.canceladas_cliente + t.canceladas_equipa}</b><small>${t.canceladas_cliente} pelo cliente</small></div>
      </div>

      ${dias.length > 1 ? html`<section class="bloco"><h2>Por dia</h2>
        <p class="sub">O que se cobrou em cada dia. Os dias que ainda não chegaram mostram o previsto pelas marcações.</p>
        <div class="leg"><span><i style="background:#1F4E70"></i>Cobrado</span>${dias.some((d) => d.futuro) ? html`<span><i style="background:repeating-linear-gradient(135deg,#8FB3D1 0 3px,#C3D6E6 3px 6px)"></i>Previsto</span>` : null}</div>
        <${Colunas} dados=${dias} />
        <details style="margin-top:10px"><summary class="mut peq-t" style="cursor:pointer">Ver em tabela</summary>
          <table class="tab"><thead><tr><th>Dia</th><th>Marcações</th><th>Cobrado</th><th>Previsto</th></tr></thead>
          <tbody>${r.por_dia.filter((d) => d.marcacoes || d.registado_cent).map((d) => html`<tr><td>${SEM[dowISO(d.dia)]} ${+d.dia.slice(8)}/${+d.dia.slice(5, 7)}</td><td>${d.marcacoes}</td><td>${euros(d.registado_cent)}</td><td>${euros(d.previsto_cent)}</td></tr>`)}</tbody></table>
        </details></section>` : null}

      ${r.por_membro.length > 1 ? html`<section class="bloco"><h2>Por barbeiro</h2>
        <p class="sub">Faturado no período, cortes e ocupação das horas de trabalho.</p>
        <${Barras} linhas=${r.por_membro.map((m, i) => ({
          rotulo: html`<b>${m.nome}</b> <span class="mut">· ${m.marcacoes} marcações · ${pct(m.minutos_marcados, m.minutos_horario - m.minutos_bloqueados)}% ocupado${m.faltas ? ` · ${m.faltas} ${m.faltas === 1 ? 'falta' : 'faltas'}` : ''}</span>`,
          texto: euros(m.registado_cent), valor: m.registado_cent, cor: corGrafico(m.cor, i) }))} /></section>` : null}

      <section class="bloco"><h2>Serviços mais pedidos</h2>
        <p class="sub">Marcações feitas ou por fazer, e o que valem a preço de tabela.</p>
        ${r.por_servico.length ? html`<${Barras} linhas=${r.por_servico.slice(0, 10).map((s) => ({
          rotulo: s.servico, texto: `${s.marcacoes} · ${euros(s.previsto_cent)}`, valor: s.marcacoes }))} />` : html`<p class="mut">Sem marcações no período.</p>`}</section>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px">
        <section class="bloco"><h2>Como pagam</h2><p class="sub">Do que se registou na caixa.</p>
          ${totalMet ? html`<${Barras} linhas=${Object.entries(r.por_metodo).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({
            rotulo: METODOS[k] || k, texto: `${pct(v, totalMet)}% · ${euros(v)}`, valor: v }))} />` : html`<p class="mut">Nada registado.</p>`}</section>
        <section class="bloco"><h2>De onde vêm</h2><p class="sub">Como foram feitas as marcações.</p>
          ${totalOrig ? html`<${Barras} linhas=${Object.entries(r.por_origem).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({
            rotulo: ORIGENS[k] || k, texto: `${pct(v, totalOrig)}% · ${v}`, valor: v }))} />` : html`<p class="mut">Sem marcações.</p>`}</section>
      </div>

      ${r.mapa.length ? html`<section class="bloco"><h2>Horas mais procuradas</h2>
        <p class="sub">Quantas marcações começam em cada hora. Mais escuro = mais procura.</p>
        <div class="mapa" style=${`grid-template-columns:34px repeat(${hs.length},minmax(0,1fr))`}>
          <span></span>${hs.map((h) => html`<span style="text-align:center">${h}h</span>`)}
          ${dsem.map((d) => html`<span style="align-self:center">${SEM[d]}</span>${hs.map((h) => {
            const n = r.mapa.find((x) => x.dia_semana === d && x.hora === h)?.n || 0;
            return html`<div title=${`${SEM[d]} ${h}h: ${n} marcações`} aria-label=${`${SEM[d]} ${h}h: ${n}`}
              style=${`background:${n ? AZUL_SEQ[Math.min(7, 1 + Math.floor((n / maxMapa) * 6.99))] : '#F4F6F8'}`}></div>`;
          })}`)}
        </div>
        <div class="leg" style="margin-top:10px"><span>Menos</span>${AZUL_SEQ.slice(1).map((c) => html`<i style=${`background:${c}`}></i>`)}<span>Mais</span></div>
      </section>` : null}
      ${todos ? html`<div style="margin-top:16px"><button class="btn sec" onClick=${exportar}><${Icone} n="descarregar" /> Exportar marcações (Excel / CSV)</button></div>` : null}`;
  }

  return html`
    <${Barra} titulo=${titulo} />
    <div class="conteudo">
      <${Demo} />
      <div class="rel">
        <div class="rel-f">
          <div class="chips" role="group" aria-label="Período">${[['hoje', 'Hoje'], ['7', '7 dias'], ['mes', 'Este mês'], ['mes_ant', 'Mês passado'], ['90', '90 dias'], ['ano', 'Este ano']].map(([v, t]) => html`
            <button type="button" class="chip" aria-pressed=${p === v} onClick=${() => setP(v)}>${t}</button>`)}</div>
          ${todos && membros.length > 1 ? html`<${Seg} rotulo="Barbeiro" valor=${quem} aoMudar=${setQuem} opcoes=${[[null, 'Todos'], ...membros.map((e) => [e.id, e.nome.split(' ')[0]])]} />` : null}
          <p class="mut peq-t">${+de.slice(8)} ${mesCurto(+de.slice(5, 7))} a ${+ate.slice(8)} ${mesCurto(+ate.slice(5, 7))} ${ate.slice(0, 4)}${todos ? '' : ' · só os teus números'}</p>
        </div>
        ${corpo}
      </div>
    </div>`;
}
