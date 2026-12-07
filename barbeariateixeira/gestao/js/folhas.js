// Painéis de trabalho: ver uma marcação, marcar, mudar, cobrar, bloquear, vender.
import { rpc } from '../../agenda/js/api.js';
import {
  html, useState, useEffect, useRef, useMemo, useApp, useAcao, Folha, Campo, Seg, Icone, Avatar, Carregar,
  hora, diaCurto, diaLongo, euros, telBonito, telDigitos, TZ, ORIGENS, METODOS, ESTADOS,
  hojeISO, diaISO, minutosDoDia, hhmm, hhmmInput, instante, tituloDia, haQuanto, centimos, eurInput,
} from './ui.js';
import { FichaCliente } from './clientes.js';

const nomeCurto = (n) => String(n || '').split(' ')[0];

// ---------------------------------------------------------------- escolher hora (equipa)
function GrelhaVagas({ servicoId, equipaId, dia, ignorar, duracao, valor, aoEscolher, preferido }) {
  const [vagas, setVagas] = useState(null);
  const [erro, setErro] = useState(null);
  useEffect(() => {
    if (!servicoId || !dia) { setVagas([]); return; }
    let vivo = true;
    setVagas(null); setErro(null);
    rpc('gestao_vagas', { p_servico: servicoId, p_equipa: equipaId || null, p_dia: dia, p_ignorar: ignorar || null, p_duracao: duracao || null })
      .then((r) => {
        if (!vivo) return;
        setVagas(r);
        if (preferido != null && !valor) {
          const alvo = r.find((v) => minutosDoDia(v.inicio) === preferido) || r.find((v) => minutosDoDia(v.inicio) >= preferido);
          if (alvo && minutosDoDia(alvo.inicio) - preferido < 60) aoEscolher(alvo);
        }
      })
      .catch((e) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [servicoId, equipaId, dia, duracao]);
  if (erro) return html`<p class="erro">${erro}</p>`;
  if (!vagas) return html`<p class="mut peq-t">A ver as horas livres…</p>`;
  const limite = dia === hojeISO() ? Date.now() - 30 * 60000 : 0;
  const lista = vagas.filter((v) => new Date(v.inicio) >= limite);
  if (!lista.length) return html`<p class="aviso">Sem horas livres neste dia${equipaId ? ' para este barbeiro' : ''}. Escolhe outro dia, ou marca na mesma em «Outra hora».</p>`;
  return html`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(70px,1fr));gap:6px">
    ${lista.map((v) => html`<button type="button" class="chip" style="justify-content:center;min-height:42px;font-size:15px"
      aria-pressed=${valor === v.inicio} onClick=${() => aoEscolher(v)}>${hora(v.inicio, TZ)}</button>`)}
  </div>`;
}

// ---------------------------------------------------------------- escolher cliente
function EscolherCliente({ valor, aoMudar }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [novo, setNovo] = useState(!!valor?.novo);
  const t = useRef(null);
  useEffect(() => {
    clearTimeout(t.current);
    if (q.trim().length < 2) { setRes(null); return; }
    t.current = setTimeout(() => rpc('gestao_clientes', { p_pesquisa: q, p_limite: 6 }).then(setRes).catch(() => setRes([])), 220);
  }, [q]);

  if (valor && !valor.novo) {
    return html`<div class="cartao" style="display:flex;gap:12px;align-items:center;padding:10px 12px">
      <${Avatar} nome=${valor.nome} />
      <div style="flex:1"><b>${valor.nome}</b><br /><span class="mut peq-t">${telBonito(valor.telemovel) || 'sem telemóvel'}${valor.visitas != null ? ` · ${valor.visitas} visitas` : ''}</span>
        ${valor.faltas >= 2 ? html`<br /><span class="selo err">Faltou ${valor.faltas} vezes</span>` : null}</div>
      <button type="button" class="btn sec peq" onClick=${() => aoMudar(null)}>Trocar</button></div>`;
  }
  if (novo) {
    const v = valor || { novo: true, nome: '', telemovel: '', email: '' };
    const muda = (k) => (e) => aoMudar({ ...v, novo: true, [k]: e.currentTarget.value });
    return html`<div class="f" style="gap:10px">
      <${Campo} rotulo="Nome"><input value=${v.nome} onInput=${muda('nome')} autocomplete="off" name="cliente-nome" /><//>
      <div class="lado">
        <${Campo} rotulo="Telemóvel"><input type="tel" inputmode="tel" value=${v.telemovel} onInput=${muda('telemovel')} placeholder="912 345 678…" autocomplete="off" /><//>
        <${Campo} rotulo="Email" ajuda="Para a confirmação e o lembrete"><input type="email" inputmode="email" spellcheck="false" autocomplete="off" value=${v.email} onInput=${muda('email')} /><//>
      </div>
      <button type="button" class="btn sec peq" onClick=${() => { setNovo(false); aoMudar(null); }}>Procurar cliente existente</button>
    </div>`;
  }
  return html`<div class="f" style="gap:8px">
    <div style="position:relative"><span style="position:absolute;left:12px;top:12px;color:var(--m)"><${Icone} n="procurar" t="20" /></span>
      <input class="procura" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} placeholder="Nome ou telemóvel…" autocomplete="off"
        style="width:100%;min-height:46px;padding:10px 12px 10px 40px;border:1.5px solid #B9C6D0;border-radius:8px;font-size:16px" aria-label="Procurar cliente" /></div>
    ${res && res.length ? html`<div class="cartao" style="overflow:hidden">${res.map((c) => html`
      <button type="button" onClick=${() => aoMudar(c)} style="display:flex;gap:10px;align-items:center;width:100%;padding:10px 12px;border:0;border-top:1px solid var(--l2);background:#fff;text-align:left">
        <${Avatar} nome=${c.nome} t="32" /><span style="flex:1"><b>${c.nome}</b><br /><span class="mut peq-t">${telBonito(c.telemovel)} · ${c.visitas} visitas${c.faltas ? ` · ${c.faltas} faltas` : ''}</span></span>
        ${c.bloqueado ? html`<span class="selo err">Bloqueado</span>` : null}</button>`)}</div>` : null}
    ${res && !res.length ? html`<p class="mut peq-t">Ninguém com esse nome ou número.</p>` : null}
    <div class="btns">
      <button type="button" class="btn sec peq" onClick=${() => { setNovo(true); aoMudar({ novo: true, nome: /\d/.test(q) ? '' : q, telemovel: /\d/.test(q) ? q : '', email: '' }); }}>+ Cliente novo</button>
      <button type="button" class="btn sec peq" onClick=${() => aoMudar({ novo: true, nome: 'Cliente de passagem', telemovel: '', email: '' })}>De passagem</button>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- ações rápidas (botão +)
export function AcoesRapidas({ dia, minutos, equipa_id }) {
  const { abrir, fechar, cat, pode } = useApp();
  const quem = cat.equipa.find((e) => e.id === equipa_id);
  return html`<${Folha} titulo=${minutos != null ? `${tituloDia(dia)}, ${hhmm(minutos)}` : 'O que queres fazer?'} aoFechar=${fechar}>
    ${quem && minutos != null ? html`<p class="mut" style="margin:-4px 0 14px">Na agenda de ${nomeCurto(quem.nome)}</p>` : null}
    <div class="btns col">
      <button class="btn" onClick=${() => abrir(NovaMarcacao, { dia, minutos, equipa_id })}><${Icone} n="tesoura" /> Marcar um cliente</button>
      <button class="btn sec" onClick=${() => abrir(Bloquear, { dia, minutos, equipa_id })}><${Icone} n="cadeado" /> Bloquear horas</button>
      ${pode('cobrar') ? html`<button class="btn sec" onClick=${() => abrir(VendaAvulsa, {})}><${Icone} n="caixa" /> Registar venda sem marcação</button>` : null}
    </div>
  <//>`;
}

// ---------------------------------------------------------------- nova marcação
export function NovaMarcacao({ dia: dia0, minutos, equipa_id, cliente: cliente0 }) {
  const { cat, fechar, mexeu, toast, eu, pode } = useApp();
  const servicos = cat.servicos.filter((s) => s.ativo);
  const [servicoId, setServicoId] = useState(servicos[0]?.id);
  const [equipa, setEquipa] = useState(pode('marcar_todos') ? equipa_id || null : eu.id);
  const [dia, setDia] = useState(dia0 || hojeISO());
  const [vaga, setVaga] = useState(null);
  const [outra, setOutra] = useState(false);
  const [outraHora, setOutraHora] = useState(minutos != null ? hhmmInput(minutos) : '');
  const [cliente, setCliente] = useState(cliente0 || null);
  const [origem, setOrigem] = useState('balcao');
  const [notas, setNotas] = useState('');
  const [email, setEmail] = useState(true);
  const { a, erro, correr } = useAcao();
  const s = servicos.find((x) => x.id === servicoId);
  const quem = cat.equipa.filter((e) => e.ativo && e.faz_cortes && s?.equipa.includes(e.id) && (pode('marcar_todos') || e.id === eu.id));
  const temEmail = cliente && (cliente.email || '').trim();

  async function marcar() {
    const forcar = outra;
    let inicio = vaga?.inicio;
    if (outra) { if (!outraHora) return; inicio = instante(dia, outraHora); }
    if (!inicio) return;
    const p = {
      servico_id: servicoId, equipa_id: equipa || vaga?.equipa?.[0], inicio, forcar, origem,
      notas_internas: notas || null, enviar_email: !!(email && temEmail),
    };
    if (forcar && !p.equipa_id) p.equipa_id = quem[0]?.id;
    if (cliente && !cliente.novo) p.cliente_id = cliente.id;
    else Object.assign(p, { nome: cliente?.nome, telemovel: cliente?.telemovel, email: cliente?.email });
    try {
      await correr(() => rpc('gestao_marcar', { p }), `Marcado: ${diaCurto(inicio, TZ)}, ${hora(inicio, TZ)}`);
      mexeu(); fechar();
    } catch { /* o erro aparece no painel */ }
  }

  const pronto = servicoId && (outra ? outraHora : vaga) && cliente && (cliente.novo ? cliente.nome?.trim() : true);
  return html`<${Folha} titulo="Nova marcação" aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${!pronto || a} onClick=${marcar}>${a ? 'A marcar…'
        : pronto ? `Marcar ${diaCurto(outra ? instante(dia, outraHora) : vaga.inicio, TZ)}, ${outra ? outraHora.replace(':', 'h') : hora(vaga.inicio, TZ)}` : 'Escolhe cliente, serviço e hora'}</button>`}>
    <div class="f">
      <div><p class="sec-t" style="margin-top:0">Cliente</p><${EscolherCliente} valor=${cliente} aoMudar=${setCliente} /></div>
      <${Campo} rotulo="Serviço">
        <select value=${servicoId} onChange=${(e) => { setServicoId(e.currentTarget.value); setVaga(null); }}>
          ${servicos.map((x) => html`<option value=${x.id}>${x.nome} · ${x.duracao_min} min · ${euros(x.preco_cent)}</option>`)}
        </select><//>
      <div><p class="sec-t" style="margin-top:0">Com quem</p>
        <${Seg} rotulo="Barbeiro" valor=${equipa} aoMudar=${(v) => { setEquipa(v); setVaga(null); }}
          opcoes=${[...(pode('marcar_todos') ? [[null, 'Tanto faz']] : []), ...quem.map((e) => [e.id, nomeCurto(e.nome)])]} /></div>
      <${Campo} rotulo="Dia"><input type="date" value=${dia} onChange=${(e) => { setDia(e.currentTarget.value); setVaga(null); }} /><//>
      <div><p class="sec-t" style="margin-top:0">Hora</p>
        ${outra ? html`<div class="f" style="gap:10px">
            <${Campo} rotulo="Hora" ajuda="Marca mesmo fora do horário ou por cima de um bloqueio. Não deixa sobrepor outro cliente.">
              <input type="time" step="300" value=${outraHora} onInput=${(e) => setOutraHora(e.currentTarget.value)} /><//>
            ${!equipa ? html`<p class="aviso">Escolhe o barbeiro em cima.</p>` : null}
            <button type="button" class="btn sec peq" onClick=${() => setOutra(false)}>Ver horas livres</button></div>`
        : html`<${GrelhaVagas} servicoId=${servicoId} equipaId=${equipa} dia=${dia} valor=${vaga?.inicio} preferido=${minutos}
              aoEscolher=${setVaga} />
            <button type="button" class="btn sec peq" style="margin-top:10px" onClick=${() => { setOutra(true); setVaga(null); }}>Outra hora…</button>`}
      </div>
      <div><p class="sec-t" style="margin-top:0">Como marcou</p>
        <${Seg} rotulo="Origem" valor=${origem} aoMudar=${setOrigem} opcoes=${[['balcao', 'Balcão'], ['telefone', 'Telefone'], ['instagram', 'Instagram'], ['outro', 'Outro']]} /></div>
      <${Campo} rotulo="Nota interna" ajuda="Só a equipa vê."><textarea value=${notas} onInput=${(e) => setNotas(e.currentTarget.value)} maxlength="500"></textarea><//>
      ${temEmail ? html`<label class="cx"><input type="checkbox" checked=${email} onChange=${(e) => setEmail(e.currentTarget.checked)} /> Enviar confirmação por email para ${cliente.email}</label>` : null}
    </div>
  <//>`;
}

// ---------------------------------------------------------------- ver uma marcação
export function DetalheMarcacao({ m: m0 }) {
  const { fechar, abrir, mexeu, cat, pode, eu } = useApp();
  const [m, setM] = useState(m0);
  const [notas, setNotas] = useState(m0.notas_internas || '');
  const [confirmar, setConfirmar] = useState(null);       // 'cancelar' | 'faltou'
  const [avisar, setAvisar] = useState(true);
  const { a, erro, correr } = useAcao();
  const e = cat.equipa.find((x) => x.id === m.equipa_id);
  const agora = new Date();
  const comecou = new Date(m.inicio) < agora;
  const futura = !comecou;
  const mexe = pode('marcar_todos') || m.equipa_id === eu.id;      // sem «marcar para os outros», só vê

  const estado = async (novo, msg) => {
    try { const r = await correr(() => rpc('gestao_estado', { p_id: m.id, p_estado: novo, p_avisar: novo === 'cancelada' && avisar }), msg); setM(r); setConfirmar(null); mexeu(); }
    catch { /* mostrado */ }
  };
  const guardarNotas = async () => {
    if ((notas || '') === (m.notas_internas || '')) return;
    try { const r = await correr(() => rpc('gestao_atualizar', { p: { id: m.id, notas_internas: notas } }), 'Nota guardada'); setM(r); mexeu(); } catch { /* mostrado */ }
  };
  const tel = m.telemovel;
  return html`<${Folha} titulo=${m.nome} aoFechar=${fechar}>
    <div class="f" style="gap:16px">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <span class=${`selo ${{ marcada: 'info', concluida: 'ok', faltou: 'err', cancelada: 'cinza' }[m.estado]}`}>${ESTADOS[m.estado]}</span>
        ${m.estado === 'concluida' ? html`<span class=${`selo ${m.cobrada ? 'ok' : 'warn'}`}>${m.cobrada ? `Cobrada ${euros(m.pago_cent)}${m.metodo ? ' · ' + METODOS[m.metodo] : ''}` : 'Por cobrar'}</span>` : null}
        ${m.estado === 'marcada' && comecou ? html`<span class="selo warn">Por cobrar</span>` : null}
        <span class="selo cinza">${ORIGENS[m.origem]}</span>
        ${m.cliente_faltas >= 2 ? html`<span class="selo err">Já faltou ${m.cliente_faltas} vezes</span>` : null}
      </div>
      <div class="cartao" style="padding:14px 16px">
        <p style="font:800 30px/1 var(--disp)">${hora(m.inicio, TZ)}–${hora(m.fim, TZ)}</p>
        <p class="mut" style="margin:4px 0 10px">${diaLongo(m.inicio, TZ)}</p>
        <p><b>${m.servico}</b> · ${m.duracao_min} min · ${euros(m.preco_cent)}</p>
        <p style="display:flex;align-items:center;gap:8px;margin-top:8px"><${Avatar} nome=${e?.nome} cor=${e?.cor} t="26" /> ${e?.nome}</p>
      </div>
      ${tel || m.email ? html`<div class="btns">
        ${tel ? html`<a class="btn sec peq" href=${'tel:' + tel}><${Icone} n="tel" /> ${telBonito(tel)}</a>
          <a class="btn sec peq" href=${'https://wa.me/' + telDigitos(tel)} target="_blank" rel="noopener"><${Icone} n="whats" /> WhatsApp</a>` : null}
        ${m.email ? html`<a class="btn sec peq" href=${'mailto:' + m.email}><${Icone} n="mail" /> Email</a>` : null}
      </div>` : null}
      ${m.notas_cliente ? html`<div class="info"><b>Nota do cliente:</b> ${m.notas_cliente}</div>` : null}
      ${m.cliente_notas ? html`<div class="aviso"><b>Ficha:</b> ${m.cliente_notas}</div>` : null}
      ${mexe ? html`<${Campo} rotulo="Nota interna" ajuda="Só a equipa vê. Guarda ao sair do campo.">
        <textarea value=${notas} onInput=${(ev) => setNotas(ev.currentTarget.value)} onBlur=${guardarNotas} maxlength="500"></textarea><//>`
      : m.notas_internas ? html`<div class="cartao pad"><b>Nota interna:</b> ${m.notas_internas}</div>` : null}

      ${erro ? html`<p class="erro" role="alert">${erro}</p>` : null}

      ${confirmar === 'cancelar' ? html`<div class="cartao" style="padding:14px;border-color:#E6B8B4">
          <p style="font-weight:600;margin-bottom:8px">Cancelar esta marcação?</p>
          ${m.email && futura ? html`<label class="cx" style="margin-bottom:12px"><input type="checkbox" checked=${avisar} onChange=${(ev) => setAvisar(ev.currentTarget.checked)} /> Avisar o cliente por email</label>` : null}
          <div class="btns"><button class="btn perigo" disabled=${a} onClick=${() => estado('cancelada', 'Marcação cancelada')}>Sim, cancelar</button>
          <button class="btn sec" onClick=${() => setConfirmar(null)}>Não</button></div></div>`
      : !mexe ? html`<div class="btns col">
          <p class="mut peq-t">Esta marcação é da agenda de ${nomeCurto(e?.nome || '')}. Para mexer nas marcações dos outros, é preciso a permissão «Marcar, mudar e cancelar para os outros».</p>
          ${m.cliente_id ? html`<button class="btn sec" onClick=${() => abrir(FichaCliente, { id: m.cliente_id })}><${Icone} n="pessoa" /> Ficha do cliente</button>` : null}</div>`
      : html`<div class="btns col">
        ${m.estado === 'marcada' ? html`
          ${pode('cobrar') && (comecou || m.estado === 'concluida') ? html`<button class="btn" onClick=${() => abrir(Cobrar, { m })}><${Icone} n="caixa" /> Cobrar ${euros(m.preco_cent)}</button>` : null}
          <button class=${`btn ${comecou ? 'sec' : ''}`} onClick=${() => abrir(Mudar, { m })}><${Icone} n="relogio" /> Mudar hora ou barbeiro</button>
          ${pode('cobrar') && !comecou ? html`<button class="btn sec" onClick=${() => abrir(Cobrar, { m })}><${Icone} n="caixa" /> Cobrar já</button>` : null}
          ${comecou ? html`<button class="btn sec" disabled=${a} onClick=${() => estado('faltou', 'Marcado como falta')}><${Icone} n="aviso" /> Não apareceu</button>` : null}
          <button class="btn perigo" onClick=${() => setConfirmar('cancelar')}><${Icone} n="fechar" /> Cancelar marcação</button>`
        : m.estado === 'concluida' ? html`
          ${pode('cobrar') && !m.cobrada ? html`<button class="btn" onClick=${() => abrir(Cobrar, { m })}><${Icone} n="caixa" /> Cobrar ${euros(m.preco_cent)}</button>` : null}
          <button class="btn sec" disabled=${a} onClick=${() => estado('marcada', 'Voltou a «marcada»')}><${Icone} n="desfazer" /> Voltar a «marcada»</button>`
        : html`<button class="btn sec" disabled=${a} onClick=${() => estado('marcada', m.estado === 'cancelada' ? 'Marcação recuperada' : 'Voltou a «marcada»')}>
            <${Icone} n="desfazer" /> ${m.estado === 'cancelada' ? 'Recuperar a marcação' : 'Afinal veio: voltar a «marcada»'}</button>`}
        ${m.cliente_id ? html`<button class="btn sec" onClick=${() => abrir(FichaCliente, { id: m.cliente_id })}><${Icone} n="pessoa" /> Ficha do cliente${m.cliente_visitas ? ` · ${m.cliente_visitas} visitas` : ''}</button>` : null}
      </div>`}
      <p class="mut peq-t">${m.origem === 'online' ? 'Marcada online' : `Marcada ${m.criado_por ? 'por ' + nomeCurto(m.criado_por) : 'na barbearia'}`} ${haQuanto(m.criado_em)}${m.cancelada_por ? ` · cancelada pel${m.cancelada_por === 'cliente' ? 'o cliente' : 'a equipa'}` : ''}.</p>
    </div>
  <//>`;
}

