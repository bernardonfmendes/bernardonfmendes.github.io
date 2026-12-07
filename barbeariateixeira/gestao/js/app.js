// A app da barbearia: entrar, navegar entre ecrãs, painéis e avisos.
import { render } from '../../agenda/vendor/preact.js';
import { html, useState, useEffect, useRef, Ctx, Icone, Carregar, Campo } from './ui.js';
import { rpc, sessao, entrar, sair, MODO_DEMO, reporDemo, aoRecuperar, mudarSenha, recuperarSenha, progressoDemo, aoMudar } from '../../agenda/js/api.js';
import { Agenda } from './agenda.js';
import { Clientes } from './clientes.js';
import { Caixa } from './caixa.js';
import { Relatorios } from './relatorios.js';
import { Mais } from './mais.js';

const ECRAS = [
  ['agenda', 'Agenda', 'agenda', Agenda],
  ['clientes', 'Clientes', 'clientes', Clientes],
  ['caixa', 'Caixa', 'caixa', Caixa],
  ['relatorios', 'Relatórios', 'relatorios', Relatorios],
  ['mais', 'Mais', 'mais', Mais],
];
const ecraDoHash = () => { const h = location.hash.slice(1); return ECRAS.some((e) => e[0] === h) ? h : 'agenda'; };

function Entrar({ aoEntrar, semAcesso }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(null);
  const [ok, setOk] = useState(null);
  const [a, setA] = useState(false);
  const [esqueci, setEsqueci] = useState(false);
  const [prog, setProg] = useState(null);
  useEffect(() => { progressoDemo(setProg); return () => progressoDemo(() => {}); }, []);

  async function ir(e, quem) {
    e?.preventDefault();
    setA(true); setErro(null);
    try { await entrar(quem || email, senha); await aoEntrar(); }
    catch (err) { setErro(err.message); setA(false); }
  }
  async function pedir(e) {
    e.preventDefault(); setA(true); setErro(null);
    try { await recuperarSenha(email, location.href.split('#')[0]); setOk('Se o email estiver na equipa, chega lá um link para escolheres uma palavra-passe nova.'); }
    catch (err) { setErro(err.message); } finally { setA(false); }
  }

  return html`<div style="min-height:100dvh;display:grid;place-items:center;padding:24px 18px;background:var(--n)">
    <div style="width:min(400px,100%)">
      <img src="../img/195479e93c.webp" width="823" height="302" alt="Barbearia Teixeira" style="width:220px;height:auto;display:block;margin:0 0 26px" />
      <div class="cartao pad" style="padding:22px">
        <h1 style="font:800 34px/1 var(--disp);margin-bottom:6px">Agenda</h1>
        ${semAcesso ? html`<p class="aviso" style="margin:10px 0 14px">Esta conta ainda não está na equipa. Pede ao Miguel para te juntar em Mais → Equipa, com este email.</p>
            <button class="btn sec" style="width:100%" onClick=${async () => { await sair(); location.reload(); }}>Sair e entrar com outra conta</button>`
        : MODO_DEMO ? html`
          <p class="mut" style="margin-bottom:16px">Demonstração com dados inventados. Entra como:</p>
          ${prog ? html`<p class="info" role="status" style="margin-bottom:12px">${prog}</p>` : null}
          ${erro ? html`<p class="erro" role="alert" style="margin-bottom:12px">${erro}</p>` : null}
          <div class="btns col">
            <button class="btn" disabled=${a} onClick=${(e) => ir(e, 'miguel')}>Miguel (dono)</button>
            <button class="btn sec" disabled=${a} onClick=${(e) => ir(e, 'tomas')}>Tomás (barbeiro)</button>
          </div>
          <p class="mut peq-t" style="margin-top:14px">O dono vê tudo e muda serviços, equipa e regras. O barbeiro gere a agenda e vê só os seus números.</p>`
        : esqueci ? html`
          <form class="f" onSubmit=${pedir}>
            <p class="mut">Escreve o teu email da equipa. Enviamos um link para escolheres uma palavra-passe nova.</p>
            ${erro ? html`<p class="erro" role="alert">${erro}</p>` : null}
            ${ok ? html`<p class="info" role="status">${ok}</p>` : null}
            <${Campo} rotulo="Email"><input type="email" autocomplete="username" required value=${email} onInput=${(e) => setEmail(e.currentTarget.value)} /><//>
            <button class="btn" disabled=${a}>Enviar link</button>
            <button type="button" class="btn sec" onClick=${() => { setEsqueci(false); setOk(null); }}>Voltar</button>
          </form>`
        : html`
          <form class="f" onSubmit=${ir}>
            ${erro ? html`<p class="erro" role="alert">${erro}</p>` : null}
            <${Campo} rotulo="Email"><input type="email" autocomplete="username" required value=${email} onInput=${(e) => setEmail(e.currentTarget.value)} /><//>
            <${Campo} rotulo="Palavra-passe"><input type="password" autocomplete="current-password" required value=${senha} onInput=${(e) => setSenha(e.currentTarget.value)} /><//>
            <button class="btn" disabled=${a}>${a ? 'A entrar…' : 'Entrar'}</button>
            <button type="button" class="btn sec" onClick=${() => setEsqueci(true)}>Esqueci-me da palavra-passe</button>
          </form>`}
      </div>
    </div></div>`;
}

