// Ecrã Mais: serviços e tempos, equipa e horários, regras da agenda, emails, conta.
import { rpc, mudarSenha, convidar, MODO_DEMO } from '../../agenda/js/api.js';
import { montarEmail } from '../../agenda/js/emails.js';
import {
  html, useState, useEffect, useApp, useAcao, Folha, Campo, Seg, Icone, Avatar, Carregar, Barra, Demo,
  euros, centimos, eurInput, diaCurto, hora, TZ, papelDe,
} from './ui.js';

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];
const CORES = ['#FECC17', '#5FB0E6', '#7BD389', '#F4A6C0', '#B9A3F5', '#F7A35C', '#9FB0BD'];
const TIPOS_EMAIL = { confirmacao: 'Confirmação', alteracao: 'Mudança de hora', cancelamento: 'Cancelamento', lembrete: 'Lembrete',
  regresso: 'Próximo corte', avaliacao: 'Pedido de opinião', aviso_equipa: 'Aviso à equipa',
  convite: 'Convite para a app', recuperar: 'Palavra-passe nova' };

// O que o dono pode dar a cada pessoa (tem de bater certo com _permissoes() na base de dados).
const GRUPOS_PERM = [
  ['Agenda', [
    ['agenda_todos', 'Ver a agenda de toda a equipa', 'Sem isto, só vê a sua.'],
    ['marcar_todos', 'Marcar, mudar e cancelar para os outros', 'Sem isto, só na sua agenda.'],
    ['bloquear_todos', 'Bloquear horas dos outros e da barbearia toda', 'As suas pode sempre bloquear.'],
  ]],
  ['Clientes', [
    ['clientes_contactos', 'Ver o telemóvel e o email dos clientes', ''],
    ['clientes_editar', 'Criar e editar fichas de clientes', ''],
    ['clientes_apagar', 'Apagar os dados de um cliente (RGPD)', 'Não dá para desfazer.'],
  ]],
  ['Dinheiro', [
    ['cobrar', 'Cobrar e registar vendas', ''],
    ['anular_vendas', 'Anular vendas feitas por outros', 'As suas pode sempre anular, se cobrar.'],
    ['caixa_toda', 'Ver a caixa de toda a barbearia', 'Sem isto, só vê as suas vendas.'],
    ['relatorios_todos', 'Ver os relatórios de todos e exportar', 'Inclui quanto cada cliente já gastou.'],
  ]],
  ['Definições', [
    ['servicos', 'Mudar serviços, tempos e preços', ''],
    ['horarios_todos', 'Mudar os horários de todos', ''],
    ['regras', 'Mudar as regras das marcações', ''],
    ['emails', 'Ver os emails enviados', ''],
  ]],
];
const TODAS_PERM = GRUPOS_PERM.flatMap(([, l]) => l.map(([k]) => k));
const BARBEIRO = ['agenda_todos', 'marcar_todos', 'clientes_contactos', 'clientes_editar', 'cobrar'];
const ATALHOS = [
  ['Barbeiro', BARBEIRO],
  ['Tudo menos a equipa', TODAS_PERM],
  ['Nada', []],
];
const soEstas = (lista) => Object.fromEntries(TODAS_PERM.map((k) => [k, lista.includes(k)]));

function Item({ icone, titulo, sub, onClick, href }) {
  const conteudo = html`<span style="display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:var(--l2);flex:none"><${Icone} n=${icone} t="22" /></span>
    <span style="flex:1;text-align:left"><b>${titulo}</b>${sub ? html`<br /><span class="mut peq-t">${sub}</span>` : null}</span>
    <${Icone} n="dir" t="20" style="color:var(--m)" />`;
  const st = 'display:flex;gap:12px;align-items:center;width:100%;padding:12px 14px;border:0;border-top:1px solid var(--l2);background:#fff;text-decoration:none;color:inherit';
  return href ? html`<a href=${href} target="_blank" rel="noopener" style=${st}>${conteudo}</a>` : html`<button style=${st} onClick=${onClick}>${conteudo}</button>`;
}

