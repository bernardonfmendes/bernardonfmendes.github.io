// Página "Mudar ou cancelar": o cliente chega pelo link do email (…/agenda/gerir/#TOKEN).
// #TOKEN-sair desliga os avisos de "está na hora do próximo corte".
import { html, render, useState, useEffect } from '../vendor/preact.js';
import { rpc, MODO_DEMO } from './api.js';
import { porCss, EscolherQuando, Talao } from './marcar.js';
import { diaCurto, hora, euros } from './datas.js';
import { links } from './emails.js';

const TZ = 'Europe/Lisbon';
const SITE = new URL('../../index.html', import.meta.url).href;
const ler = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

const CSS = `
.gr{padding:22px 18px 8px}
.gr h1{font:800 40px/1 var(--disp);margin:0 0 6px}
.gr .mx-s{margin-bottom:18px}
.gr-acoes{display:grid;gap:10px;margin:4px 0 18px}
.gr-perigo{background:none;border:0;color:#8C1D18!important;font-weight:600;font-size:16px;min-height:48px;text-decoration:underline;text-underline-offset:3px}
.gr-caixa{margin:0 0 16px;padding:16px;border-radius:8px;background:#fff;border:1.5px solid #D9E0E5}
.gr-caixa h2{font:800 28px/1 var(--disp);margin:0 0 6px}
.gr-ok{margin:0 0 16px;padding:12px 14px;border-radius:6px;background:#E4F3E8;color:#1D5B2C;font-size:15px}
.gr-seg{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.gr-seg button{min-height:40px;padding:0 14px;border-radius:999px;border:1.5px solid #B9C6D0;background:#fff;font-weight:600;font-size:15px}
.gr-seg button[aria-pressed=true]{background:#0A2131;border-color:#0A2131;color:#FECC17}
.gr-fixo{position:sticky;bottom:0;margin:16px -18px 0;padding:12px 18px max(12px,env(safe-area-inset-bottom));background:#FAF8F2;border-top:1px solid #E2E6E9;display:grid;gap:8px}
.gr-mini{font-size:14px;color:#4A6275;margin:0 0 18px}
.gr-mini button{background:none;border:0;padding:0;color:#0A2131;font-weight:600;text-decoration:underline;text-underline-offset:3px}
.gr-risca .mx-tal dd{text-decoration:line-through;color:#7A8C99}
`;

