// Função "agenda-emails" (Supabase Edge Functions).
// Acordada pelo relógio da base de dados (pg_cron + pg_net) sempre que há emails na fila.
// Tira os emails da fila, monta-os com emails.js e envia pelo Gmail da barbearia (porta 465).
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
import { montarEmail } from './emails.js';

const env = (k: string) => Deno.env.get(k) ?? '';

function chaveSecreta(): string {
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}');
    if (keys.default) return keys.default;
  } catch (_) { /* segue */ }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

type Email = { id: number; tipo: string; para: string; dados: Record<string, any> };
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

Deno.serve(async (req) => {
  if (!env('AGENDA_CHAVE') || req.headers.get('x-agenda-chave') !== env('AGENDA_CHAVE')) {
    return new Response('sem acesso', { status: 401 });
  }
  const sb = createClient(env('SUPABASE_URL'), chaveSecreta(), { auth: { persistSession: false } });
  const usarResend = !!(env('RESEND_API_KEY') && env('EMAIL_REMETENTE'));
  let enviados = 0, falhados = 0;

  for (let volta = 0; volta < 5; volta++) {
    const { data: lote, error } = await sb.rpc('emails_reclamar', { p_limite: 10 });
    if (error) return new Response(`erro a ler a fila: ${error.message}`, { status: 500 });
    if (!lote?.length) break;
    for (const e of lote as Email[]) {
      try {
        const m = montarEmail(e.tipo, e.dados) as Pronto;
        const nome = e.dados?.negocio?.nome || 'Barbearia Teixeira';
        if (usarResend) await enviarResend(e, m, nome); else await enviarGmail(e, m, nome);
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