export function Mais({ titulo }) {
  const { abrir, dono, pode, eu, sair, cat } = useApp();
  const site = new URL('../index.html', location.href).href;
  return html`
    <${Barra} titulo=${titulo} />
    <div class="conteudo">
      <${Demo} />
      <div style="max-width:640px;margin:0 auto;padding:14px 12px calc(var(--nav-h) + 40px)">
        <div class="cartao" style="display:flex;gap:12px;align-items:center;padding:14px">
          <${Avatar} nome=${eu.nome} cor=${eu.cor} t="44" />
          <div style="flex:1"><b>${eu.nome}</b><br /><span class="mut peq-t">${dono ? 'Dono · vê e muda tudo' : `${papelDe(eu)} · com as permissões que o Miguel escolheu`}</span></div>
          ${dono ? null : html`<button class="btn sec peq" onClick=${() => abrir(MinhasPermissoes)}>O que posso fazer</button>`}
        </div>
        <p class="sec-t">A barbearia</p>
        <div class="cartao" style="overflow:hidden">
          <${Item} icone="tesoura" titulo="Serviços e tempos" sub=${`${cat.servicos.filter((s) => s.ativo).length} serviços · preços e minutos de cada um`} onClick=${() => abrir(Servicos)} />
          <${Item} icone="equipa" titulo="Equipa e horários" sub=${dono ? 'Quem trabalha, quando, e o que cada um pode fazer na app' : 'Quem corta e quando trabalha'} onClick=${() => abrir(Equipa)} />
          <${Item} icone="regras" titulo="Regras das marcações" sub="Antecedência, cancelamentos, lembretes, avisos" onClick=${() => abrir(Regras)} />
          ${pode('emails') ? html`<${Item} icone="mail" titulo="Emails enviados" sub="Confirmações, lembretes, o que falhou" onClick=${() => abrir(Emails)} />` : null}
        </div>
        <p class="sec-t">Atalhos</p>
        <div class="cartao" style="overflow:hidden">
          <${Item} icone="site" titulo="Abrir o site" sub="Onde os clientes marcam" href=${site} />
          <${Item} icone="telemovel" titulo="Pôr a app no ecrã do telemóvel" sub="Abre como uma app normal" onClick=${() => abrir(Instalar)} />
        </div>
        <p class="sec-t">Conta</p>
        <div class="cartao" style="overflow:hidden">
          ${!MODO_DEMO ? html`<${Item} icone="cadeado" titulo="Mudar a palavra-passe" onClick=${() => abrir(Senha)} />` : null}
          <${Item} icone="sair" titulo=${MODO_DEMO ? 'Entrar como outra pessoa' : 'Sair'} onClick=${sair} />
        </div>
        <p class="mut peq-t" style="margin:18px 4px">Agenda da Barbearia Teixeira. Os dados dos clientes são da barbearia e ficam guardados na Europa (Irlanda).</p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- serviços
function Servicos() {
  const { cat, fechar, abrir, pode } = useApp();
  const dono = pode('servicos');
  const grupos = [];
  for (const s of cat.servicos) { let g = grupos.find((x) => x[0] === s.categoria); if (!g) grupos.push(g = [s.categoria, []]); g[1].push(s); }
  return html`<${Folha} titulo="Serviços e tempos" aoFechar=${fechar}
    rodape=${dono ? html`<button class="btn" style="width:100%" onClick=${() => abrir(EditarServico, {})}>+ Serviço novo</button>` : null}>
    ${!dono ? html`<p class="info" style="margin-bottom:12px">Para mudar serviços, tempos e preços, pede a permissão ao Miguel.</p>` : null}
    ${grupos.map(([g, lista]) => html`<p class="sec-t" style="margin-top:6px">${g}</p>
      <div class="cartao" style="overflow:hidden;margin-bottom:10px">${lista.map((s) => html`
        <button disabled=${!dono} onClick=${() => abrir(EditarServico, { s })}
          style=${`display:flex;gap:10px;align-items:center;width:100%;padding:12px 14px;border:0;border-top:1px solid var(--l2);background:#fff;text-align:left;${s.ativo ? '' : 'opacity:.55'}`}>
          <span style="flex:1"><b>${s.nome}</b>${s.destaque ? html` <span class="selo warn">Da casa</span>` : null}${!s.ativo ? html` <span class="selo cinza">Escondido</span>` : null}
            <br /><span class="mut peq-t">${s.duracao_min} min · ${s.equipa.length === cat.equipa.filter((e) => e.faz_cortes).length ? 'todos' : s.equipa.map((id) => cat.equipa.find((e) => e.id === id)?.nome.split(' ')[0]).join(', ') || 'ninguém'}</span></span>
          <b style="font:800 24px/1 var(--disp)">${euros(s.preco_cent)}</b></button>`)}</div>`)}
  <//>`;
}

