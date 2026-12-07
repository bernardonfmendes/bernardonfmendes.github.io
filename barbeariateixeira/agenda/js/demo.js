// MODO DEMONSTRAÇÃO: a base de dados verdadeira (os mesmos ficheiros SQL da Supabase)
// a correr no browser com PGlite, guardada no IndexedDB deste browser.
// Os emails não saem: ficam no registo da app, marcados como "simulados".
import { PGlite } from '../vendor/pglite/index.js';
import { AgendaErro } from './api.js';

const VERSAO = '2026-12-07.1';
const FICHEIROS = ['sql/demo/00_auth.sql', 'sql/01_esquema.sql', 'sql/02_funcoes.sql', 'sql/03_permissoes.sql',
                   'sql/05_dados_teixeira.sql', 'sql/demo/dados_exemplo.sql'];
const CONTAS = {
  miguel: { sub: 'd0000000-0000-4000-a000-000000000001', email: 'miguel@demo.pt' },
  tomas:  { sub: 'd0000000-0000-4000-a000-000000000002', email: 'tomas@demo.pt' },
};
const BASE = new URL('../', import.meta.url);
const CHAVE_CONTA = 'agenda-demo-conta';
const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const hojeLisboa = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date());

// Onde o servidor não serve ficheiros .data (a página de demonstração na Claude), o pacote
// da PGlite vem comprimido dentro de um .js. No GitHub, a PGlite vai buscar o pglite.data.
async function pacoteDados() {
  try {
    const m = await import('../vendor/pglite/pglite-dados.js');
    const bytes = Uint8Array.from(atob(m.DADOS_GZ), (c) => c.charCodeAt(0));
    return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  } catch { return undefined; }
}
// Os .sql vão como .sql.txt onde o servidor não serve .sql (a mesma página onde vem o pacote em .js).
let sqlEmTxt = false;
async function lerSql(f) {
  for (const nome of sqlEmTxt ? [f + '.txt', f] : [f, f + '.txt']) {
    try { const r = await fetch(new URL(nome, BASE)); if (r.ok) return await r.text(); } catch { /* tenta o seguinte */ }
  }
  throw new AgendaErro(`Não consegui ler ${f}.`, 'demo');
}

export async function criarDemo(progresso = () => {}) {
  progresso('A preparar a base de dados…');
  const fsBundle = await pacoteDados();
  sqlEmTxt = !!fsBundle;
  let db;
  try {
    db = await PGlite.create('idb://agenda-teixeira-demo', { relaxedDurability: false, fsBundle });
  } catch {
    db = await PGlite.create({ fsBundle });
  }

  async function carregar() {
    progresso('A criar a agenda de demonstração…');
    await db.exec('drop schema if exists public cascade; create schema public; drop schema if exists auth cascade;');
    for (const f of FICHEIROS) await db.exec(await lerSql(f));
    await db.query('create table demo_meta (versao text, dia text)');
    await db.query('insert into demo_meta values ($1, $2)', [VERSAO, hojeLisboa()]);
  }

  let precisa = true;
  try {
    const r = await db.query('select versao, dia from demo_meta');
    precisa = r.rows[0]?.versao !== VERSAO || r.rows[0]?.dia !== hojeLisboa();
  } catch { precisa = true; }
  if (precisa) await carregar();

  let conta = ler(CHAVE_CONTA);
  const aplicarConta = async () => {
    const c = CONTAS[conta];
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [c ? JSON.stringify(c) : '']);
  };
  await aplicarConta();
  await db.query('select tarefas_periodicas()').catch(() => {});
  progresso(null);

  // Simula o envio: tudo o que estiver na fila passa a "enviado".
  async function despacharEmails() {
    const r = await db.query('select emails_reclamar(50) as r');
    for (const e of r.rows[0].r || []) {
      await db.query('select emails_resultado($1, true)', [e.id]);
    }
  }

  let fila = Promise.resolve();
  const emSerie = (fn) => (fila = fila.then(fn, fn));

  async function rpc(nome, args = {}) {
    return emSerie(async () => {
      const chaves = Object.keys(args).filter((k) => args[k] !== undefined);
      const sql = `select ${nome}(${chaves.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
      const valores = chaves.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
      try {
        if (!/^[a-z_]+$/.test(nome)) throw new Error('nome inválido');
        const res = await db.query(sql, valores);
        if (!/^(publico_(catalogo|dias|horas|ver)|gestao_(agenda|vagas|clientes|cliente|catalogo|caixa|relatorio|exportar|emails|eu))$/.test(nome)) {
          await despacharEmails();
        }
        return res.rows[0]?.r ?? null;
      } catch (e) {
        throw new AgendaErro(e.message || String(e), e.hint);
      }
    });
  }

  return {
    rpc,
    async sessao() { return CONTAS[conta] ? { email: CONTAS[conta].email, demo: conta } : null; },
    async entrar(quem) { conta = CONTAS[quem] ? quem : 'miguel'; guardar(CHAVE_CONTA, conta); await emSerie(aplicarConta); },
    async sair() { conta = null; guardar(CHAVE_CONTA, null); await emSerie(aplicarConta); },
    async repor() { await emSerie(async () => { await carregar(); await aplicarConta(); }); },
  };
}
