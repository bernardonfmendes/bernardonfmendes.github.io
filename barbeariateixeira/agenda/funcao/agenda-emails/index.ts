// Função "agenda-emails" (Supabase Edge Functions). Publicar SEM verificação de JWT.
// 1. Acordada pelo relógio da base de dados (pg_cron + pg_net) sempre que há emails na fila:
//    tira-os da fila, monta-os com emails.js e envia pelo Gmail da barbearia (porta 465).
// 2. Contas da equipa, chamada pela app:
//    { acao: 'convidar', equipa_id }  só o dono (confere o token de quem chama); devolve o link
//    { acao: 'recuperar', email }     palavra-passe nova; responde sempre igual, exista ou não o email
//    O link vem da própria Supabase (generateLink) e o email sai pelo mesmo Gmail.
// Se um dia houver domínio próprio no Resend, basta pôr RESEND_API_KEY e EMAIL_REMETENTE.
//
// Segredos (supabase secrets set ...):
//   AGENDA_CHAVE        a mesma chave guardada na Vault (agenda_chave)
//   GMAIL_USER          barbeariateixeira.oeiras@gmail.com
//   GMAIL_APP_PASSWORD  palavra-passe de aplicação do Gmail (16 letras)
//   RESEND_API_KEY      (opcional) usa o Resend em vez do Gmail
//   EMAIL_REMETENTE     (opcional, com Resend) ex.: marcacoes@barbeariateixeira.pt
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.10.1';
import { montarEmail, emailConta } from './emails.js';

const env = (k: string) => Deno.env.get(k) ?? '';

function chaveSecreta(): string {
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}');
    if (keys.default) return keys.default;
  } catch (_) { /* segue */ }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

type Email = { id: number | string; tipo: string; para: string; dados: Record<string, any> };
type Pronto = { assunto: string; html: string; texto: string; ics: string | null };