function EditarServico({ s }) {
  const { cat, abrir, recarregarCatalogo } = useApp();
  const pessoas = cat.equipa.filter((e) => e.faz_cortes);
  const cats = [...new Set(cat.servicos.map((x) => x.categoria))];
  const [f, setF] = useState({
    nome: s?.nome || '', descricao: s?.descricao || '', categoria: s?.categoria || cats[0] || 'Cabelo',
    duracao_min: s?.duracao_min || 20, preco: s ? eurInput(s.preco_cent) : '', destaque: !!s?.destaque, ativo: s ? s.ativo : true,
    equipa: s?.equipa || pessoas.map((e) => e.id), ordem: s?.ordem ?? '',
  });
  const { a, erro, correr } = useAcao();
  const muda = (k) => (e) => setF({ ...f, [k]: e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value });
  const voltar = () => abrir(Servicos);
  return html`<${Folha} titulo=${s ? s.nome : 'Serviço novo'} aoFechar=${voltar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${a} onClick=${async () => {
        try {
          await correr(() => rpc('gestao_guardar_servico', { p: { id: s?.id, nome: f.nome, descricao: f.descricao, categoria: f.categoria,
            duracao_min: +f.duracao_min, preco_cent: centimos(f.preco), destaque: f.destaque, ativo: f.ativo, equipa: f.equipa,
            ordem: f.ordem === '' ? undefined : +f.ordem } }), 'Serviço guardado');
          await recarregarCatalogo(); voltar();
        } catch { /* mostrado */ }
      }}>Guardar</button>`}>
    <div class="f">
      <${Campo} rotulo="Nome"><input value=${f.nome} onInput=${muda('nome')} maxlength="80" /><//>
      <${Campo} rotulo="Descrição" ajuda="Aparece no site, por baixo do nome."><textarea value=${f.descricao} onInput=${muda('descricao')} maxlength="300"></textarea><//>
      <div class="lado">
        <${Campo} rotulo="Minutos" ajuda="Quanto tempo ocupa a cadeira.">
          <input type="number" min="5" max="480" step="5" value=${f.duracao_min} onInput=${muda('duracao_min')} /><//>
        <${Campo} rotulo="Preço (€)"><input inputmode="decimal" value=${f.preco} onInput=${muda('preco')} /><//>
      </div>
      <${Campo} rotulo="Grupo" ajuda="Ex.: Cabelo, Barba, Pai e filho.">
        <input list="grupos" value=${f.categoria} onInput=${muda('categoria')} /><datalist id="grupos">${cats.map((c) => html`<option value=${c} />`)}</datalist><//>
      <div><p class="sec-t" style="margin-top:0">Quem faz</p>
        <div class="chips">${pessoas.map((e) => html`<button type="button" class="chip" aria-pressed=${f.equipa.includes(e.id)}
          onClick=${() => setF({ ...f, equipa: f.equipa.includes(e.id) ? f.equipa.filter((x) => x !== e.id) : [...f.equipa, e.id] })}>
          <span class="bola" style=${`background:${e.cor}`}></span>${e.nome.split(' ')[0]}</button>`)}</div></div>
      <div class="cartao" style="padding:2px 14px">
        <label class="interruptor"><span>Aparece no site e na marcação</span><input type="checkbox" checked=${f.ativo} onChange=${muda('ativo')} /></label>
        <label class="interruptor"><span>Serviço da casa<br /><small class="mut">Destacado a amarelo no site</small></span><input type="checkbox" checked=${f.destaque} onChange=${muda('destaque')} /></label>
      </div>
      <${Campo} rotulo="Ordem na lista" ajuda="Números mais baixos aparecem primeiro."><input type="number" value=${f.ordem} onInput=${muda('ordem')} /><//>
      ${s ? html`<p class="mut peq-t">Mudar o preço ou o tempo não mexe nas marcações já feitas.</p>` : null}
    </div>
  <//>`;
}

// ---------------------------------------------------------------- equipa
const quando = (iso) => `${diaCurto(iso, TZ)}, ${hora(iso, TZ)}`;
function estadoAcesso(e) {
  if (e.papel === 'dono') return ['ok', 'Dono'];
  if (e.acesso === false) return ['err', 'Sem acesso'];
  if (e.tem_conta) return ['ok', 'Já entrou'];
  if (e.convidado_em) return ['warn', 'Convidado'];
  if (e.email) return ['cinza', 'Por convidar'];
  return ['cinza', 'Sem app'];
}

function Equipa() {
  const { cat, fechar, abrir, dono, pode } = useApp();
  const horarios = !dono && pode('horarios_todos');
  return html`<${Folha} titulo="Equipa e horários" aoFechar=${fechar}
    rodape=${dono ? html`<button class="btn" style="width:100%" onClick=${() => abrir(EditarMembro, {})}>+ Colaborador</button>` : null}>
    ${dono ? html`<p class="mut peq-t" style="margin-bottom:12px">Toca numa pessoa para mudar o horário, os serviços, o que pode fazer na app e o convite.</p>`
      : html`<p class="info" style="margin-bottom:12px">${horarios ? 'Podes mudar os horários. O resto da equipa é com o Miguel.' : 'Só o Miguel mexe na equipa. Para fechar umas horas, usa «Bloquear horas» na agenda.'}</p>`}
    <div class="cartao" style="overflow:hidden">
      ${cat.equipa.map((e) => {
        const [cls, txt] = estadoAcesso(e);
        return html`<button disabled=${!dono && !horarios} onClick=${() => abrir(dono ? EditarMembro : EditarHorario, { m: e })}
          style=${`display:flex;gap:12px;align-items:center;width:100%;padding:12px 14px;border:0;border-top:1px solid var(--l2);background:#fff;text-align:left;${e.ativo ? '' : 'opacity:.55'}`}>
          <${Avatar} nome=${e.nome} cor=${e.cor} />
          <span style="flex:1;min-width:0"><b>${e.nome}</b><br /><span class="mut peq-t">${papelDe(e)}${!e.ativo ? ' · inativo' : ''}</span>
            <br /><span class="peq-t">${e.faz_cortes ? resumoHorario(e.horarios) : 'Não aparece na marcação online'}</span></span>
          ${dono ? html`<span class=${`selo ${cls}`}>${txt}</span>` : null}
        </button>`;
      })}
    </div>
  <//>`;
}
function resumoHorario(hs) {
  if (!hs?.length) return 'Sem horário';
  const pd = {};
  for (const h of hs) (pd[h.dia_semana] ??= []).push(`${h.inicio.replace(':00', 'h').replace(':', 'h')}–${h.fim.replace(':00', 'h').replace(':', 'h')}`);
  return ORDEM_DIAS.filter((d) => pd[d]).map((d) => `${DIAS[d].slice(0, 3)} ${pd[d].join(', ')}`).join(' · ');
}

