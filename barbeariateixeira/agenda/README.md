# Agenda própria da Barbearia Teixeira

Substitui a Buk: o cliente marca no site, a equipa gere tudo numa app no telemóvel.
Feito em dezembro de 2026. Enquanto `js/config.js` estiver vazio, tudo corre em **modo demonstração**
(base de dados dentro do browser, dados inventados, emails simulados).

## O que há

| Parte | Onde | O que faz |
|---|---|---|
| Marcação no site | `../index.html` + `js/marcar.js` | Serviço → barbeiro (ou tanto faz) → dia e hora → dados → talão. Lembra os dados do cliente neste telemóvel. |
| Mudar ou cancelar | `gerir/` + `js/gerir.js` | Página do link dos emails (`gerir/#TOKEN`). Mudar hora, cancelar, pôr no calendário, desligar o aviso de "próximo corte" (`#TOKEN-sair`). |
| App da equipa | `../gestao/` | Agenda do dia por barbeiro (e em lista), nova marcação, mudar, cobrar, faltas, bloquear horas, clientes com ficha e histórico, caixa do dia, relatórios, serviços e tempos, equipa e horários, regras, registo de emails. Instala-se no telemóvel (PWA). |
| Base de dados | `sql/` | Tabelas, regras e todas as funções. O site e a app só falam com funções (`publico_*`, `gestao_*`). |
| Emails | `js/emails.js` + `funcao/agenda-emails/` | Confirmação (com convite de calendário), mudança, cancelamento, lembrete, "está na hora do próximo corte", pedido de opinião na Google, aviso à barbearia. Saem pelo Gmail da barbearia. |

### Decisões que importam

- **Nunca há duas marcações sobrepostas no mesmo barbeiro**: regra na própria tabela (`sem_sobreposicao`), mais um trinco por dia. Testado com 12 pessoas a marcar a mesma hora ao mesmo tempo: só uma fica com ela.
- **Horas oferecidas**: de 15 em 15 min desde o início de cada turno, mais a hora logo a seguir a cada marcação (não ficam buracos). Mudável em Regras.
- **Permissões**: o dono vê e muda tudo; o barbeiro gere a agenda de todos, bloqueia só a sua e vê só os seus números. Ninguém de fora toca nas tabelas.
- **Proteções do site**: no máximo 3 marcações por fazer por telemóvel/email, 6 por hora por ligação, campo-isco para robôs, clientes bloqueáveis.
- **Caixa**: é um registo interno do que se cobrou. **Não é faturação certificada** — a fatura continua no programa da barbearia.
- **RGPD**: dados na UE (Supabase, Irlanda); "Apagar dados pessoais" na ficha do cliente; emails apagados ao fim de 6 meses; o aviso de "próximo corte" só vai a quem o pediu e tem link para sair.
- **Um negócio por projeto Supabase**, em nome do negócio. Para outra barbearia: novo projeto, mesmos ficheiros SQL, `05_dados_*.sql` próprio.

## Testes

Precisa de Postgres 16+ com `btree_gist` (ver `testes/correr.sh`):

    testes/correr.sh /tmp/pgdata      # regras, permissões, emails, relatórios, mudança de hora
    testes/concorrencia.sh /tmp/pgdata

Demonstração local: `demo/montar.sh` (copia a PGlite para `vendor/pglite/`, que não vai para o GitHub) e abrir o site com um servidor local.

## Próxima semana, com o Miguel (por esta ordem)

**1. Contas (10 min, o Miguel)**
- Gmail da barbearia: ligar a verificação em dois passos e criar uma **palavra-passe de aplicação** (Conta Google → Segurança → Palavras-passe de apps). Guardar as 16 letras.
- Criar conta na Supabase com o Gmail da barbearia → organização "Barbearia Teixeira" (plano Free) → projeto `agenda`, região **Europe (Ireland)**. Juntar o Bernardo à equipa como *Developer* (para não contar para o limite de projetos grátis dele).

**2. Base de dados** (SQL Editor; **não** correr nada de `sql/demo/`)
- O mais simples: `agenda/sql/juntar.sh > instalar.sql` e colar esse ficheiro inteiro no SQL Editor. Junta 01, 02, 03 e 05 numa só transação (se falhar, não fica nada a meio), recusa correr duas vezes e acaba com uma linha de resumo: 10 serviços, 2 na equipa, 20 períodos de horário, 0 tabelas abertas, "Instalado".
- Ou, à mão e por esta ordem: `01_esquema.sql`, `02_funcoes.sql`, `03_permissoes.sql`, `05_dados_teixeira.sql`. Confirmar: `select conname from pg_constraint where conname = 'sem_sobreposicao';` tem de devolver uma linha.
- **Projeto já instalado** (ex.: o da barbearia, instalado a 7 dez antes das permissões): `agenda/sql/juntar.sh --atualizar > atualizar.sql` e colar no SQL Editor. Corre 01, 02 e 03 numa só transação, mantém os dados e pode repetir-se; acaba com "Atualizado".

