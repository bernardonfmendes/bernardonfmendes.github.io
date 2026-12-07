// Ecrã Clientes e a ficha de cada um.
import { rpc } from '../../agenda/js/api.js';
import {
  html, useState, useEffect, useRef, useApp, useAcao, Folha, Campo, Icone, Avatar, Carregar, Barra, Demo,
  hora, diaCurto, euros, telBonito, telDigitos, TZ, ESTADOS, haQuanto,
} from './ui.js';
import { NovaMarcacao, DetalheMarcacao } from './folhas.js';

export function Clientes({ titulo }) {
  const { abrir, versao, pode } = useApp();
  const [q, setQ] = useState('');
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(null);
  const t = useRef(null);
  useEffect(() => {
    clearTimeout(t.current);
    t.current = setTimeout(() => {
      rpc('gestao_clientes', { p_pesquisa: q, p_limite: q ? 80 : 60 }).then(setLista).catch((e) => setErro(e.message));
    }, q ? 220 : 0);
  }, [q, versao]);

  return html`
    <${Barra} titulo=${titulo}>
      ${pode('clientes_editar') ? html`<button class="ib" aria-label="Cliente novo" onClick=${() => abrir(EditarCliente, {})}><${Icone} n="mais_b" /></button>` : null}
    <//>
    <div class="conteudo">
      <${Demo} />
      <div style="position:sticky;top:0;z-index:3;padding:12px 14px;background:var(--bg)">
        <div style="position:relative"><span style="position:absolute;left:12px;top:12px;color:var(--m)"><${Icone} n="procurar" t="20" /></span>
          <input type="search" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} placeholder=${pode('clientes_contactos') ? 'Procurar por nome, telemóvel ou email…' : 'Procurar por nome…'} aria-label="Procurar clientes" autocomplete="off"
            style="width:100%;min-height:46px;padding:10px 12px 10px 40px;border:1.5px solid #B9C6D0;border-radius:10px;font-size:16px;background:#fff" /></div>
      </div>
      ${erro ? html`<p class="erro" style="margin:0 14px">${erro}</p>` : !lista ? html`<${Carregar} />` : html`
        <p class="mut peq-t" style="padding:0 16px 8px">${q ? `${lista.length} encontrados` : 'Os próximos a vir e os mais recentes'}</p>
        <div class="cartao" style="margin:0 12px calc(var(--nav-h) + 30px);overflow:hidden">
          ${lista.length === 0 ? html`<p class="vazio">Ninguém com esse nome ou número.</p>` : null}
          ${lista.map((c) => html`<button onClick=${() => abrir(FichaCliente, { id: c.id })}
            style="display:flex;gap:12px;align-items:center;width:100%;padding:12px 14px;border:0;border-top:1px solid var(--l2);background:#fff;text-align:left">
            <${Avatar} nome=${c.nome} />
            <span style="flex:1;min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.nome}</b>
              <span class="mut peq-t">${telBonito(c.telemovel) || 'sem telemóvel'} · ${c.visitas} ${c.visitas === 1 ? 'visita' : 'visitas'}</span></span>
            <span style="display:grid;justify-items:end;gap:3px;text-align:right" class="peq-t">
              ${c.proxima ? html`<span class="selo info">${diaCurto(c.proxima, TZ)}</span>` : html`<span class="mut">${haQuanto(c.ultima)}</span>`}
              ${c.faltas >= 2 ? html`<span class="selo err">${c.faltas} faltas</span>` : null}
              ${c.bloqueado ? html`<span class="selo err">Bloqueado</span>` : null}
            </span></button>`)}
        </div>`}
    </div>`;
}

