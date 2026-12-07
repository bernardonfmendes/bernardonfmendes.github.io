// Emails da agenda da Barbearia Teixeira.
// O mesmo ficheiro serve a função de envio (Supabase, Deno) e a app (pré-visualização).
// Sem dependências: só Intl para as datas.

import { esc, diaLongo, diaCurto, hora, euros, quando, primeiro, telBonito } from './datas.js';
export { esc, diaLongo, diaCurto, hora, euros, quando };

const AZUL = '#0A2131', AMARELO = '#FECC17', PAPEL = '#FAF8F2', CINZA = '#4A6275';

const fuso = (d) => d?.negocio?.fuso || 'Europe/Lisbon';

export function links(d) {
  const site = (d?.negocio?.site_url || '').replace(/\/?$/, '/');
  const n = d.negocio || {};
  const utc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const gerir = `${site}agenda/gerir/#${d.token}`;
  return {
    site,
    marcar: `${site}#marcar`,
    gerir,
    sair: `${site}agenda/gerir/#${d.token}-sair`,
    gestao: `${site}gestao/`,
    mapa: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${n.nome || ''}, ${n.morada || ''}`)}`,
    calendario: `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${d.servico} · ${n.nome || 'Barbearia'}`)}`
      + `&dates=${utc(d.inicio)}/${utc(d.fim)}&details=${encodeURIComponent(`Com ${d.equipa}. Para mudar ou cancelar: ${gerir}`)}`
      + `&location=${encodeURIComponent(n.morada || '')}`,
  };
}

// Convite de calendário (.ics). Ao cancelar, o mesmo UID apaga o evento.
export function ics(d, cancelar = false) {
  const n = d.negocio || {};
  const utc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const txt = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Barbearia Teixeira//Agenda//PT', 'CALSCALE:GREGORIAN',
    `METHOD:${cancelar ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT',
    `UID:${d.id}@agenda-barbearia-teixeira`,
    `DTSTAMP:${utc(new Date().toISOString())}`,
    `DTSTART:${utc(d.inicio)}`, `DTEND:${utc(d.fim)}`,
    `SUMMARY:${txt(`${d.servico} · ${n.nome || 'Barbearia'}`)}`,
    `LOCATION:${txt(n.morada)}`,
    `DESCRIPTION:${txt(`Com ${d.equipa}. Para mudar ou cancelar: ${links(d).gerir}`)}`,
    `STATUS:${cancelar ? 'CANCELLED' : 'CONFIRMED'}`,
    `SEQUENCE:${cancelar ? 2 : 1}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${txt(d.servico)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

// ---------------------------------------------------------------- peças
const botao = (href, texto, principal = true) =>
  `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 10px 0;padding:14px 22px;border-radius:4px;`
  + `font:600 16px/1 Arial,Helvetica,sans-serif;text-decoration:none;`
  + (principal ? `background:${AZUL};color:${AMARELO};border:2px solid ${AZUL}` : `background:#ffffff;color:${AZUL};border:2px solid #C9D3DB`)
  + `">${esc(texto)}</a>`;

function talao(d, { riscado = false, cabeca = 'A tua vez' } = {}) {
  const tz = fuso(d);
  const linhas = [
    ['Serviço', d.servico],
    ['Com', d.equipa],
    ['Dia', diaLongo(d.inicio, tz)],
    ['Hora', `${hora(d.inicio, tz)} (cerca de ${d.duracao_min}\u00a0min)`],
    ['Preço', euros(d.preco_cent) + ', paga-se na barbearia'],
  ];
  const estilo = riscado ? 'text-decoration:line-through;color:#7A8C99' : `color:${AZUL}`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPEL};border:2px dashed #9FB0BD;border-radius:6px">
<tr><td style="padding:16px 20px 6px;font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:${CINZA}">${esc(cabeca)}</td></tr>
${linhas.map(([k, v]) => `<tr><td style="padding:6px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="86" valign="top" style="font:14px/1.4 Arial,Helvetica,sans-serif;color:${CINZA}">${esc(k)}</td>
<td valign="top" style="font:600 16px/1.4 Arial,Helvetica,sans-serif;${estilo}">${esc(v)}</td></tr></table></td></tr>`).join('\n')}
<tr><td style="height:12px"></td></tr></table>`;
}

function pagina({ assunto, previa, titulo, intro, corpo = '', rodape = '', d }) {
  const n = d?.negocio || {};
  const L = d?.token ? links(d) : null;
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(assunto)}</title></head>
<body style="margin:0;padding:0;background:#E6ECF0;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(previa)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E6ECF0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden">
<tr><td style="background:${AZUL};padding:22px 28px 18px">
  <div style="font:700 11px/1 Arial,Helvetica,sans-serif;letter-spacing:.34em;color:${AMARELO}">BARBEARIA</div>
  <div style="font:900 32px/1 Impact,'Arial Narrow Bold','Arial Black',Arial,sans-serif;letter-spacing:.06em;color:${AMARELO};margin-top:5px">TEIXEIRA</div>
</td></tr>
<tr><td style="height:6px;line-height:6px;font-size:0;background:${AMARELO}">&nbsp;</td></tr>
<tr><td style="padding:28px 28px 6px;font:16px/1.55 Arial,Helvetica,sans-serif;color:${AZUL}">
  <h1 style="margin:0 0 12px;font:800 25px/1.2 Arial,Helvetica,sans-serif;color:${AZUL}">${esc(titulo)}</h1>
  <p style="margin:0 0 18px">${intro}</p>
</td></tr>
${corpo}
<tr><td style="padding:22px 28px;background:#F2F5F7;font:13px/1.55 Arial,Helvetica,sans-serif;color:${CINZA}">
  <b style="color:${AZUL}">${esc(n.nome || 'Barbearia Teixeira')}</b><br>
  ${esc(n.morada || '')}${L ? ` · <a href="${esc(L.mapa)}" style="color:${AZUL}">ver no mapa</a>` : ''}<br>
  ${n.telefone ? `Telefone ${esc(n.telefone)}` : ''}${n.email ? ` · ${esc(n.email)}` : ''}
  ${rodape ? `<p style="margin:14px 0 0">${rodape}</p>` : ''}
</td></tr>
</table></td></tr></table></body></html>`;
}

