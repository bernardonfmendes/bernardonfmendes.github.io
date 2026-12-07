// Datas, horas, euros e texto seguro: partilhado pelo site, pela app e pelos emails.
// As datas são montadas à mão a partir das partes numéricas, para darem o mesmo em todo o lado.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Datas montadas à mão a partir das partes numéricas: o resultado é igual em todos os browsers e no servidor.
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA_EN = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export function partes(iso, tz = 'Europe/Lisbon') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { ano: +p.year, mes: +p.month, dia: +p.day, dow: SEMANA_EN[p.weekday], h: +p.hour % 24, m: +p.minute };
}
const dois = (n) => String(n).padStart(2, '0');
export const diaLongo = (iso, tz) => { const p = partes(iso, tz); return `${DIAS[p.dow]}, ${p.dia} de ${MESES[p.mes - 1]}`; };
export const diaCurto = (iso, tz) => { const p = partes(iso, tz); return `${DIAS_CURTOS[p.dow]} ${p.dia} ${MESES[p.mes - 1].slice(0, 3)}`; };
export const hora = (iso, tz) => { const p = partes(iso, tz); return `${p.h}h${dois(p.m)}`; };
export const euros = (c) => {
  const v = (c || 0) / 100;
  const [int, dec] = v.toFixed(2).split('.');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + (dec === '00' ? '' : ',' + dec) + '\u00a0€';
};
export const diaLocal = (iso, tz) => { const p = partes(iso, tz); return `${p.ano}-${dois(p.mes)}-${dois(p.dia)}`; };
export const primeiro = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'olá';

// "hoje", "amanhã" ou "sábado, 6 de dezembro"
export function quando(iso, tz, agora = new Date()) {
  const d = diaLocal(iso, tz), h = diaLocal(agora.toISOString(), tz);
  const amanha = diaLocal(new Date(agora.getTime() + 864e5).toISOString(), tz);
  return d === h ? 'hoje' : d === amanha ? 'amanhã' : diaLongo(iso, tz);
}


// +351912345678 → 912 345 678 (os de fora ficam como estão)
export const telBonito = (t) => {
  const m = /^\+351(\d{3})(\d{3})(\d{3})$/.exec(t || '');
  return m ? `${m[1]} ${m[2]} ${m[3]}` : (t || '');
};
// Para links de WhatsApp: só algarismos, com indicativo
export const telDigitos = (t) => String(t || '').replace(/\D/g, '');