export function FichaCliente({ id }) {
  const { abrir, fechar, mexeu, pode, toast } = useApp();
  const editar = pode('clientes_editar');
  const gastos = pode('relatorios_todos');
  const [c, setC] = useState(null);
  const [erro, setErro] = useState(null);
  const [notas, setNotas] = useState('');
  const [apagar, setApagar] = useState(false);
  const { a, erro: erroA, correr } = useAcao();
  const carregar = () => rpc('gestao_cliente', { p_id: id }).then((r) => { setC(r); setNotas(r.notas || ''); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [id]);

  const guardar = async (mudancas, msg) => {
    try {
      await correr(() => rpc('gestao_guardar_cliente', { p: { id: c.id, nome: c.nome, telemovel: c.telemovel, email: c.email, notas, ...mudancas } }), msg);
      await carregar(); mexeu();
    } catch { /* mostrado */ }
  };

  if (erro) return html`<${Folha} titulo="Cliente" aoFechar=${fechar}><p class="erro">${erro}</p><//>`;
  if (!c) return html`<${Folha} titulo="Cliente" aoFechar=${fechar}><${Carregar} /><//>`;
  const futuras = c.historico.filter((m) => m.estado === 'marcada' && new Date(m.inicio) > new Date());
  const passadas = c.historico.filter((m) => !futuras.includes(m));
  return html`<${Folha} titulo=${c.nome} aoFechar=${fechar}>
    <div class="f" style="gap:16px">
      <div class="btns">
        ${c.telemovel ? html`<a class="btn sec peq" href=${'tel:' + c.telemovel}><${Icone} n="tel" /> ${telBonito(c.telemovel)}</a>
          <a class="btn sec peq" href=${'https://wa.me/' + telDigitos(c.telemovel)} target="_blank" rel="noopener"><${Icone} n="whats" /> WhatsApp</a>` : null}
        ${c.email ? html`<a class="btn sec peq" href=${'mailto:' + c.email}><${Icone} n="mail" /> ${c.email}</a>` : null}
      </div>
      <div style="display:grid;grid-template-columns:repeat(${gastos ? 4 : 3},1fr);gap:8px;text-align:center">
        ${[['Visitas', c.visitas], ['Faltas', c.faltas], ['Canceladas', c.canceladas], ...(gastos ? [['Gastou', euros(c.gasto_cent || 0)]] : [])].map(([k, v]) => html`
          <div class="cartao" style="padding:10px 4px"><b style="display:block;font:800 26px/1 var(--disp)">${v}</b><span class="mut peq-t">${k}</span></div>`)}
      </div>
      ${erroA ? html`<p class="erro" role="alert">${erroA}</p>` : null}
      <button class="btn" onClick=${() => abrir(NovaMarcacao, { cliente: { id: c.id, nome: c.nome, telemovel: c.telemovel, email: c.email, visitas: c.visitas, faltas: c.faltas } })}>
        <${Icone} n="tesoura" /> Marcar para ${c.nome.split(' ')[0]}</button>
      <${Campo} rotulo="Notas da ficha" ajuda=${editar ? 'Como gosta do corte, avisos. Aparecem em todas as marcações. Guarda ao sair do campo.' : 'Só quem pode editar fichas muda as notas.'}>
        <textarea value=${notas} readonly=${!editar} onInput=${(e) => setNotas(e.currentTarget.value)} onBlur=${() => editar && notas !== (c.notas || '') && guardar({}, 'Notas guardadas')} maxlength="1000"></textarea><//>
      <div class="cartao" style="padding:4px 14px">
        <label class="interruptor"><span>Recebe o aviso "está na hora do próximo corte"<br /><small class="mut">Só se o cliente pediu. Ele pode desligar no email.</small></span>
          <input type="checkbox" checked=${c.aceita_regresso} disabled=${a || !editar} onChange=${(e) => guardar({ aceita_regresso: e.currentTarget.checked }, 'Guardado')} /></label>
        <label class="interruptor"><span>Não pode marcar online<br /><small class="mut">Para quem falta muitas vezes. Na barbearia continua a dar.</small></span>
          <input type="checkbox" checked=${c.bloqueado} disabled=${a || !editar} onChange=${(e) => guardar({ bloqueado: e.currentTarget.checked }, e.currentTarget.checked ? 'Bloqueado online' : 'Desbloqueado')} /></label>
      </div>
      ${futuras.length ? html`<div><p class="sec-t" style="margin-top:0">Marcado</p>${futuras.map((m) => Linha(m, abrir))}</div>` : null}
      <div><p class="sec-t" style="margin-top:0">Histórico</p>
        ${passadas.length ? passadas.map((m) => Linha(m, abrir)) : html`<p class="mut">Ainda sem visitas.</p>`}</div>
      <div class="btns">
        ${editar ? html`<button class="btn sec peq" onClick=${() => abrir(EditarCliente, { c })}><${Icone} n="lapis" /> Editar dados</button>` : null}
        ${pode('clientes_apagar') ? html`<button class="btn perigo peq" onClick=${() => setApagar(true)}>Apagar dados pessoais</button>` : null}
      </div>
      ${apagar ? html`<div class="cartao" style="padding:14px;border-color:#E6B8B4">
        <p style="font-weight:600">Apagar os dados de ${c.nome}?</p>
        <p class="mut peq-t" style="margin:6px 0 12px">Para quando o cliente pede (RGPD). O nome, telefone, email e notas desaparecem; as marcações e vendas ficam nos números, sem nome. Não dá para desfazer.</p>
        <div class="btns"><button class="btn perigo" disabled=${a} onClick=${async () => {
          try { await correr(() => rpc('gestao_apagar_cliente', { p_id: c.id }), 'Dados apagados'); mexeu(); fechar(); } catch { /* mostrado */ }
        }}>Apagar</button><button class="btn sec" onClick=${() => setApagar(false)}>Não</button></div></div>` : null}
    </div>
  <//>`;
}

const Linha = (m, abrir) => html`<button onClick=${() => abrir(DetalheMarcacao, { m })}
  style="display:flex;gap:10px;align-items:center;width:100%;padding:10px 0;border:0;border-bottom:1px solid var(--l2);background:none;text-align:left">
  <span style="width:84px;flex:none" class="num"><b>${diaCurto(m.inicio, TZ)}</b><br /><span class="mut peq-t">${hora(m.inicio, TZ)}</span></span>
  <span style="flex:1">${m.servico}<br /><span class="mut peq-t">${euros(m.preco_cent)}</span></span>
  <span class=${`selo ${{ marcada: 'info', concluida: 'ok', faltou: 'err', cancelada: 'cinza' }[m.estado]}`}>${ESTADOS[m.estado]}</span></button>`;

export function EditarCliente({ c }) {
  const { fechar, abrir, mexeu, pode } = useApp();
  const [f, setF] = useState({ nome: c?.nome || '', telemovel: telBonito(c?.telemovel) || '', email: c?.email || '', notas: c?.notas || '' });
  const { a, erro, correr } = useAcao();
  const muda = (k) => (e) => setF({ ...f, [k]: e.currentTarget.value });
  return html`<${Folha} titulo=${c ? 'Editar cliente' : 'Cliente novo'} aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${a || !f.nome.trim()} onClick=${async () => {
        try {
          const r = await correr(() => rpc('gestao_guardar_cliente', { p: { id: c?.id, ...f } }), 'Cliente guardado');
          mexeu(); abrir(FichaCliente, { id: r.id });
        } catch { /* mostrado */ }
      }}>Guardar</button>`}>
    <div class="f">
      <${Campo} rotulo="Nome"><input value=${f.nome} onInput=${muda('nome')} autocomplete="off" /><//>
      ${c && !pode('clientes_contactos') ? html`<p class="mut peq-t">O telemóvel e o email ficam como estão: não tens permissão para os ver.</p>` : html`
      <${Campo} rotulo="Telemóvel"><input type="tel" inputmode="tel" value=${f.telemovel} onInput=${muda('telemovel')} /><//>
      <${Campo} rotulo="Email"><input type="email" inputmode="email" spellcheck="false" autocomplete="off" value=${f.email} onInput=${muda('email')} /><//>`}
      ${!c ? html`<${Campo} rotulo="Notas"><textarea value=${f.notas} onInput=${muda('notas')}></textarea><//>` : null}
    </div>
  <//>`;
}