// ---------------------------------------------------------------- mudar hora ou barbeiro
export function Mudar({ m }) {
  const { cat, fechar, mexeu, abrir, pode, eu } = useApp();
  const [equipa, setEquipa] = useState(m.equipa_id);
  const [dia, setDia] = useState(diaISO(m.inicio));
  const [vaga, setVaga] = useState(null);
  const [outra, setOutra] = useState(false);
  const [outraHora, setOutraHora] = useState(hhmmInput(minutosDoDia(m.inicio)));
  const [avisar, setAvisar] = useState(!!m.email);
  const [dur, setDur] = useState(m.duracao_min);
  const { a, erro, correr } = useAcao();
  const s = cat.servicos.find((x) => x.id === m.servico_id);
  const quem = cat.equipa.filter((e) => e.ativo && e.faz_cortes && (!s || s.equipa.includes(e.id)) && (pode('marcar_todos') || e.id === eu.id));
  const inicio = outra ? (outraHora ? instante(dia, outraHora) : null) : vaga?.inicio;

  async function mudar() {
    try {
      const r = await correr(() => rpc('gestao_atualizar', { p: { id: m.id, inicio, equipa_id: equipa, duracao_min: dur, forcar: outra, avisar } }),
        `Mudada para ${diaCurto(inicio, TZ)}, ${hora(inicio, TZ)}`);
      mexeu(); abrir(DetalheMarcacao, { m: r });
    } catch { /* mostrado */ }
  }
  return html`<${Folha} titulo="Mudar a marcação" aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${!inicio || a} onClick=${mudar}>${inicio ? `Mudar para ${diaCurto(inicio, TZ)}, ${hora(inicio, TZ)}` : 'Escolhe a nova hora'}</button>`}>
    <div class="f">
      <p class="mut">${m.nome} · ${m.servico} · agora ${diaCurto(m.inicio, TZ)}, ${hora(m.inicio, TZ)}</p>
      <div><p class="sec-t" style="margin-top:0">Com quem</p>
        <${Seg} rotulo="Barbeiro" valor=${equipa} aoMudar=${(v) => { setEquipa(v); setVaga(null); }} opcoes=${quem.map((e) => [e.id, nomeCurto(e.nome)])} /></div>
      <div class="lado">
        <${Campo} rotulo="Dia"><input type="date" value=${dia} onChange=${(e) => { setDia(e.currentTarget.value); setVaga(null); }} /><//>
        <${Campo} rotulo="Duração (min)"><input type="number" min="5" max="480" step="5" value=${dur} onChange=${(e) => { setDur(+e.currentTarget.value || m.duracao_min); setVaga(null); }} /><//>
      </div>
      <div><p class="sec-t" style="margin-top:0">Hora</p>
        ${outra ? html`<${Campo} rotulo="Hora" ajuda="Fora do horário ou por cima de um bloqueio. Nunca por cima de outro cliente.">
            <input type="time" step="300" value=${outraHora} onInput=${(e) => setOutraHora(e.currentTarget.value)} /><//>
            <button type="button" class="btn sec peq" style="margin-top:8px" onClick=${() => setOutra(false)}>Ver horas livres</button>`
        : html`<${GrelhaVagas} servicoId=${m.servico_id} equipaId=${equipa} dia=${dia} ignorar=${m.id} duracao=${dur} valor=${vaga?.inicio} aoEscolher=${setVaga} />
            <button type="button" class="btn sec peq" style="margin-top:10px" onClick=${() => setOutra(true)}>Outra hora…</button>`}
      </div>
      ${m.email ? html`<label class="cx"><input type="checkbox" checked=${avisar} onChange=${(e) => setAvisar(e.currentTarget.checked)} /> Avisar o cliente por email da nova hora</label>` : null}
    </div>
  <//>`;
}