// Horário de cada dia, com vários períodos (pausas).
function EditorHorario({ horarios, aoMudar }) {
  const doDia = (d) => horarios.map((h, i) => ({ ...h, i })).filter((h) => h.dia_semana === d);
  const setH = (i, k, v) => aoMudar(horarios.map((h, j) => (j === i ? { ...h, [k]: v } : h)));
  const tirar = (i) => aoMudar(horarios.filter((_, j) => j !== i));
  const juntar = (d) => {
    const ja = doDia(d);
    aoMudar([...horarios, ja.length ? { dia_semana: d, inicio: ja[ja.length - 1].fim, fim: '19:00' } : { dia_semana: d, inicio: '09:30', fim: '19:00' }]);
  };
  const campo = 'min-height:42px;padding:6px 8px;border:1.5px solid #B9C6D0;border-radius:8px;font-size:16px';
  return html`<div class="cartao" style="overflow:hidden">${ORDEM_DIAS.map((d) => {
    const hs = doDia(d);
    return html`<div style="display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px;align-items:start;padding:10px 12px;border-top:1px solid var(--l2)">
      <b style="padding-top:10px">${DIAS[d]}</b>
      <div style="display:grid;gap:6px">
        ${hs.length === 0 ? html`<div style="display:flex;align-items:center;gap:10px;min-height:44px"><span class="mut">Fechado</span>
            <button type="button" class="btn sec peq" onClick=${() => juntar(d)}>Abrir</button></div>` : null}
        ${hs.map((h, k) => html`<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <input type="time" step="300" value=${h.inicio} aria-label=${`${DIAS[d]}, início`} onInput=${(e) => setH(h.i, 'inicio', e.currentTarget.value)} style=${campo} />
          <span>às</span>
          <input type="time" step="300" value=${h.fim} aria-label=${`${DIAS[d]}, fim`} onInput=${(e) => setH(h.i, 'fim', e.currentTarget.value)} style=${campo} />
          <button type="button" class="ib" aria-label="Tirar este período" onClick=${() => tirar(h.i)}><${Icone} n="fechar" t="20" /></button>
          ${k === hs.length - 1 ? html`<button type="button" class="btn sec peq" onClick=${() => juntar(d)}>+ período</button>` : null}
        </div>`)}
      </div></div>`;
  })}</div>`;
}
const soHorario = (hs) => hs.map(({ dia_semana, inicio, fim }) => ({ dia_semana, inicio, fim }));

// Para quem tem a permissão "horários de todos" (sem mexer no resto da ficha).
function EditarHorario({ m }) {
  const { abrir, recarregarCatalogo, mexeu } = useApp();
  const [hs, setHs] = useState(m.horarios.map((h) => ({ ...h })));
  const { a, erro, correr } = useAcao();
  const voltar = () => abrir(Equipa);
  return html`<${Folha} titulo=${`Horário · ${m.nome.split(' ')[0]}`} aoFechar=${voltar} largo
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${a} onClick=${async () => {
        try { await correr(() => rpc('gestao_guardar_horario', { p_equipa: m.id, p_horarios: soHorario(hs) }), 'Horário guardado'); await recarregarCatalogo(); mexeu(); voltar(); }
        catch { /* mostrado */ }
      }}>Guardar</button>`}>
    <p class="mut peq-t" style="margin-bottom:8px">Para uma pausa (almoço), divide o dia em dois períodos. Férias e folgas soltas marcam-se em «Bloquear horas».</p>
    <${EditorHorario} horarios=${hs} aoMudar=${setHs} />
  <//>`;
}