const linha = (html) => `<tr><td style="padding:6px 28px 6px;font:15px/1.55 Arial,Helvetica,sans-serif;color:${AZUL}">${html}</td></tr>`;

// ---------------------------------------------------------------- os emails
export function montarEmail(tipo, d, { agora = new Date() } = {}) {
  const tz = fuso(d);
  const n = d.negocio || {};
  const L = links(d);
  const quandoTxt = `${diaCurto(d.inicio, tz)}, ${hora(d.inicio, tz)}`;
  const limite = n.cancelar_ate_horas ?? 2;
  const ola = `Olá, ${esc(primeiro(d.nome))}.`;
  let e;

  switch (tipo) {
    case 'confirmacao':
      e = {
        assunto: `Está marcado: ${quandoTxt}, com ${primeiro(d.equipa)}`,
        previa: `${d.servico} ${quando(d.inicio, tz, agora)} às ${hora(d.inicio, tz)}. A cadeira fica à tua espera.`,
        titulo: 'A tua vez está guardada',
        intro: `${ola} Ficou marcado. Já não precisas de perguntar quem é o último.`,
        corpo: linha(talao(d)) + linha(`<div style="padding-top:14px">${botao(L.calendario, 'Pôr no calendário')}${botao(L.gerir, 'Mudar ou cancelar', false)}</div>`)
          + linha(`<p style="margin:4px 0 20px;color:${CINZA};font-size:14px">Podes mudar ou cancelar até ${limite}\u00a0h antes. Se te atrasares mais de 10 minutos, avisa: assim ninguém fica à espera.</p>`),
        ics: ics(d),
      };
      break;

    case 'alteracao':
      e = {
        assunto: `Marcação mudada: ${quandoTxt}, com ${primeiro(d.equipa)}`,
        previa: `A tua marcação passou para ${quando(d.inicio, tz, agora)} às ${hora(d.inicio, tz)}.`,
        titulo: 'A tua marcação mudou de hora',
        intro: `${ola} Esta é a hora que conta agora:`,
        corpo: linha(talao(d, { cabeca: 'A tua vez, nova hora' })) + linha(`<div style="padding-top:14px">${botao(L.calendario, 'Pôr no calendário')}${botao(L.gerir, 'Mudar ou cancelar', false)}</div>`)
          + linha(`<p style="margin:4px 0 20px;color:${CINZA};font-size:14px">Se não foste tu a mudar, responde a este email ou liga-nos.</p>`),
        ics: ics(d),
      };
      break;

    case 'cancelamento': {
      const pela = d.por === 'equipa' || d.cancelada_por === 'equipa';
      e = {
        assunto: `Marcação cancelada: ${quandoTxt}`,
        previa: pela ? 'Tivemos de cancelar a tua marcação. Pedimos desculpa.' : 'A tua marcação foi cancelada.',
        titulo: pela ? 'Tivemos de cancelar a tua marcação' : 'Marcação cancelada',
        intro: pela
          ? `${ola} Pedimos desculpa, mas não vamos conseguir receber-te a esta hora. Escolhe outra quando te der jeito, que guardamos a cadeira.`
          : `${ola} Cancelámos a tua marcação, como pediste. Quando quiseres voltar, é só escolher outra hora.`,
        corpo: linha(talao(d, { riscado: true, cabeca: 'Cancelada' })) + linha(`<div style="padding:14px 0 20px">${botao(L.marcar, 'Marcar outra hora')}</div>`),
        ics: ics(d, true),
      };
      break;
    }

    case 'lembrete': {
      const q = quando(d.inicio, tz, agora);
      e = {
        assunto: `${q === 'hoje' ? 'Hoje' : q === 'amanhã' ? 'Amanhã' : q[0].toUpperCase() + q.slice(1)} às ${hora(d.inicio, tz)} na Barbearia Teixeira`,
        previa: `${d.servico} com ${d.equipa}. Se já não der, muda ou cancela no link.`,
        titulo: `Até ${q === 'hoje' ? 'logo' : q === 'amanhã' ? 'amanhã' : diaLongo(d.inicio, tz)}, às ${hora(d.inicio, tz)}`,
        intro: `${ola} Só para lembrar a tua vez. Se já não der jeito, muda ou cancela no botão: assim a hora fica para outra pessoa.`,
        corpo: linha(talao(d)) + linha(`<div style="padding:14px 0 20px">${botao(L.mapa, 'Como chegar')}${botao(L.gerir, 'Mudar ou cancelar', false)}</div>`),
      };
      break;
    }

    case 'regresso':
      e = {
        assunto: 'Está na hora do próximo corte?',
        previa: `O último foi a ${diaLongo(d.inicio, tz)}, com ${primeiro(d.equipa)}. A cadeira está livre.`,
        titulo: 'Está na hora do próximo corte?',
        intro: `${ola} O teu último corte foi a ${esc(diaLongo(d.inicio, tz))}, com ${esc(primeiro(d.equipa))}. Pediste para te avisarmos quando estivesse na hora, e está.`,
        corpo: linha(`<div style="padding:6px 0 22px">${botao(L.marcar, 'Marcar a minha vez')}</div>`),
        rodape: `Recebes este aviso porque o pediste ao marcar. <a href="${esc(L.sair)}" style="color:${CINZA}">Não quero mais estes avisos</a>.`,
      };
      break;

    case 'avaliacao':
      e = {
        assunto: 'Como ficou o corte?',
        previa: 'Uma opinião na Google ajuda muito uma barbearia de bairro.',
        titulo: 'Obrigado pela visita',
        intro: `${ola} Esperamos que tenhas gostado do resultado. Se tiveres um minuto, uma opinião na Google ajuda muito quem procura barbearia em Oeiras.`,
        corpo: linha(`<div style="padding:6px 0 10px">${botao(n.avaliacao_link || L.site, 'Deixar uma opinião')}</div>`)
          + linha(`<p style="margin:4px 0 20px;color:${CINZA};font-size:14px">Alguma coisa não correu bem? Responde a este email: lemos todos.</p>`),
      };
      break;

    case 'aviso_equipa': {
      const acao = d.acao || 'nova';
      const t = { nova: 'Nova marcação online', alterada: 'Marcação mudada pelo cliente', cancelada: 'Cancelada pelo cliente' }[acao] || 'Marcação';
      const tel = d.telemovel ? `<a href="tel:${esc(d.telemovel)}" style="color:${AZUL}">${esc(telBonito(d.telemovel))}</a>` : '';
      e = {
        assunto: `${t}: ${d.nome}, ${quandoTxt} (${primeiro(d.equipa)})`,
        previa: `${d.servico} · ${d.nome} · ${d.telemovel || ''}`,
        titulo: t,
        intro: `<b>${esc(d.nome)}</b>${tel ? ` · ${tel}` : ''}${d.email ? ` · ${esc(d.email)}` : ''}`,
        corpo: linha(talao(d, { riscado: acao === 'cancelada', cabeca: acao === 'cancelada' ? 'Cancelada' : 'Marcação' }))
          + (d.notas ? linha(`<p style="margin:10px 0 0"><b>Notas do cliente:</b> ${esc(d.notas)}</p>`) : '')
          + linha(`<div style="padding:14px 0 20px">${botao(L.gestao, 'Abrir a agenda')}</div>`),
      };
      break;
    }

    default:
      throw new Error(`Tipo de email desconhecido: ${tipo}`);
  }

  const html = pagina({ ...e, d });
  const texto = [
    e.titulo, '', e.intro.replace(/<[^>]+>/g, ''), '',
    `${d.servico} com ${d.equipa}`, `${diaLongo(d.inicio, tz)}, ${hora(d.inicio, tz)} (${d.duracao_min} min) · ${euros(d.preco_cent)}`, '',
    tipo === 'regresso' || tipo === 'cancelamento' ? `Marcar: ${L.marcar}` : tipo === 'avaliacao' ? `Opinião: ${n.avaliacao_link || L.site}` : `Mudar ou cancelar: ${L.gerir}`,
    tipo === 'regresso' ? `Não quero mais estes avisos: ${L.sair}` : '',
    '', `${n.nome || ''} · ${n.morada || ''} · ${n.telefone || ''}`,
  ].join('\n').replace(/\n{3,}/g, '\n\n');
  return { assunto: e.assunto, html, texto, ics: e.ics || null };
}