// ---------------------------------------------------------------- cobrar
export function Cobrar({ m }) {
  const { fechar, mexeu, abrir } = useApp();
  const [valor, setValor] = useState(eurInput(m.preco_cent));
  const [metodo, setMetodo] = useState('dinheiro');
  const [produtos, setProdutos] = useState([]);
  const { a, erro, correr } = useAcao();
  const v = centimos(valor);
  const total = (v || 0) + produtos.reduce((s, p) => s + (centimos(p.valor) || 0), 0);
  const okProdutos = produtos.every((p) => p.descricao.trim() && centimos(p.valor) != null);

  async function cobrar() {
    try {
      const r = await correr(() => rpc('gestao_cobrar', { p: {
        marcacao_id: m.id, valor_cent: v, metodo,
        produtos: produtos.map((p) => ({ descricao: p.descricao.trim(), valor_cent: centimos(p.valor) })),
      } }), `Cobrado ${euros(total)}`);
      mexeu(); abrir(DetalheMarcacao, { m: r });
    } catch { /* mostrado */ }
  }
  return html`<${Folha} titulo=${`Cobrar · ${m.nome.split(' ')[0]}`} aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn ok" style="width:100%;min-height:54px;font-size:18px" disabled=${v == null || !okProdutos || a} onClick=${cobrar}>Registar ${euros(total)}</button>`}>
    <div class="f">
      <${Campo} rotulo=${m.servico} ajuda=${`Preço da tabela: ${euros(m.preco_cent)}. Muda se houve desconto.`}>
        <input inputmode="decimal" value=${valor} onInput=${(e) => setValor(e.currentTarget.value)} style="font:800 30px/1 var(--disp);min-height:58px" /><//>
      <div><p class="sec-t" style="margin-top:0">Como pagou</p>
        <${Seg} rotulo="Método" valor=${metodo} aoMudar=${setMetodo} opcoes=${[['dinheiro', 'Dinheiro'], ['mbway', 'MB Way'], ['cartao', 'Cartão'], ['outro', 'Outro']]} /></div>
      <div>
        <p class="sec-t" style="margin-top:0">Produtos vendidos</p>
        ${produtos.map((p, i) => html`<div style="display:grid;grid-template-columns:minmax(0,1fr) 92px 44px;gap:8px;margin-bottom:8px">
          <input value=${p.descricao} placeholder="Ex.: pomada…" aria-label="Produto" autocomplete="off" onInput=${(e) => setProdutos(produtos.map((x, j) => (j === i ? { ...x, descricao: e.currentTarget.value } : x)))}
            style="min-height:46px;padding:10px;border:1.5px solid #B9C6D0;border-radius:8px;font-size:16px" />
          <input value=${p.valor} placeholder="€" inputmode="decimal" aria-label="Valor" onInput=${(e) => setProdutos(produtos.map((x, j) => (j === i ? { ...x, valor: e.currentTarget.value } : x)))}
            style="min-height:46px;padding:10px;border:1.5px solid #B9C6D0;border-radius:8px;font-size:16px" />
          <button class="ib" aria-label="Tirar" onClick=${() => setProdutos(produtos.filter((_, j) => j !== i))}><${Icone} n="fechar" /></button></div>`)}
        <button type="button" class="btn sec peq" onClick=${() => setProdutos([...produtos, { descricao: '', valor: '' }])}>+ Produto</button>
      </div>
      <p class="mut peq-t">Fica no registo interno da barbearia. Não substitui a fatura do programa certificado.</p>
    </div>
  <//>`;
}