function EditarMembro({ m, convite0 }) {
  const { cat, abrir, recarregarCatalogo, mexeu } = useApp();
  const eDono = m?.papel === 'dono';
  const [f, setF] = useState({
    nome: m?.nome || '', faz_cortes: m ? m.faz_cortes : true, cor: m?.cor || CORES[cat.equipa.length % CORES.length],
    email: m?.email || '', ativo: m ? m.ativo : true,
    // pessoa nova: o horário da loja (segunda à tarde, pausa das 13h30 às 15h, sábado de manhã)
    horarios: m?.horarios?.length ? m.horarios.map((h) => ({ ...h })) : [{ dia_semana: 1, inicio: '13:00', fim: '19:00' },
      ...[2, 3, 4, 5].flatMap((d) => [{ dia_semana: d, inicio: '09:30', fim: '13:30' }, { dia_semana: d, inicio: '15:00', fim: '19:00' }]),
      { dia_semana: 6, inicio: '10:00', fim: '13:00' }],
    servicos: m?.servicos || cat.servicos.map((s) => s.id),
    permissoes: soEstas(m ? TODAS_PERM.filter((k) => m.permissoes?.[k]) : BARBEIRO),
  });
  const [convite] = useState(convite0 || null);
  const { a, erro, correr } = useAcao();
  const muda = (k) => (e) => setF({ ...f, [k]: e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value });
  const voltar = () => abrir(Equipa);
  const emailMudou = f.email.trim().toLowerCase() !== (m?.email || '');

  // Guarda a ficha; devolve a pessoa como vem do catálogo (com o estado da conta).
  async function guardar(msg) {
    const r = await correr(() => rpc('gestao_guardar_membro', { p: {
      id: m?.id, nome: f.nome, faz_cortes: f.faz_cortes, cor: f.cor, email: f.email, ativo: f.ativo,
      horarios: soHorario(f.horarios), servicos: f.servicos, ...(eDono ? {} : { permissoes: f.permissoes }),
    } }), msg);
    const c = await recarregarCatalogo(); mexeu();
    return c.equipa.find((x) => x.id === r.id);
  }
  async function enviarConvite() {
    try {
      const pessoa = !m || emailMudou ? await guardar(null) : m;
      const r = await correr(() => convidar(pessoa.id));
      const c = await recarregarCatalogo();
      abrir(EditarMembro, { m: c.equipa.find((x) => x.id === pessoa.id), convite0: r });
    } catch { /* mostrado */ }
  }
  async function acesso(sim) {
    try {
      await correr(() => rpc('gestao_acesso', { p_equipa: m.id, p_acesso: sim }), sim ? 'Acesso devolvido' : 'Acesso tirado');
      const c = await recarregarCatalogo(); mexeu();
      abrir(EditarMembro, { m: c.equipa.find((x) => x.id === m.id) });
    } catch { /* mostrado */ }
  }
  const [cls, txt] = m ? estadoAcesso(m) : ['cinza', 'Por convidar'];

  return html`<${Folha} titulo=${m ? m.nome : 'Colaborador novo'} aoFechar=${voltar} largo
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <div class="btns">
        <button class="btn" style="flex:1" disabled=${a || !f.nome.trim()} onClick=${async () => {
          try { const p = await guardar('Guardado'); if (m) voltar(); else abrir(EditarMembro, { m: p }); } catch { /* mostrado */ }
        }}>Guardar</button>
        ${!m && f.email.trim() ? html`<button class="btn sec" style="flex:1" disabled=${a || !f.nome.trim()} onClick=${enviarConvite}>Guardar e convidar</button>` : null}
      </div>`}>
    <div class="f">
      <${Campo} rotulo="Nome"><input value=${f.nome} onInput=${muda('nome')} maxlength="60" /><//>
      <${Campo} rotulo="Email para entrar na app" ajuda=${eDono ? 'A conta do dono não se muda aqui.' : 'É para aqui que vai o convite. Deixa vazio se esta pessoa não usa a app.'}>
        <input type="email" spellcheck="false" autocomplete="off" value=${f.email} disabled=${eDono} onInput=${muda('email')} /><//>

      ${eDono ? html`<div class="cartao pad"><b>Dono da barbearia</b><p class="mut peq-t" style="margin-top:4px">Vê e muda tudo, e é o único que junta pessoas à app e escolhe o que cada uma pode fazer.</p></div>`
      : m ? html`<div class="cartao pad" style="display:grid;gap:10px">
          <div style="display:flex;gap:8px;align-items:center;justify-content:space-between"><b>Acesso à app</b><span class=${`selo ${cls}`}>${txt}</span></div>
          <p class="mut peq-t">${m.acesso === false ? 'Não consegue entrar nem ver nada, mesmo com a app aberta. Fica na agenda e nos números.'
            : m.tem_conta ? `Já entrou na app.${m.convidado_em ? ` Último link enviado a ${quando(m.convidado_em)}.` : ''}`
            : m.convidado_em ? `Convite enviado a ${quando(m.convidado_em)}. O link só funciona uma vez e caduca; se não chegou, envia outro.`
            : m.email ? 'Ainda não recebeu o convite.' : 'Põe o email da pessoa e guarda para a poderes convidar.'}</p>
          <${ResultadoConvite} r=${convite} nome=${m.nome} />
          <div class="btns">
            ${m.acesso !== false && f.email.trim() ? html`<button class="btn sec peq" disabled=${a} onClick=${enviarConvite}>
              <${Icone} n="mail" /> ${m.tem_conta ? 'Enviar link para palavra-passe nova' : m.convidado_em ? 'Reenviar convite' : 'Enviar convite'}</button>` : null}
            ${m.acesso === false ? html`<button class="btn sec peq" disabled=${a} onClick=${() => acesso(true)}>Devolver acesso</button>`
              : m.email ? html`<button class="btn perigo peq" disabled=${a} onClick=${() => acesso(false)}>Tirar acesso</button>` : null}
          </div>
        </div>` : null}

      ${eDono ? null : html`<div>
        <p class="sec-t" style="margin-top:0">O que pode fazer na app</p>
        <div class="chips" style="margin-bottom:10px">${ATALHOS.map(([nome, lista]) => html`<button type="button" class="chip"
          aria-pressed=${TODAS_PERM.every((k) => !!f.permissoes[k] === lista.includes(k))}
          onClick=${() => setF({ ...f, permissoes: soEstas(lista) })}>${nome}</button>`)}</div>
        ${GRUPOS_PERM.map(([grupo, lista]) => html`<p class="mut peq-t" style="margin:10px 2px 4px;font-weight:600">${grupo}</p>
          <div class="cartao" style="padding:2px 14px">${lista.map(([k, rot, ajuda]) => html`
            <label class="interruptor"><span>${rot}${ajuda ? html`<br /><small class="mut">${ajuda}</small>` : null}</span>
              <input type="checkbox" checked=${!!f.permissoes[k]} onChange=${(e) => setF({ ...f, permissoes: { ...f.permissoes, [k]: e.currentTarget.checked } })} /></label>`)}
          </div>`)}
        <p class="mut peq-t" style="margin-top:8px">Juntar pessoas à app e mudar estas permissões fica sempre só contigo.</p>
      </div>`}

      <div><p class="sec-t" style="margin-top:0">Cor na agenda</p>
        <div class="chips">${CORES.map((c) => html`<button type="button" class="chip" aria-pressed=${f.cor === c} aria-label=${`Cor ${c}`} onClick=${() => setF({ ...f, cor: c })}
          style="padding:0 10px"><span class="bola" style=${`background:${c};width:18px;height:18px`}></span></button>`)}</div></div>
      <div class="cartao" style="padding:2px 14px">
        <label class="interruptor"><span>Faz cortes<br /><small class="mut">Tem agenda e aparece para os clientes escolherem</small></span><input type="checkbox" checked=${f.faz_cortes} onChange=${muda('faz_cortes')} /></label>
        ${eDono ? null : html`<label class="interruptor"><span>Ativo<br /><small class="mut">Desliga se deixar de trabalhar na barbearia</small></span><input type="checkbox" checked=${f.ativo} onChange=${muda('ativo')} /></label>`}
      </div>
      ${f.faz_cortes ? html`<div>
        <p class="sec-t" style="margin-top:0">Horário de cada semana</p>
        <p class="mut peq-t" style="margin-bottom:8px">Para uma pausa (almoço), divide o dia em dois períodos. Férias e folgas soltas marcam-se em «Bloquear horas».</p>
        <${EditorHorario} horarios=${f.horarios} aoMudar=${(hs) => setF({ ...f, horarios: hs })} /></div>
        <div><p class="sec-t" style="margin-top:0">Serviços que faz</p>
          <div class="chips">${cat.servicos.filter((s) => s.ativo).map((s) => html`<button type="button" class="chip" aria-pressed=${f.servicos.includes(s.id)}
            onClick=${() => setF({ ...f, servicos: f.servicos.includes(s.id) ? f.servicos.filter((x) => x !== s.id) : [...f.servicos, s.id] })}>${s.nome}</button>`)}</div></div>` : null}
    </div>
  <//>`;
}