async function enviarResend(e: Email, m: Pronto, nome: string) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${nome} <${env('EMAIL_REMETENTE')}>`,
      to: [e.para],
      reply_to: e.dados?.negocio?.email || undefined,
      subject: m.assunto, html: m.html, text: m.texto,
      attachments: m.ics ? [{ filename: 'marcacao.ics', content: btoa(unescape(encodeURIComponent(m.ics))) }] : undefined,
      headers: { 'X-Entity-Ref-ID': `agenda-${e.id}` },
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

let gmail: any = null;
async function enviarGmail(e: Email, m: Pronto, nome: string) {
  gmail ??= nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,   // a Supabase bloqueia a 587; a 465 passa
    auth: { user: env('GMAIL_USER'), pass: env('GMAIL_APP_PASSWORD') },
  });
  await gmail.sendMail({
    from: { name: nome, address: env('GMAIL_USER') },
    to: e.para,
    subject: m.assunto, html: m.html, text: m.texto,
    icalEvent: m.ics ? { filename: 'marcacao.ics', method: m.ics.includes('METHOD:CANCEL') ? 'CANCEL' : 'PUBLISH', content: m.ics } : undefined,
    headers: { 'X-Entity-Ref-ID': `agenda-${e.id}` },
  });
}

const usarResend = () => !!(env('RESEND_API_KEY') && env('EMAIL_REMETENTE'));
const admin = () => createClient(env('SUPABASE_URL'), chaveSecreta(), { auth: { persistSession: false, autoRefreshToken: false } });

// ------------------------------------------------------------ contas da equipa (chamado pela app)
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: CORS });
const paraApp = (n: any) => `${String(n?.site_url || '').replace(/\/?$/, '/')}gestao/`;

// Link de entrada única da Supabase: convite para quem ainda não tem conta, recuperação para quem já tem.
async function gerarLink(sb: any, email: string, redirectTo: string, primeiro: 'invite' | 'recovery') {
  let ultimo: any = null;
  for (const type of primeiro === 'invite' ? ['invite', 'recovery'] : ['recovery', 'invite']) {
    const { data, error } = await sb.auth.admin.generateLink({ type, email, options: { redirectTo } });
    if (!error && data?.properties?.action_link) return data.properties.action_link as string;
    ultimo = error;
  }
  throw new Error(ultimo?.message || 'não consegui gerar o link de entrada');
}

async function enviarConta(sb: any, tipo: 'convite' | 'recuperar', d: any, link: string) {
  const m = emailConta(tipo, { ...d, link }) as Pronto;
  const e: Email = { id: `${tipo}-${Date.now()}`, tipo, para: d.email, dados: d };
  const nome = d?.negocio?.nome || 'Barbearia Teixeira';
  try {
    if (usarResend()) await enviarResend(e, m, nome); else await enviarGmail(e, m, nome);
    await sb.rpc('contas_registar', { p_tipo: tipo, p_para: d.email, p_nome: d.nome, p_ok: true });
    return { ok: true, erro: null };
  } catch (err) {
    const erro = String((err as Error)?.message ?? err);
    console.error('conta', tipo, erro);
    await sb.rpc('contas_registar', { p_tipo: tipo, p_para: d.email, p_nome: d.nome, p_ok: false, p_erro: erro });
    return { ok: false, erro };
  }
}

async function contas(req: Request, corpo: any) {
  const sb = admin();
  if (corpo.acao === 'convidar') {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u, error: eu } = await sb.auth.getUser(token);
    if (eu || !u?.user) return json({ erro: 'A sessão acabou. Entra outra vez na app.' }, 401);
    const { data: d, error } = await sb.rpc('contas_convite', { p_uid: u.user.id, p_equipa: corpo.equipa_id });
    if (error) return json({ erro: error.message, codigo: error.hint }, 400);
    let link: string;
    try { link = await gerarLink(sb, d.email, paraApp(d.negocio), 'invite'); }
    catch (err) { return json({ erro: `Não consegui criar o convite: ${(err as Error).message}` }, 500); }
    const r = await enviarConta(sb, 'convite', d, link);
    return json({ ok: true, para: d.email, enviado: r.ok, erro_envio: r.erro, link });
  }
  if (corpo.acao === 'recuperar') {
    const email = String(corpo.email || '').trim().toLowerCase();
    const tarefa = (async () => {
      if (!email || email.length > 254) return;
      const { data: d } = await sb.rpc('contas_recuperar', { p_email: email });
      if (!d) return;
      try { await enviarConta(sb, 'recuperar', d, await gerarLink(sb, d.email, paraApp(d.negocio), 'recovery')); }
      catch (err) { console.error('recuperar', String(err)); }
    })();
    // responde logo e sempre da mesma maneira: não se fica a saber se o email é da equipa
    try { (globalThis as any).EdgeRuntime.waitUntil(tarefa); } catch (_) { await tarefa; }
    return json({ ok: true });
  }
  return json({ erro: 'ação desconhecida' }, 400);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const corpo = await req.clone().json().catch(() => ({}));
  if (corpo?.acao) return contas(req, corpo);

  if (!env('AGENDA_CHAVE') || req.headers.get('x-agenda-chave') !== env('AGENDA_CHAVE')) {
    return new Response('sem acesso', { status: 401 });
  }
  const sb = admin();
  let enviados = 0, falhados = 0;

  for (let volta = 0; volta < 5; volta++) {
    const { data: lote, error } = await sb.rpc('emails_reclamar', { p_limite: 10 });
    if (error) return new Response(`erro a ler a fila: ${error.message}`, { status: 500 });
    if (!lote?.length) break;
    for (const e of lote as Email[]) {
      try {
        const m = montarEmail(e.tipo, e.dados) as Pronto;
        const nome = e.dados?.negocio?.nome || 'Barbearia Teixeira';
        if (usarResend()) await enviarResend(e, m, nome); else await enviarGmail(e, m, nome);
        await sb.rpc('emails_resultado', { p_id: e.id, p_ok: true });
        enviados++;
      } catch (err) {
        console.error('email', e.id, e.tipo, String(err));
        await sb.rpc('emails_resultado', { p_id: e.id, p_ok: false, p_erro: String((err as Error)?.message ?? err) });
        falhados++;
      }
    }
  }
  return Response.json({ enviados, falhados });
});
