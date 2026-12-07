// Uma só porta para a base de dados, no site e na app.
//   rpc('publico_horas', { p_servico, p_equipa, p_dia })  → dados ou lança AgendaErro
// Modo real: Supabase (fetch simples no site; supabase-js na app, por causa das contas e do tempo real).
// Modo demonstração: a mesma base de dados (PGlite) a correr no browser.
import { CONFIG, MODO_DEMO } from './config.js';

export class AgendaErro extends Error {
  constructor(mensagem, codigo) { super(mensagem); this.codigo = codigo || 'erro'; }
}
export { MODO_DEMO };

// Entrada pelo link de um email (convite ou palavra-passe nova): lido antes de a supabase-js limpar o endereço.
const HASH0 = typeof location !== 'undefined' ? location.hash : '';
let entrada = /type=invite/.test(HASH0) ? 'convite' : /type=recovery/.test(HASH0) ? 'recuperar'
  : /error_code=|error=access_denied/.test(HASH0) ? 'link_invalido' : null;
export const entradaPorLink = () => entrada;
export const esquecerEntradaPorLink = () => { entrada = null; };

let demo = null;                 // Promise do motor de demonstração
let cliente = null;              // supabase-js (só na app)
let aoProgresso = () => {};
export const progressoDemo = (fn) => { aoProgresso = fn; };

function motorDemo() {
  demo ??= import('./demo.js').then((m) => m.criarDemo((p) => aoProgresso(p)));
  return demo;
}

async function supa() {
  if (!cliente) {
    const { createClient } = await import('../vendor/supabase.js');
    cliente = createClient(CONFIG.supabaseUrl, CONFIG.supabaseChave, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'agenda-teixeira' },
    });
  }
  return cliente;
}

const traduzir = (msg) =>
  /Failed to fetch|NetworkError|Load failed/i.test(msg || '') ? 'Sem ligação à internet. Tenta outra vez.' : (msg || 'Algo correu mal. Tenta outra vez.');

export async function rpc(nome, args = {}) {
  if (MODO_DEMO) return (await motorDemo()).rpc(nome, args);
  if (cliente || nome.startsWith('gestao_')) {
    const { data, error } = await (await supa()).rpc(nome, args);
    if (error) throw new AgendaErro(traduzir(error.message), error.hint);
    return data;
  }
  let r, corpo;
  try {
    const cab = { apikey: CONFIG.supabaseChave, 'Content-Type': 'application/json' };
    if (CONFIG.supabaseChave.startsWith('eyJ')) cab.Authorization = `Bearer ${CONFIG.supabaseChave}`;
    r = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/${nome}`, { method: 'POST', headers: cab, body: JSON.stringify(args) });
    corpo = await r.json().catch(() => null);
  } catch (e) {
    throw new AgendaErro(traduzir(e.message), 'rede');
  }
  if (!r.ok) throw new AgendaErro(traduzir(corpo?.message), corpo?.hint);
  return corpo;
}

// ------------------------------------------------------------ contas (só a app)
// Na demonstração entra-se escolhendo a pessoa; a sério, com email e palavra-passe.
export async function sessao() {
  if (MODO_DEMO) return (await motorDemo()).sessao();
  const { data } = await (await supa()).auth.getSession();
  return data.session ? { email: data.session.user.email } : null;
}
export async function entrar(email, senha) {
  if (MODO_DEMO) return (await motorDemo()).entrar(email);
  const { error } = await (await supa()).auth.signInWithPassword({ email: String(email).trim(), password: senha });
  if (error) {
    throw new AgendaErro(/invalid/i.test(error.message) ? 'Email ou palavra-passe errados.' : traduzir(error.message), 'entrar');
  }
}
export async function sair() {
  if (MODO_DEMO) return (await motorDemo()).sair();
  await (await supa()).auth.signOut();
}
// Contas da equipa: passam pela função do servidor, que envia pelo Gmail da barbearia.
async function funcaoContas(corpo) {
  const { data, error } = await (await supa()).functions.invoke('agenda-emails', { body: corpo });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json())?.erro || msg; } catch { /* fica a mensagem geral */ }
    throw new AgendaErro(traduzir(msg), 'contas');
  }
  return data;
}
export async function recuperarSenha(email) {
  if (MODO_DEMO) throw new AgendaErro('Na demonstração não há palavras-passe.', 'demo');
  await funcaoContas({ acao: 'recuperar', email: String(email).trim() });
}
// Só o dono: cria o link de entrada e envia o convite. Devolve { para, enviado, erro_envio, link }.
export async function convidar(equipaId) {
  if (MODO_DEMO) return (await motorDemo()).convidar(equipaId);
  return funcaoContas({ acao: 'convidar', equipa_id: equipaId });
}
// Só na demonstração: com quem se pode entrar.
export async function pessoasDemo() {
  return MODO_DEMO ? (await motorDemo()).pessoas() : [];
}
export async function mudarSenha(nova) {
  if (MODO_DEMO) throw new AgendaErro('Na demonstração não há palavras-passe.', 'demo');
  if (!nova || nova.length < 8) throw new AgendaErro('A palavra-passe precisa de 8 caracteres ou mais.', 'senha');
  const { error } = await (await supa()).auth.updateUser({ password: nova });
  if (error) throw new AgendaErro(traduzir(error.message), 'senha');
}
// A app pede uma palavra-passe nova quando se entra pelo link de recuperação.
export async function aoRecuperar(fn) {
  if (MODO_DEMO) return;
  (await supa()).auth.onAuthStateChange((evento) => { if (evento === 'PASSWORD_RECOVERY') fn(); });
}

// Avisa quando alguém mexe nas marcações (outro telemóvel, o site). Devolve a função para desligar.
export async function aoMudar(fn) {
  if (MODO_DEMO) {
    const f = () => document.visibilityState === 'visible' && fn();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }
  const sb = await supa();
  let t;
  const avisar = () => { clearTimeout(t); t = setTimeout(fn, 400); };
  const canal = sb.channel('agenda')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'marcacoes' }, avisar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bloqueios' }, avisar)
    .subscribe();
  const f = () => document.visibilityState === 'visible' && fn();
  document.addEventListener('visibilitychange', f);
  return () => { sb.removeChannel(canal); document.removeEventListener('visibilitychange', f); };
}

// Só na demonstração: recomeçar com dados novos.
export async function reporDemo() {
  if (MODO_DEMO) await (await motorDemo()).repor();
}