// ---------------------------------------------------------------- contas da equipa
// Convite (o dono junta alguém à app) e palavra-passe nova. O link é de entrada única e caduca.
// d = { nome, de, link, negocio }
export function emailConta(tipo, d) {
  const n = d.negocio || {};
  const nomeLoja = n.nome || 'Barbearia Teixeira';
  const ola = `Olá, ${esc(primeiro(d.nome))}.`;
  const aviso = linha(`<p style="margin:4px 0 20px;color:${CINZA};font-size:14px">O link só funciona uma vez e caduca daqui a umas horas. `
    + 'Se já não funcionar, pede outro. Se não estavas à espera deste email, podes ignorá-lo.</p>');
  let e;
  if (tipo === 'convite') {
    e = {
      assunto: `${d.de ? primeiro(d.de) : nomeLoja} juntou-te à agenda da ${nomeLoja}`,
      previa: 'Cria a tua palavra-passe e entra na app da barbearia.',
      titulo: 'Bem-vindo à equipa',
      intro: `${ola} ${d.de ? `${esc(primeiro(d.de))} juntou-te` : 'Foste junto'} à agenda da ${esc(nomeLoja)}. `
        + 'Toca no botão, escolhe uma palavra-passe e ficas com a app pronta a usar.',
      corpo: linha(`<div style="padding:6px 0 10px">${botao(d.link, 'Criar palavra-passe e entrar')}</div>`)
        + linha(`<p style="margin:0 0 6px;font-size:14px">Depois, guarda a app no ecrã do telemóvel: no iPhone, partilhar → «Adicionar ao ecrã principal»; no Android, menu → «Instalar app».</p>`)
        + aviso,
    };
  } else if (tipo === 'recuperar') {
    e = {
      assunto: `Palavra-passe nova · ${nomeLoja}`,
      previa: 'Escolhe uma palavra-passe nova para a agenda.',
      titulo: 'Palavra-passe nova',
      intro: `${ola} Pediram uma palavra-passe nova para a tua conta na agenda da ${esc(nomeLoja)}. Toca no botão para a escolher.`,
      corpo: linha(`<div style="padding:6px 0 10px">${botao(d.link, 'Escolher palavra-passe')}</div>`) + aviso,
    };
  } else {
    throw new Error(`Tipo de email desconhecido: ${tipo}`);
  }
  const html = pagina({ ...e, d: { negocio: n } });
  const texto = [e.titulo, '', e.intro.replace(/<[^>]+>/g, ''), '', d.link, '',
    'O link só funciona uma vez e caduca daqui a umas horas.', '', `${nomeLoja} · ${n.morada || ''} · ${n.telefone || ''}`].join('\n');
  return { assunto: e.assunto, html, texto, ics: null };
}