// ---------------------------------------------------------------- bloquear horas
export function Bloquear({ dia: dia0, minutos, equipa_id }) {
  const { cat, eu, fechar, mexeu, pode, abrir } = useApp();
  const todos = pode('bloquear_todos');
  const pessoas = cat.equipa.filter((e) => e.ativo && e.faz_cortes);
  const [quem, setQuem] = useState(todos ? equipa_id || pessoas[0]?.id : eu.id);
  const [tipo, setTipo] = useState(minutos != null ? 'horas' : 'horas');
  const [dia, setDia] = useState(dia0 || hojeISO());
  const [ate, setAte] = useState(dia0 || hojeISO());
  const [ini, setIni] = useState(minutos != null ? hhmmInput(minutos) : '13:00');
  const [fim, setFim] = useState(minutos != null ? hhmmInput(Math.min(minutos + 60, 23 * 60 + 55)) : '14:00');
  const [motivo, setMotivo] = useState('Almoço');
  const [conflitos, setConflitos] = useState(null);
  const { a, erro, correr } = useAcao();
  const opcoes = todos ? [...pessoas.map((e) => [e.id, nomeCurto(e.nome)]), ['todos', 'Barbearia toda']] : [[eu.id, 'A minha agenda']];

  async function bloquear() {
    let inicio, fimI;
    if (tipo === 'horas') { inicio = instante(dia, ini); fimI = instante(dia, fim); }
    else { inicio = instante(dia, '00:00'); fimI = instante(ate, '23:59'); }
    try {
      const r = await correr(() => rpc('gestao_bloquear', { p: { equipa_id: quem === 'todos' ? null : quem, inicio, fim: fimI, motivo } }), 'Horas bloqueadas');
      mexeu();
      if (r.conflitos?.length) setConflitos(r.conflitos); else fechar();
    } catch { /* mostrado */ }
  }
  if (conflitos) {
    return html`<${Folha} titulo="Ficou bloqueado" aoFechar=${fechar}>
      <p class="aviso" style="margin-bottom:14px">Atenção: ${conflitos.length === 1 ? 'há 1 marcação' : `há ${conflitos.length} marcações`} nesse período. O bloqueio não as apaga. Muda-as ou cancela-as (com aviso ao cliente):</p>
      <div class="btns col">${conflitos.map((m) => html`<button class="btn sec" onClick=${() => abrir(DetalheMarcacao, { m })}
        style="justify-content:flex-start">${diaCurto(m.inicio, TZ)}, ${hora(m.inicio, TZ)} · ${m.nome}</button>`)}</div>
    <//>`;
  }
  return html`<${Folha} titulo="Bloquear horas" aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn" style="width:100%" disabled=${a} onClick=${bloquear}>Bloquear</button>`}>
    <div class="f">
      <p class="mut">Ninguém consegue marcar online nestas horas. Na app ainda dá para marcar por cima, se for preciso.</p>
      <div><p class="sec-t" style="margin-top:0">De quem</p><${Seg} rotulo="De quem" valor=${quem} aoMudar=${setQuem} opcoes=${opcoes} /></div>
      <${Seg} rotulo="Tipo" valor=${tipo} aoMudar=${setTipo} opcoes=${[['horas', 'Umas horas'], ['dias', 'Dias inteiros']]} />
      ${tipo === 'horas' ? html`
        <${Campo} rotulo="Dia"><input type="date" value=${dia} onChange=${(e) => setDia(e.currentTarget.value)} /><//>
        <div class="lado">
          <${Campo} rotulo="Das"><input type="time" step="300" value=${ini} onInput=${(e) => setIni(e.currentTarget.value)} /><//>
          <${Campo} rotulo="Até às"><input type="time" step="300" value=${fim} onInput=${(e) => setFim(e.currentTarget.value)} /><//>
        </div>`
      : html`<div class="lado">
          <${Campo} rotulo="Do dia"><input type="date" value=${dia} onChange=${(e) => { setDia(e.currentTarget.value); if (ate < e.currentTarget.value) setAte(e.currentTarget.value); }} /><//>
          <${Campo} rotulo="Até ao dia"><input type="date" value=${ate} min=${dia} onChange=${(e) => setAte(e.currentTarget.value)} /><//>
        </div>`}
      <div><p class="sec-t" style="margin-top:0">Motivo</p>
        <div class="chips">${['Almoço', 'Pausa', 'Férias', 'Consulta', 'Formação', 'Feriado', 'Outro'].map((t) => html`
          <button type="button" class="chip" aria-pressed=${motivo === t} onClick=${() => setMotivo(t)}>${t}</button>`)}</div></div>
    </div>
  <//>`;
}