// Depois de enviar o convite: confirma, e dá o link para mandar por WhatsApp se o email não chegar.
function ResultadoConvite({ r, nome }) {
  const { toast } = useApp();
  if (!r) return null;
  const texto = r.link ? `Olá ${nome.split(' ')[0]}! Entra na agenda da Barbearia Teixeira por este link (só funciona uma vez): ${r.link}` : '';
  return html`<div class="${r.enviado ? 'info' : 'aviso'}" role="status" style="display:grid;gap:8px">
    <span>${r.simulado ? `Na demonstração o email não sai. Para experimentares como fica, vai a Mais → «Entrar como outra pessoa» e escolhe ${nome.split(' ')[0]}.`
      : r.enviado ? `Convite enviado para ${r.para}.` : `O email não saiu (${r.erro_envio || 'erro'}). Manda o link por WhatsApp.`}</span>
    ${r.link ? html`<div class="btns">
      <button class="btn sec peq" onClick=${async () => { try { await navigator.clipboard.writeText(r.link); toast('Link copiado'); } catch { toast('Não deu para copiar'); } }}>Copiar link</button>
      ${navigator.share ? html`<button class="btn sec peq" onClick=${() => navigator.share({ text: texto }).catch(() => {})}>Partilhar (WhatsApp…)</button>` : null}
    </div>` : null}
  </div>`;
}

// Para quem não é o dono: o que pode e não pode fazer.
function MinhasPermissoes() {
  const { eu, fechar } = useApp();
  return html`<${Folha} titulo="O que posso fazer" aoFechar=${fechar}>
    <p class="mut peq-t" style="margin-bottom:10px">Escolhido pelo Miguel. Se precisares de mais alguma coisa, pede-lhe.</p>
    ${GRUPOS_PERM.map(([grupo, lista]) => html`<p class="sec-t" style="margin-top:6px">${grupo}</p>
      <div class="cartao" style="overflow:hidden;margin-bottom:8px">${lista.map(([k, rot]) => html`
        <div style="display:flex;gap:10px;align-items:center;padding:10px 14px;border-top:1px solid var(--l2)">
          <span style="flex:1">${rot}</span>${eu.permissoes?.[k] ? html`<span class="selo ok">Sim</span>` : html`<span class="selo cinza">Não</span>`}</div>`)}</div>`)}
  <//>`;
}