**3. Contas** (Authentication). O Miguel é o único dono e o único que junta pessoas à app.
- Desligar "Allow new users to sign up" (os convites continuam a funcionar).
- URL Configuration → Site URL e Redirect URLs: `https://bernardonfmendes.github.io/barbeariateixeira/gestao/`.
- Providers → Email → "Email OTP Expiration": `86400` (os links de convite e de palavra-passe nova duram 24 h em vez de 1 h).
- **Só a conta do Miguel** se cria aqui: Users → Add user → Create new user, com o email dele, uma palavra-passe provisória e "Auto Confirm User". Depois, no SQL Editor: `update equipa set email = '<email do Miguel>' where papel = 'dono';`. Na primeira entrada a conta fica ligada; a palavra-passe muda-se na app, em Mais.
- **Colaboradores**: o Miguel convida-os na app, em Mais → Equipa e horários → **+ Colaborador** (nome, email, horário, serviços e o que pode fazer) → **Guardar e convidar**. O Tomás já está na equipa: abre-se a ficha dele, põe-se o email e carrega-se em **Enviar convite**. O convite sai pelo Gmail da barbearia; se não chegar, a ficha mostra o link para mandar por WhatsApp.
- **Permissões** (ficha de cada pessoa): ver a agenda de todos, marcar para os outros, bloquear horas dos outros, ver contactos, editar e apagar clientes, cobrar, anular vendas de outros, ver a caixa toda, relatórios de todos, serviços, horários de todos, regras, emails. Atalhos: «Barbeiro» (o que o Tomás tinha), «Tudo menos a equipa», «Nada». A base de dados confirma cada permissão; esconder botões é só conforto.
- **Tirar acesso** (alguém que sai): na ficha, «Tirar acesso». Deixa de conseguir fazer o que quer que seja, mesmo com a app aberta; o nome fica na agenda e nos números.

**4. Função dos emails** (também faz os convites e as palavras-passe novas da equipa)
- Copiar `js/emails.js` e `js/datas.js` para `funcao/agenda-emails/` e publicar a função `agenda-emails` com `index.ts`, **sem verificação de JWT** (a função confere a chave do relógio e, nos convites, o token de quem chama: só o dono convida).
- Segredos da função: `AGENDA_CHAVE` (uma frase longa aleatória), `GMAIL_USER` (o Gmail da barbearia), `GMAIL_APP_PASSWORD`.
- A Supabase bloqueia as portas 25 e 587; o Gmail vai pela 465, que passa. Se o Gmail recusar, há alternativa pronta: `RESEND_API_KEY` + `EMAIL_REMETENTE` (precisa de domínio próprio).

**5. Relógio**
- Na Vault: `select vault.create_secret('https://<ref>.supabase.co/functions/v1/agenda-emails', 'agenda_url_emails');` e `select vault.create_secret('<a mesma AGENDA_CHAVE>', 'agenda_chave');`
- Correr `04_supabase.sql` (tempo real, relógio de minuto a minuto, limpeza noturna).

**6. Ligar o site e a app**: preencher `js/config.js` (URL do projeto e chave publicável). Sem isto, continua em demonstração.

**7. Rever com o Miguel na app** (Mais). Já vêm do Miguel (7 dez) e estão no `05_dados_teixeira.sql`: pausa das 13h30 às 15h (terça a sexta), marcar online até 30 min antes, mudar ou cancelar até 1 h antes, e um email para a barbearia por cada marcação online (vai para `barbeariateixeira.oeiras+marcacoes@gmail.com`). Falta confirmar: a pausa à segunda e o sábado (Google 10h–13h, Cylex 10h–16h), tempos e preços, link da Google para pedir opiniões (e ligar a opção).

**7b. Filtro no Gmail da barbearia (2 min)**: o Gmail não põe na caixa de entrada os emails que a conta manda a si própria; ficam só em «Enviados», sem notificação no telemóvel. Em Definições → Filtros → Criar filtro: «Para» `barbeariateixeira.oeiras+marcacoes@gmail.com` → «Nunca enviar para spam», «Marcar sempre como importante» e etiqueta «Marcações online». Se mesmo assim não aparecer na caixa de entrada, pôr em Mais → Regras o email pessoal do Miguel.

**8. Testar a sério**: marcar no site com o email do Bernardo (chega a confirmação? chega o aviso à barbearia, na caixa de entrada e com notificação no telemóvel do Miguel?), ver a marcação aparecer sozinha na app noutro telemóvel, mudar e cancelar pelo link, cobrar, ver a caixa e os relatórios.

**9. Trocar a Buk**
- Escolher o dia. Passar as marcações futuras da Buk para a app (Nova marcação, origem "Outro", sem enviar email).
- Na Buk: fechar a agenda a partir desse dia (para não haver marcações nos dois sítios).
- Trocar o link de marcações na bio do Instagram, no destaque "Marcações" e no Perfil da Empresa na Google para `https://bernardonfmendes.github.io/barbeariateixeira/#marcar`.

**10. Publicar** (só com autorização do Bernardo): `python3 ferramentas/otimizar.py barbeariateixeira`, rever, juntar o ramo `agenda-propria` ao `main`.

## Depois (ideias, por ordem de valor)

1. Domínio próprio (`barbeariateixeira.pt`, ~10–15 €/ano): site com nome a sério e emails de `marcacoes@…`.
2. Lista de espera: quando alguém cancela, avisar quem queria aquela hora.
3. Sinal por MB Way no Brasão Teixeira (60 min, 50 €), para não haver faltas.
4. Avisos no telemóvel da equipa (notificações da app) em vez de email.
5. Lembrete por SMS ou WhatsApp (custa por mensagem).