export function DetalheBloqueio({ b }) {
  const { cat, fechar, mexeu, pode, eu } = useApp();
  const podeTirar = pode('bloquear_todos') || b.equipa_id === eu.id;
  const { a, erro, correr } = useAcao();
  const [certeza, setCerteza] = useState(false);
  const quem = b.equipa_id ? cat.equipa.find((e) => e.id === b.equipa_id)?.nome : 'Barbearia toda';
  const mesmoDia = diaISO(b.inicio) === diaISO(new Date(new Date(b.fim) - 1).toISOString());
  return html`<${Folha} titulo=${b.motivo || 'Bloqueado'} aoFechar=${fechar}>
    <div class="f">
      <div class="cartao pad">
        <p><b>${quem}</b></p>
        <p class="mut">${mesmoDia ? `${diaLongo(b.inicio, TZ)}, ${hora(b.inicio, TZ)} – ${hora(b.fim, TZ)}`
          : `De ${diaCurto(b.inicio, TZ)} a ${diaCurto(new Date(new Date(b.fim) - 1).toISOString(), TZ)}`}</p>
      </div>
      ${erro ? html`<p class="erro" role="alert">${erro}</p>` : null}
      ${!podeTirar ? html`<p class="mut peq-t">Só quem tem a permissão «Bloquear horas dos outros» pode desbloquear.</p>`
      : certeza ? html`<div class="btns"><button class="btn perigo" disabled=${a} onClick=${async () => {
          try { await correr(() => rpc('gestao_desbloquear', { p_id: b.id }), 'Desbloqueado'); mexeu(); fechar(); } catch { /* mostrado */ }
        }}>Sim, desbloquear</button><button class="btn sec" onClick=${() => setCerteza(false)}>Não</button></div>`
      : html`<button class="btn perigo" onClick=${() => setCerteza(true)}>Desbloquear (as horas voltam a ficar livres)</button>`}
    </div>
  <//>`;
}