// ---------------------------------------------------------------- regras
function Regras() {
  const { cat, fechar, recarregarCatalogo, pode } = useApp();
  const dono = pode('regras');
  const d0 = cat.definicoes;
  const [f, setF] = useState({ ...d0 });
  const { a, erro, correr } = useAcao();
  const muda = (k, num) => (e) => setF({ ...f, [k]: e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : num ? +e.currentTarget.value : e.currentTarget.value });
  const sel = (k, ops) => html`<select value=${f[k]} disabled=${!dono} onChange=${muda(k, true)}>${ops.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select>`;
  return html`<${Folha} titulo="Regras das marcações" aoFechar=${fechar}
    rodape=${dono ? html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${a} onClick=${async () => {
        try { await correr(() => rpc('gestao_guardar_definicoes', { p: f }), 'Regras guardadas'); await recarregarCatalogo(); fechar(); } catch { /* mostrado */ }
      }}>Guardar</button>` : null}>
    <div class="f">
      ${!dono ? html`<p class="info">Para mudar as regras, pede a permissão ao Miguel.</p>` : null}
      <p class="sec-t" style="margin:0">Marcação online</p>
      <${Campo} rotulo="Horas oferecidas de quanto em quanto tempo" ajuda="Também se oferece sempre a hora logo a seguir a cada marcação, para não ficarem buracos.">
        ${sel('passo_min', [[5, '5 min'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min']])}<//>
      <${Campo} rotulo="Antecedência mínima" ajuda="Até quanto tempo antes um cliente pode marcar online.">
        ${sel('antecedencia_min', [[0, 'Até à hora'], [30, '30 minutos'], [60, '1 hora'], [120, '2 horas'], [240, '4 horas'], [1440, 'Na véspera']])}<//>
      <${Campo} rotulo="Até quantos dias à frente"><input type="number" min="1" max="365" value=${f.janela_dias} disabled=${!dono} onInput=${muda('janela_dias', true)} /><//>
      <${Campo} rotulo="O cliente pode mudar ou cancelar até" ajuda="Depois disso, tem de ligar.">
        ${sel('cancelar_ate_horas', [[0, 'À hora'], [1, '1 hora antes'], [2, '2 horas antes'], [4, '4 horas antes'], [12, '12 horas antes'], [24, '24 horas antes'], [48, '48 horas antes']])}<//>
      <${Campo} rotulo="Marcações por fazer, no máximo, por cliente" ajuda="Trava quem marca muitas vezes e não aparece."><input type="number" min="1" max="20" value=${f.max_marcacoes_futuras} disabled=${!dono} onInput=${muda('max_marcacoes_futuras', true)} /><//>
      <p class="sec-t" style="margin:6px 0 0">Emails automáticos</p>
      <${Campo} rotulo="Lembrete" ajuda="Só vai a quem marcou com pelo menos 6 horas de antecedência.">
        ${sel('lembrete_horas', [[2, '2 horas antes'], [4, '4 horas antes'], [12, '12 horas antes'], [24, 'Na véspera (24 h antes)'], [48, '2 dias antes']])}<//>
      <div class="cartao" style="padding:2px 14px">
        <label class="interruptor"><span>"Está na hora do próximo corte"<br /><small class="mut">Só a quem o pediu ao marcar. Uma vez por ciclo.</small></span>
          <input type="checkbox" checked=${f.regresso_ativo} disabled=${!dono} onChange=${muda('regresso_ativo')} /></label>
        ${f.regresso_ativo ? html`<div style="padding:0 0 12px"><${Campo} rotulo="Quantos dias depois do último corte"><input type="number" min="7" max="180" value=${f.regresso_dias} disabled=${!dono} onInput=${muda('regresso_dias', true)} /><//></div>` : null}
        <label class="interruptor"><span>Pedir opinião na Google<br /><small class="mut">Uma vez por cliente, 2 h depois de um corte cobrado.</small></span>
          <input type="checkbox" checked=${f.avaliacao_ativa} disabled=${!dono} onChange=${muda('avaliacao_ativa')} /></label>
        ${f.avaliacao_ativa ? html`<div style="padding:0 0 12px"><${Campo} rotulo="Link para deixar opinião" ajuda="No Perfil da Empresa na Google: «Pedir avaliações» → copiar o link."><input type="url" value=${f.avaliacao_link || ''} disabled=${!dono} onInput=${muda('avaliacao_link')} /><//></div>` : null}
      </div>
      <${Campo} rotulo="Avisar a barbearia de cada marcação online" ajuda="Email que recebe um aviso de cada marcação, mudança ou cancelamento feitos pelos clientes. Vazio = sem aviso.">
        <input type="email" value=${f.avisar_equipa_email || ''} disabled=${!dono} onInput=${muda('avisar_equipa_email')} /><//>
      <p class="sec-t" style="margin:6px 0 0">Dados da barbearia (aparecem nos emails)</p>
      <${Campo} rotulo="Nome"><input value=${f.nome} disabled=${!dono} onInput=${muda('nome')} /><//>
      <${Campo} rotulo="Telefone"><input value=${f.telefone || ''} disabled=${!dono} onInput=${muda('telefone')} /><//>
      <${Campo} rotulo="Morada"><input value=${f.morada || ''} disabled=${!dono} onInput=${muda('morada')} /><//>
      <${Campo} rotulo="Email de contacto"><input type="email" value=${f.email_contacto || ''} disabled=${!dono} onInput=${muda('email_contacto')} /><//>
      <${Campo} rotulo="Endereço do site" ajuda="Usado nos links dos emails."><input type="url" value=${f.site_url || ''} disabled=${!dono} onInput=${muda('site_url')} /><//>
    </div>
  <//>`;
}

// ---------------------------------------------------------------- emails
function Emails() {
  const { fechar, abrir } = useApp();
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(null);
  useEffect(() => { rpc('gestao_emails', { p_limite: 120 }).then(setLista).catch((e) => setErro(e.message)); }, []);
  const selo = { enviado: ['ok', MODO_DEMO ? 'Simulado' : 'Enviado'], pendente: ['warn', 'Na fila'], a_enviar: ['warn', 'A enviar'], erro: ['err', 'Falhou'], ignorado: ['cinza', 'Não enviado'] };
  return html`<${Folha} titulo="Emails enviados" aoFechar=${fechar}>
    ${MODO_DEMO ? html`<p class="info" style="margin-bottom:12px">Na demonstração os emails não saem: ficam aqui para veres como seriam.</p>` : null}
    ${erro ? html`<p class="erro">${erro}</p>` : !lista ? html`<${Carregar} />` : lista.length === 0 ? html`<p class="vazio">Ainda não saiu nenhum email.</p>` : html`
      <div class="cartao" style="overflow:hidden">${lista.map((e) => html`<button onClick=${() => abrir(VerEmail, { e })}
        style="display:flex;gap:10px;align-items:center;width:100%;padding:10px 12px;border:0;border-top:1px solid var(--l2);background:#fff;text-align:left">
        <span style="flex:1;min-width:0"><b>${TIPOS_EMAIL[e.tipo]}</b> <span class="mut peq-t">· ${e.dados?.nome || ''}</span>
          <br /><span class="mut peq-t" style="word-break:break-all">${e.para} · ${diaCurto(e.criado_em, TZ)}, ${hora(e.criado_em, TZ)}</span></span>
        <span class=${`selo ${selo[e.estado][0]}`}>${selo[e.estado][1]}</span></button>`)}</div>`}
  <//>`;
}

function VerEmail({ e }) {
  const { abrir, toast } = useApp();
  let m = null, falha = null;
  try { m = e.dados?.inicio ? montarEmail(e.tipo, e.dados) : null; } catch (err) { falha = err.message; }
  const corpo = m ? (m.html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] || '') : '';
  return html`<${Folha} titulo=${TIPOS_EMAIL[e.tipo]} aoFechar=${() => abrir(Emails)} largo>
    <div class="f" style="gap:10px">
      <p><b>Para:</b> ${e.para}</p>
      ${m ? html`<p><b>Assunto:</b> ${m.assunto}</p>` : null}
      ${e.erro ? html`<p class="erro">${e.erro}</p>` : null}
      ${(e.estado === 'erro' || e.estado === 'ignorado') && !['convite', 'recuperar'].includes(e.tipo) ? html`<button class="btn sec peq" onClick=${async () => {
        try { await rpc('gestao_reenviar_email', { p_id: e.id }); toast('Posto na fila outra vez'); abrir(Emails); } catch (err) { toast(err.message); }
      }}>Tentar enviar outra vez</button>` : null}
      ${falha ? html`<p class="erro">${falha}</p>` : m ? html`<div style="border:1px solid var(--l);border-radius:10px;overflow:hidden" dangerouslySetInnerHTML=${{ __html: corpo }}></div>` : html`<p class="mut">Sem pré-visualização.</p>`}
    </div>
  <//>`;
}

// ---------------------------------------------------------------- conta e instalação
function Senha() {
  const { fechar } = useApp();
  const [s, setS] = useState('');
  const { a, erro, correr } = useAcao();
  return html`<${Folha} titulo="Mudar a palavra-passe" aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${a} onClick=${async () => { try { await correr(() => mudarSenha(s), 'Palavra-passe mudada'); fechar(); } catch { /* mostrado */ } }}>Guardar</button>`}>
    <${Campo} rotulo="Palavra-passe nova" ajuda="8 caracteres ou mais."><input type="password" autocomplete="new-password" value=${s} onInput=${(e) => setS(e.currentTarget.value)} /><//>
  <//>`;
}

function Instalar() {
  const { fechar } = useApp();
  return html`<${Folha} titulo="App no ecrã do telemóvel" aoFechar=${fechar}>
    <div class="f">
      <div class="cartao pad"><b>iPhone (Safari)</b>
        <ol style="margin:8px 0 0;padding-left:20px;line-height:1.6"><li>Abre esta página no Safari.</li><li>Toca no botão de partilhar (quadrado com a seta).</li><li>Escolhe «Adicionar ao ecrã principal».</li></ol></div>
      <div class="cartao pad"><b>Android (Chrome)</b>
        <ol style="margin:8px 0 0;padding-left:20px;line-height:1.6"><li>Abre esta página no Chrome.</li><li>Toca nos três pontos em cima.</li><li>Escolhe «Instalar app» ou «Adicionar ao ecrã principal».</li></ol></div>
      <p class="mut peq-t">Fica com o ícone da barbearia e abre sem a barra do browser. Não precisa de App Store.</p>
    </div>
  <//>`;
}
