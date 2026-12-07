// Ecrã Caixa: o que entrou num dia, por método, e o que falta cobrar.
import { rpc } from '../../agenda/js/api.js';
import {
  html, useState, useEffect, useApp, useAcao, Icone, Carregar, Barra, Demo,
  hora, euros, TZ, METODOS, hojeISO, somaDias, tituloDia,
} from './ui.js';
import { DetalheMarcacao, Cobrar, VendaAvulsa } from './folhas.js';

export function Caixa({ titulo }) {
  const { abrir, versao, pode, mexeu, eu } = useApp();
  const [dia, setDia] = useState(hojeISO());
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(null);
  const { a, erro: erroA, correr } = useAcao();
  const [anular, setAnular] = useState(null);
  useEffect(() => {
    let vivo = true;
    setD(null); setErro(null);
    rpc('gestao_caixa', { p_dia: dia }).then((r) => vivo && setD(r)).catch((e) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [dia, versao]);

  const agora = new Date();
  const porCobrar = d ? d.marcacoes.filter((m) => !m.cobrada && m.estado !== 'faltou' && (m.estado === 'concluida' || new Date(m.inicio) < agora)) : [];
  const ordem = ['dinheiro', 'mbway', 'cartao', 'transferencia', 'outro'];
  const total = d?.total_cent || 0;

  return html`
    <${Barra} titulo=${titulo}>
      <button class="ib" aria-label="Dia anterior" onClick=${() => setDia(somaDias(dia, -1))}><${Icone} n="esq" /></button>
      <button class="ib" aria-label="Dia seguinte" onClick=${() => setDia(somaDias(dia, 1))} disabled=${dia >= hojeISO()}><${Icone} n="dir" /></button>
    <//>
    <div class="conteudo">
      <${Demo} />
      <div style="max-width:720px;margin:0 auto;padding:14px 14px calc(var(--nav-h) + 40px)">
        <p class="mut" style="font-weight:600">${tituloDia(dia)}${pode('caixa_toda') ? '' : ' · só as tuas vendas'}</p>
        ${erro ? html`<p class="erro">${erro}</p>` : !d ? html`<${Carregar} />` : html`
          <div class="cartao" style="padding:18px 18px 14px;margin-top:8px">
            <p class="mut peq-t">Entrou na caixa</p>
            <p style="font:800 54px/1 var(--disp);margin:4px 0 2px" class="num">${euros(total)}</p>
            <p class="mut peq-t">Previsto pelas marcações do dia: ${euros(d.previsto_cent)}</p>
            <div style="display:grid;gap:8px;margin-top:16px">
              ${ordem.filter((k) => d.por_metodo[k]).map((k) => html`<div>
                <div style="display:flex;justify-content:space-between;font-size:15px"><span>${METODOS[k]}</span><b class="num">${euros(d.por_metodo[k])}</b></div>
                <div style="height:8px;border-radius:4px;background:var(--l2);margin-top:4px"><div style=${`height:100%;border-radius:4px;background:#1F4E70;width:${Math.round(d.por_metodo[k] / total * 100)}%`}></div></div></div>`)}
              ${!total ? html`<p class="mut">Ainda nada registado neste dia.</p>` : null}
            </div>
          </div>

          ${porCobrar.length ? html`<p class="sec-t">Por cobrar</p>
            <div class="cartao" style="overflow:hidden">${porCobrar.map((m) => html`
              <div style="display:flex;gap:10px;align-items:center;padding:10px 12px;border-top:1px solid var(--l2)">
                <button onClick=${() => abrir(DetalheMarcacao, { m })} style="flex:1;text-align:left;border:0;background:none;padding:0">
                  <b>${hora(m.inicio, TZ)} · ${m.nome}</b><br /><span class="mut peq-t">${m.servico}</span></button>
                ${pode('cobrar') ? html`<button class="btn peq" onClick=${() => abrir(Cobrar, { m })}>Cobrar ${euros(m.preco_cent)}</button>` : html`<b>${euros(m.preco_cent)}</b>`}</div>`)}</div>` : null}

          <div style="display:flex;align-items:center;justify-content:space-between;margin:22px 0 8px">
            <p class="sec-t" style="margin:0">Registos</p>
            ${pode('cobrar') ? html`<button class="btn sec peq" onClick=${() => abrir(VendaAvulsa, {})}>+ Venda sem marcação</button>` : null}
          </div>
          ${erroA ? html`<p class="erro" role="alert" style="margin-bottom:8px">${erroA}</p>` : null}
          <div class="cartao" style="overflow:hidden">
            ${d.vendas.length === 0 ? html`<p class="vazio">Sem registos.</p>` : null}
            ${d.vendas.map((v) => html`<div style=${`display:flex;gap:10px;align-items:center;padding:10px 12px;border-top:1px solid var(--l2);${v.anulada ? 'opacity:.55' : ''}`}>
              <span style="width:52px" class="mut peq-t num">${hora(v.criado_em, TZ)}</span>
              <span style="flex:1;min-width:0"><b style=${v.anulada ? 'text-decoration:line-through' : ''}>${v.descricao}</b>
                <br /><span class="mut peq-t">${v.cliente || (v.tipo === 'produto' ? 'Produto' : 'Sem cliente')} · ${METODOS[v.metodo]} · ${(v.equipa || '').split(' ')[0]}</span></span>
              <b class="num" style=${v.anulada ? 'text-decoration:line-through' : ''}>${euros(v.valor_cent)}</b>
              ${v.anulada ? html`<span class="selo cinza">Anulada</span>`
                : anular === v.id ? html`<span class="btns"><button class="btn perigo peq" disabled=${a} onClick=${async () => {
                    try { await correr(() => rpc('gestao_anular_venda', { p_id: v.id }), 'Venda anulada'); setAnular(null); mexeu(); } catch { /* mostrado */ }
                  }}>Anular</button><button class="btn sec peq" onClick=${() => setAnular(null)}>Não</button></span>`
                : pode('anular_vendas') || (v.registado_por === eu.id && pode('cobrar'))
                  ? html`<button class="ib" aria-label=${`Anular ${v.descricao}`} title="Anular" onClick=${() => setAnular(v.id)}><${Icone} n="desfazer" t="20" /></button>` : null}
            </div>`)}
          </div>
          <p class="mut peq-t" style="margin-top:14px">Registo interno da barbearia, para saber o que entrou. Não substitui a faturação no programa certificado.</p>
        `}
      </div>
    </div>`;
}