function NovaSenha({ aoAcabar }) {
  const [s, setS] = useState('');
  const [erro, setErro] = useState(null);
  return html`<div style="min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--n)">
    <form class="cartao pad f" style="width:min(400px,100%);padding:22px" onSubmit=${async (e) => {
      e.preventDefault(); setErro(null);
      try { await mudarSenha(s); aoAcabar(); } catch (err) { setErro(err.message); }
    }}>
      <h1 style="font:800 30px/1 var(--disp)">Palavra-passe nova</h1>
      ${erro ? html`<p class="erro" role="alert">${erro}</p>` : null}
      <${Campo} rotulo="Nova palavra-passe" ajuda="8 caracteres ou mais."><input type="password" autocomplete="new-password" value=${s} onInput=${(e) => setS(e.currentTarget.value)} /><//>
      <button class="btn">Guardar e entrar</button>
    </form></div>`;
}

function App() {
  const [estado, setEstado] = useState('a_abrir');
  const [eu, setEu] = useState(null);
  const [cat, setCat] = useState(null);
  const [ecra, setEcra] = useState(ecraDoHash());
  const [folha, setFolha] = useState(null);
  const [msg, setMsg] = useState(null);
  const [versao, setVersao] = useState(0);
  const [erroFatal, setErroFatal] = useState(null);
  const tToast = useRef(null);

  async function arrancar() {
    try {
      const s = await sessao();
      if (!s) return setEstado('entrar');
      const [e, c] = await Promise.all([rpc('gestao_eu'), rpc('gestao_catalogo')]);
      setEu(e); setCat(c); setEstado('pronto');
    } catch (err) {
      if (err.codigo === 'sem_acesso') return setEstado('sem_acesso');
      setErroFatal(err.message);
    }
  }
  useEffect(() => {
    arrancar();
    aoRecuperar(() => setEstado('nova_senha'));
    const h = () => { setEcra(ecraDoHash()); setFolha(null); };
    addEventListener('hashchange', h);
    return () => removeEventListener('hashchange', h);
  }, []);
  useEffect(() => {
    if (estado !== 'pronto') return;
    let desligar = () => {};
    aoMudar(() => setVersao((v) => v + 1)).then((f) => { desligar = f; });
    return () => desligar();
  }, [estado]);

  const toast = (t) => {
    clearTimeout(tToast.current);
    setMsg(t);
    tToast.current = setTimeout(() => setMsg(null), 3800);
  };
  const ctx = {
    eu, cat, versao, toast,
    dono: eu?.papel === 'dono',
    mexeu: () => setVersao((v) => v + 1),
    recarregarCatalogo: async () => setCat(await rpc('gestao_catalogo')),
    abrir: (C, props = {}) => setFolha({ C, props, k: Date.now() }),
    fechar: () => setFolha(null),
    ir: (e) => { location.hash = e; },
    sair: async () => { await sair(); setEu(null); setEstado('entrar'); },
  };

  if (erroFatal) {
    return html`<div class="pad" style="max-width:480px;margin:40px auto"><p class="erro" role="alert">${erroFatal}</p>
      <button class="btn" style="margin-top:14px" onClick=${() => location.reload()}>Tentar outra vez</button></div>`;
  }
  if (estado === 'a_abrir') return html`<${Carregar} texto="A abrir a agenda…" />`;
  if (estado === 'entrar') return html`<${Entrar} aoEntrar=${arrancar} />`;
  if (estado === 'sem_acesso') return html`<${Entrar} semAcesso />`;
  if (estado === 'nova_senha') return html`<${NovaSenha} aoAcabar=${() => { history.replaceState(null, '', location.pathname); arrancar(); }} />`;

  const [, titulo, , Ecra] = ECRAS.find((e) => e[0] === ecra);
  return html`<${Ctx.Provider} value=${ctx}>
    <div class="app">
      <nav class="lateral" aria-label="Ecrãs">
        <img src="../img/195479e93c.webp" width="823" height="302" alt="Barbearia Teixeira" />
        ${ECRAS.map(([id, t, ic]) => html`<a href=${'#' + id} aria-current=${ecra === id ? 'page' : null}><${Icone} n=${ic} /> ${t}</a>`)}
        <p class="quem">${eu.nome}<br />${eu.papel === 'dono' ? 'Dono' : 'Barbeiro'}</p>
      </nav>
      <div style="display:contents">
        <${Ecra} key=${ecra} titulo=${titulo} />
      </div>
      <nav class="nav" aria-label="Ecrãs">
        ${ECRAS.map(([id, t, ic]) => html`<a href=${'#' + id} aria-current=${ecra === id ? 'page' : null}><${Icone} n=${ic} />${t}</a>`)}
      </nav>
    </div>
    ${folha ? html`<${folha.C} key=${folha.k} ...${folha.props} />` : null}
    ${msg ? html`<div class="toast" role="status">${msg}</div>` : null}
  <//>`;
}

render(html`<${App} />`, document.getElementById('app'));

if ('serviceWorker' in navigator && !MODO_DEMO) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