function App({ token, sair }) {
  const [m, setM] = useState(null);
  const [erro, setErro] = useState(null);
  const [modo, setModo] = useState('ver');           // ver · mudar · cancelar
  const [msg, setMsg] = useState(null);
  const [nova, setNova] = useState(null);
  const [comQuem, setComQuem] = useState('mesmo');
  const [aviso, setAviso] = useState(null);
  const [a, setA] = useState(false);

  useEffect(() => {
    (sair ? rpc('publico_regresso', { p_token: token, p_ativo: false }) : rpc('publico_ver', { p_token: token }))
      .then(setM).catch((e) => setErro(e.message));
  }, []);

  if (erro) {
    return html`<div class="gr"><h1>Não encontrámos a marcação</h1>
      <p class="mx-err" role="alert">${erro}</p>
      <p class="mx-s">Confirma se abriste o link completo do email. Se precisares, liga para a barbearia.</p>
      <div class="gr-acoes"><a class="mx-btn" href="tel:+351924424847">Ligar 924 424 847</a><a class="mx-btn claro" href=${SITE + '#marcar'}>Fazer nova marcação</a></div></div>`;
  }
  if (!m) return html`<div class="mx-load" role="status">A abrir a tua marcação…</div>`;

  const L = links(m);
  const regresso = async (ativo) => {
    setA(true);
    try { setM(await rpc('publico_regresso', { p_token: token, p_ativo: ativo })); setMsg(ativo ? 'Combinado: avisamos-te quando estiver na hora do próximo corte.' : 'Pronto: não voltas a receber esses avisos.'); }
    catch (e) { setAviso(e.message); } finally { setA(false); }
  };

  if (sair && modo === 'ver' && !msg) {
    return html`<div class="gr"><h1>Avisos desligados</h1>
      <p class="mx-s">Não voltas a receber o email de "está na hora do próximo corte". As confirmações e lembretes das tuas marcações continuam a chegar.</p>
      <div class="gr-acoes"><button class="mx-btn claro" disabled=${a} onClick=${() => regresso(true)}>Afinal quero receber</button>
      <a class="mx-btn" href=${SITE + '#marcar'}>Marcar a minha vez</a></div></div>`;
  }

  async function confirmarMudanca() {
    setA(true); setAviso(null);
    try {
      const r = await rpc('publico_remarcar', { p_token: token, p_inicio: nova.inicio, p_equipa: comQuem === 'mesmo' ? m.equipa_id : null });
      setM(r); setModo('ver'); setNova(null);
      setMsg(`Mudámos para ${diaCurto(r.inicio, TZ)}, ${hora(r.inicio, TZ)}, com ${r.equipa.split(' ')[0]}. Enviámos um email com a nova hora.`);
      guardar('agenda-minhas', ler('agenda-minhas', []).map((x) => (x.token === token ? { ...x, inicio: r.inicio } : x)));
      scrollTo(0, 0);
    } catch (e) {
      if (e.codigo === 'hora_ocupada') { setNova(null); setAviso(e.message); } else setAviso(e.message);
    } finally { setA(false); }
  }
  async function cancelar() {
    setA(true); setAviso(null);
    try {
      const r = await rpc('publico_cancelar', { p_token: token });
      setM(r); setModo('ver');
      setMsg('Cancelámos a tua marcação. Enviámos-te um email a confirmar.');
      guardar('agenda-minhas', ler('agenda-minhas', []).filter((x) => x.token !== token));
      scrollTo(0, 0);
    } catch (e) { setAviso(e.message); } finally { setA(false); }
  }

  const titulo = { marcada: 'A tua marcação', cancelada: 'Marcação cancelada', concluida: 'Obrigado pela visita', faltou: 'Esta marcação já passou' }[m.estado];
  const passou = new Date(m.fim) < new Date();

  if (modo === 'mudar') {
    return html`<div class="gr">
      <button type="button" class="mx-volta" onClick=${() => { setModo('ver'); setNova(null); setAviso(null); }}>← Voltar</button>
      <h1>Escolhe a nova hora</h1>
      <p class="mx-s">${m.servico}, ${m.duracao_min} min.</p>
      <div class="gr-seg" role="group" aria-label="Com quem">
        <button type="button" aria-pressed=${comQuem === 'mesmo'} onClick=${() => { setComQuem('mesmo'); setNova(null); }}>Com ${m.equipa.split(' ')[0]}</button>
        <button type="button" aria-pressed=${comQuem === 'tanto'} onClick=${() => { setComQuem('tanto'); setNova(null); }}>Tanto faz quem</button>
      </div>
      <${EscolherQuando} servico=${{ id: m.servico_id }} equipaId=${comQuem === 'mesmo' ? m.equipa_id : null}
        valor=${nova?.inicio} aviso=${aviso} aoEscolher=${setNova}
        diaInicial=${new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(m.inicio))} />
      ${nova ? html`<div class="gr-fixo">
        <button class="mx-btn" disabled=${a} onClick=${confirmarMudanca}>${a ? 'A mudar…' : `Mudar para ${diaCurto(nova.inicio, TZ)}, ${hora(nova.inicio, TZ)}`}</button></div>` : null}
    </div>`;
  }

  return html`<div class="gr">
    ${MODO_DEMO ? html`<p class="mx-demo" style="margin:-22px -18px 18px">Demonstração: nada disto sai deste browser.</p>` : null}
    <h1>${titulo}</h1>
    ${msg ? html`<p class="gr-ok" role="status">${msg}</p>` : html`<p class="mx-s">${m.estado === 'marcada'
      ? `Olá, ${m.nome.split(' ')[0]}. Está tudo guardado.`
      : m.estado === 'cancelada' ? 'Quando quiseres, escolhe outra hora.' : 'Quando quiseres voltar, a cadeira está à tua espera.'}</p>`}
    ${aviso ? html`<p class="mx-err" role="alert">${aviso}</p>` : null}
    <div class=${m.estado === 'cancelada' ? 'gr-risca' : ''}><${Talao} m=${m} titulo=${m.estado === 'cancelada' ? 'Cancelada' : 'A tua vez'} /></div>

    ${m.estado === 'marcada' && !passou ? html`
      ${m.pode_alterar ? html`
        ${modo === 'cancelar' ? html`<div class="gr-caixa" role="alertdialog" aria-labelledby="gr-c">
            <h2 id="gr-c">Cancelar mesmo?</h2>
            <p class="mx-s">A hora fica livre para outra pessoa.</p>
            <div class="gr-acoes"><button class="mx-btn" disabled=${a} onClick=${cancelar}>${a ? 'A cancelar…' : 'Sim, cancelar'}</button>
            <button class="mx-btn claro" onClick=${() => setModo('ver')}>Não, manter</button></div></div>`
        : html`<div class="gr-acoes">
            <button class="mx-btn" onClick=${() => { setModo('mudar'); setAviso(null); setMsg(null); scrollTo(0, 0); }}>Mudar o dia ou a hora</button>
            <a class="mx-btn claro" href=${L.calendario} target="_blank" rel="noopener">Pôr no calendário</a>
            <a class="mx-btn claro" href=${L.mapa} target="_blank" rel="noopener">Como chegar</a>
            <button class="gr-perigo" onClick=${() => setModo('cancelar')}>Cancelar a marcação</button></div>`}`
      : html`<p class="mx-err">Já não dá para mudar online: faltam menos de ${m.negocio.cancelar_ate_horas} h. Se precisares, liga.</p>
          <div class="gr-acoes"><a class="mx-btn" href="tel:+351924424847">Ligar 924 424 847</a>
          <a class="mx-btn claro" href=${L.mapa} target="_blank" rel="noopener">Como chegar</a></div>`}`
    : html`<div class="gr-acoes"><a class="mx-btn" href=${SITE + '#marcar'}>Marcar outra vez</a></div>`}

    <p class="gr-mini">${m.regresso
      ? html`Avisamos-te por email quando estiver na hora do próximo corte. <button disabled=${a} onClick=${() => regresso(false)}>Não quero</button>`
      : html`Queres um email quando estiver na hora do próximo corte? <button disabled=${a} onClick=${() => regresso(true)}>Sim, avisem-me</button>`}</p>
  </div>`;
}

porCss();
const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
const h = decodeURIComponent(location.hash.slice(1));
const sair = h.endsWith('-sair');
const token = sair ? h.slice(0, -5) : h;
const el = document.getElementById('app');
el.classList.add('mx');
el.textContent = '';
render(html`<${App} token=${token} sair=${sair} />`, el);