// ---------------------------------------------------------------- venda sem marcação
export function VendaAvulsa({ cliente }) {
  const { eu, cat, fechar, mexeu, pode } = useApp();
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [metodo, setMetodo] = useState('dinheiro');
  const [tipo, setTipo] = useState('produto');
  const [quem, setQuem] = useState(eu.id);
  const { a, erro, correr } = useAcao();
  const v = centimos(valor);
  return html`<${Folha} titulo="Venda sem marcação" aoFechar=${fechar}
    rodape=${html`${erro ? html`<p class="erro" role="alert" style="margin-bottom:10px">${erro}</p>` : null}
      <button class="btn ok" style="width:100%" disabled=${!descricao.trim() || v == null || a} onClick=${async () => {
        try { await correr(() => rpc('gestao_venda', { p: { descricao, valor_cent: v, metodo, tipo, equipa_id: quem, cliente_id: cliente?.id } }), `Registado ${euros(v)}`); mexeu(); fechar(); }
        catch { /* mostrado */ }
      }}>${v != null ? `Registar ${euros(v)}` : 'Registar'}</button>`}>
    <div class="f">
      <${Seg} rotulo="Tipo" valor=${tipo} aoMudar=${setTipo} opcoes=${[['produto', 'Produto'], ['servico', 'Corte sem marcação'], ['outro', 'Outro']]} />
      <${Campo} rotulo="O quê"><input value=${descricao} onInput=${(e) => setDescricao(e.currentTarget.value)} placeholder=${tipo === 'produto' ? 'Ex.: pomada mate…' : 'Ex.: corte à máquina…'} autocomplete="off" /><//>
      <${Campo} rotulo="Valor (€)"><input inputmode="decimal" value=${valor} onInput=${(e) => setValor(e.currentTarget.value)} /><//>
      <div><p class="sec-t" style="margin-top:0">Como pagou</p>
        <${Seg} rotulo="Método" valor=${metodo} aoMudar=${setMetodo} opcoes=${[['dinheiro', 'Dinheiro'], ['mbway', 'MB Way'], ['cartao', 'Cartão'], ['outro', 'Outro']]} /></div>
      <div><p class="sec-t" style="margin-top:0">Quem vendeu</p>
        <${Seg} rotulo="Quem" valor=${quem} aoMudar=${setQuem} opcoes=${cat.equipa.filter((e) => e.ativo && (pode('marcar_todos') || e.id === eu.id)).map((e) => [e.id, nomeCurto(e.nome)])} /></div>
    </div>
  <//>`;
}
