# Agenda 2ª Vara — versão para hospedar você mesmo (Supabase + Vercel)

Esta versão do arquivo (`agenda_supabase.html`) usa o [Supabase](https://supabase.com) como
banco de dados, para que **qualquer pessoa com o link** possa acessar — sem precisar estar
logada na sua conta do Claude.

## Passo 1 — Criar o projeto no Supabase (gratuito)

1. Acesse https://supabase.com e crie uma conta (dá para usar login do Google/GitHub).
2. Clique em **New project**, escolha um nome (ex: `agenda-2vara`) e uma senha de banco
   (guarde essa senha em lugar seguro, mas você não vai precisar dela para o site).
3. Aguarde ~2 minutos enquanto o projeto é criado.

## Passo 2 — Criar as tabelas

1. No painel do projeto, vá em **SQL Editor** (ícone no menu lateral).
2. Clique em **New query**, cole o código abaixo e clique em **Run**:

```sql
create table contacts (
  id uuid primary key default gen_random_uuid(),
  name text default '',
  phones jsonb default '[]'::jsonb,
  emails jsonb default '[]'::jsonb,
  category text default '',
  created_at timestamptz default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  name text unique not null
);

-- Libera acesso público de leitura e escrita (qualquer pessoa com o link do site)
alter table contacts enable row level security;
alter table categories enable row level security;

create policy "public read contacts" on contacts for select using (true);
create policy "public write contacts" on contacts for insert with check (true);
create policy "public update contacts" on contacts for update using (true);
create policy "public delete contacts" on contacts for delete using (true);

create policy "public read categories" on categories for select using (true);
create policy "public write categories" on categories for insert with check (true);
create policy "public update categories" on categories for update using (true);
create policy "public delete categories" on categories for delete using (true);

-- Ativa atualização em tempo real (para todo mundo ver as mudanças na hora)
alter publication supabase_realtime add table contacts;
alter publication supabase_realtime add table categories;
```

> ⚠️ **Atenção de segurança:** essas políticas deixam o banco **totalmente aberto** — qualquer
> pessoa que descobrir a URL do seu projeto Supabase (não só o link do site) pode ler, criar,
> editar e apagar contatos, mesmo sem abrir o site. Isso vale até você fazer o
> **Passo 2.6 (acesso só por convite)**, que fecha o banco para quem não estiver logado.

## Passo 2.0.1 — Agenda: horário de atendimento e plantão

O cadastro de contato tem os campos **Horário de atendimento**, **Tem plantão** e **Telefone do plantão**.
Para eles serem gravados, rode uma vez no SQL Editor o arquivo
[`sql/agenda_atendimento.sql`](sql/agenda_atendimento.sql) (copie pelo botão **Raw** do GitHub). Ele só
acrescenta três colunas na tabela `contacts`; nada é apagado. Enquanto ele não rodar, o contato é salvo
normalmente, sem esses três campos, e aparece um aviso.

Os telefones ganham a máscara sozinhos enquanto você digita: com 10 dígitos vira fixo, **(65) 3333-3333**,
e com 11 dígitos (começando com 9 depois do DDD) vira celular, **(65) 99999-9999**. O rótulo da linha
acompanha (**Fixo** ou **Celular**); se você escolher **Fax** ou **Outro**, ele não muda. Números que começam
com 0 (0800, 0300) ficam como foram digitados. Contatos antigos com rótulo **Casa** ou **Trabalho** continuam
com ele até você trocar.

## Passo 2.1 — Tabela de Audiências (portal)

O site agora é um **portal** com menu lateral: **Agenda** (contatos) e **Audiências**.
Para a seção de Audiências funcionar, rode também este SQL no **SQL Editor** do Supabase
(só precisa rodar uma vez):

```sql
create table audiencias (
  id uuid primary key default gen_random_uuid(),
  processo text not null default '',
  data_hora timestamptz not null,
  tipo text default '',
  status text not null default 'A cumprir',   -- A cumprir, Intimações feitas, Pronto para audiência, Redesignada, Cancelada
  observacoes text default '',
  conferida_em timestamptz,                  -- data/hora em que foi marcada como conferida
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index audiencias_data_hora_idx on audiencias (data_hora);

alter table audiencias enable row level security;

create policy "public read audiencias" on audiencias for select using (true);
create policy "public write audiencias" on audiencias for insert with check (true);
create policy "public update audiencias" on audiencias for update using (true);
create policy "public delete audiencias" on audiencias for delete using (true);

alter publication supabase_realtime add table audiencias;
```

> ⚠️ Assim como os contatos, essas políticas deixam as audiências **abertas para qualquer
> pessoa** que tenha a URL do Supabase. Como a pauta traz números de processo, faça o
> **Passo 2.6** (acesso só por convite).

Se a tabela ainda não existir, a tela de Audiências mostra um aviso pedindo para rodar este SQL.

Para mudar a lista de status, edite `STATUSES` no `public/legado.html` (o primeiro da lista é o padrão de uma audiência nova).

## Passo 2.1.2 — Atribuir audiências a alguém da Organização

Para o gestor atribuir audiências à equipe ao cadastrar (uma ou várias de uma vez), rode no SQL Editor, **depois** do
`sql/organizacao.sql`, o arquivo [`sql/audiencias_tarefas.sql`](sql/audiencias_tarefas.sql). Ele cria a função e duas
colunas em `audiencias` (`responsavel_id`, `tarefa_id`).

No site (`/novo/audiencias`): entre antes como gestor em **Organização** (a senha fica guardada na aba). No cadastro
aparece **"Atribuir a"**; ao cadastrar, cria-se uma tarefa com o processo no Quadro da pessoa e o cartão da audiência
mostra "Com: nome". Em **"Várias de uma vez"** cole uma audiência por linha (nº do processo e, se quiser, hora, data e
observação); repetidas (mesmo processo no mesmo dia ou com o mesmo tipo) ficam de fora, a menos que marque "cadastrar
mesmo assim".

## Passo 2.1.3 — Intimações da audiência (quem intimar)

Para cada audiência ter a lista de quem precisa ser intimado, rode uma vez no SQL Editor o arquivo
[`sql/audiencias_intimacoes.sql`](sql/audiencias_intimacoes.sql). Ele só acrescenta a coluna `intimacoes` na tabela
`audiencias`; nada é apagado. Enquanto ele não rodar, a tela avisa ao tentar salvar.

No site, tanto na tela de Audiências do endereço principal (`#audiencias`) quanto em `/novo/audiencias`
(as duas usam a mesma lista), cada cartão ganha o botão **"+ Quem intimar"** (depois, **"3/5 intimados"** com
quadradinhos coloridos). Clique para abrir a lista:

- **Adicionar**: nome e papel (autor, réu, testemunha do autor/réu/juízo, perito, informante…). Pode colar vários
  nomes de uma vez, um por linha (a numeração "1.", "2)" do rol é tirada).
- **✓ intimado** e **✗ não intimado**: grava o dia em que foi marcado. Clicar de novo desmarca. No ✗, escolha o
  motivo (não localizada, mudou-se…); o cartão fica com a borda vermelha.
- **Meio**: mandado, AR, DJEN (advogado), WhatsApp, e-mail, carta precatória, em secretaria.
- **Dispensar**: para quem não precisa mais ser intimado (ex.: testemunha desistida). Não conta no total.
- Quando todos estão intimados, aparece o botão para mudar o status para **"Intimações feitas"** (não muda sozinho).
- Filtro **Intimações**: "Com intimação pendente" e "Com intimação frustrada". A busca também acha pelo nome da pessoa,
  e a pauta impressa traz a lista com ✓ / ✗ / ☐.

## Organização: editar anotações e formatar o texto

Para editar uma anotação já feita na tarefa do Quadro, rode no SQL Editor, depois do `sql/organizacao.sql`, o arquivo
[`sql/organizacao_anotacoes.sql`](sql/organizacao_anotacoes.sql) (cria a função `org_editar_anotacao`; o `organizacao.sql`
atualizado também já a inclui).

Nas anotações: **B** (negrito, Ctrl+B), *I* (itálico, Ctrl+I) e **A** com fundo amarelo (marcador). O texto é guardado
com marcas simples (`**negrito**`, `*itálico*`, `==marcado==`) e aparece formatado depois de registrado. Para editar,
use o lápis ao lado da anotação (Ctrl+Enter salva, Esc cancela).

## Organização: procurar tarefa (gestor)

Na tela do gestor, o botão **Procurar tarefa** (no alto da Organização) acha qualquer tarefa do quadro do gestor ou
mandada para a equipe: em aberto, concluída ou **arquivada**, de qualquer data. Busque pelo título, pelo nome da
pessoa ou pelo nº do processo (só os números, com ou sem pontos e traço); acentos não importam. Cada resultado mostra
com quem está, a situação (com as datas de conclusão e de arquivamento), a conclusão e as anotações; as que ainda
estão em aberto têm o botão para abrir direto no quadro. As tarefas particulares de cada pessoa (as que ela mesma
criou) não aparecem.

Para funcionar, rode de novo no SQL Editor o arquivo [`sql/organizacao.sql`](sql/organizacao.sql) inteiro (cria a
função `org_buscar_tarefas`; nada é apagado).

## Organização: relatório de produtividade por pessoa

Na aba **Tarefas da equipe** (só o gestor), dentro do **Painel da equipe**, a seção **Relatório de produtividade** fica na sanfona, logo abaixo de **Desempenho** (clique no título para abrir). Para ele funcionar, rode
uma vez no SQL Editor, depois do `sql/organizacao.sql`, o arquivo [`sql/organizacao_relatorio.sql`](sql/organizacao_relatorio.sql)
(cria a função `org_relatorio`; o `organizacao.sql` atualizado também já a inclui).

Escolha o período (atalhos **Este mês**, **Mês passado**, **Últimos 30 dias**, **Este ano** ou as datas **De** e **Até**,
até um ano) e, se quiser, uma pessoa, e clique em **Gerar relatório**. Para cada pessoa aparecem: tarefas concluídas
no período (inclusive as já arquivadas), quantas foram no prazo, quantas com atraso, o tempo médio da criação até a
conclusão, as devolvidas na conferência, a soma do tempo informado ao concluir, as recebidas no período e o que está
em aberto hoje. Marque **Listar as tarefas de cada pessoa** para ver tarefa por tarefa. Os botões embaixo imprimem
(ou salvam em PDF) e baixam duas planilhas (resumo e tarefas), que abrem direto no Excel.

## Passo 2.1.1 — Tipos de audiência (lista própria)

Para cadastrar novos tipos de audiência pelo site, rode no SQL Editor o arquivo
[`sql/audiencias_tipos.sql`](sql/audiencias_tipos.sql) (copie pelo botão **Raw** do GitHub). Ele cria a lista
com os tipos atuais e os que já estiverem gravados nas audiências. Depois, numa query separada:

```sql
alter publication supabase_realtime add table audiencias_tipos;
```

No site: no cadastro, escolha **"+ Cadastrar novo tipo…"** na lista de tipos; no filtro "Tipo", o botão
**"⚙ tipos"** abre a janela para cadastrar, renomear (atualiza as audiências) ou excluir tipos.

## Passo 2.2 — Coluna "conferida" (para quem já criou a tabela antes)

Se a tabela `audiencias` foi criada antes da opção **Conferir**, rode também:

```sql
alter table audiencias add column if not exists conferida_em timestamptz;
```

## Passo 2.3 — Organização (tarefas, mural, quadro, lembretes, rotinas e equipe) com senha

A seção **Organização** fica protegida por uma senha de 6 números. Quem confere a senha é o
próprio Supabase: sem ela, o banco não entrega nem grava nada da Organização, mesmo para quem
tem o endereço do projeto. A senha fica guardada criptografada e **não aparece no código do site**.

1. Abra o arquivo [`sql/organizacao.sql`](sql/organizacao.sql) no GitHub, clique em **Raw** e copie
   tudo (Ctrl+A, Ctrl+C). Não copie de visualizadores que formatam o texto: eles podem apagar os
   símbolos `$$` e o SQL dá erro. Para conferir, o texto colado deve ter `as $$` 39 vezes.
2. No Supabase, vá em **SQL Editor → New query** e cole.
3. Procure a linha marcada com `<<< SENHA` e troque `000000` pela senha de 6 números.
4. Clique em **Run**. Deve aparecer "Success".
   - Se o Supabase perguntar sobre RLS, escolha **"Run without RLS"**. O próprio arquivo já liga o RLS em todas as tabelas `org_*`.
   - A opção "Run and enable RLS" dá o erro `relation "cfg" does not exist`.

**Atualizar** (quando o arquivo ganhar novidades, como as abas Quadro, Lembretes e Rotinas, ou as etiquetas e colunas do Quadro):
rode o arquivo inteiro de novo do mesmo jeito. Nada é apagado e a senha atual continua valendo;
não precisa mexer na linha `<<< SENHA`.

Detalhes:
- Após **5 tentativas erradas**, a Organização fica bloqueada por **5 minutos**.
- Depois de digitar a senha, o navegador lembra dela até a aba ser fechada. O botão **Trancar** pede a senha de novo.
- O site abre direto na **Organização** quando o endereço não indica outra seção (um link com `#agenda`, por exemplo, continua abrindo a Agenda).
- Quem é da equipe entra direto na aba **Quadro**, ao clicar no nome ou ao recarregar a página. O gestor volta para a última aba que usou.
- Com o `sql/organizacao.sql` atualizado, a tela se atualiza sozinha a cada minuto quando alguém altera algo (veja **Atualização automática** mais abaixo). Sem ele, recarregue a página.

Na lista de **Tarefas** (aba Tarefas e mural):
- **Mudar a ordem:** arraste a tarefa pela alça de pontinhos, à direita, para cima ou para baixo dentro do mesmo grupo (Atrasadas, Hoje, Próximas, Sem prazo). Uma linha azul mostra onde ela vai entrar. Pelo teclado: clique na alça e use as setas ↑ ↓.
  - A ordem da lista é separada da ordem dos cartões no Quadro: mexer numa não muda a outra.
  - Para levar uma tarefa para outro grupo, mude o prazo.
  - Tarefas novas entram no fim do grupo, depois das que já foram arrumadas. Precisa do `sql/organizacao.sql` atualizado.

No **Mural**:
- Cada nota pode ter um **título** (opcional), que aparece em negrito. Escreva no campo "Título" antes de colar a nota, ou passe o mouse na nota e clique em "Título" para pôr, mudar ou apagar depois. Precisa do `sql/organizacao.sql` atualizado.

No **Quadro**:
- **Nova tarefa:** clique em **+ Adicionar tarefa** no fim da coluna (todas, menos Feito). Digite o título e aperte Enter; o campo continua aberto para a próxima.
  - Esc fecha o campo.
  - Se houver modelos, dá para escolher um ali mesmo.
- O **lápis** (editar) e o ícone de **arquivar** ficam no canto superior direito de cada cartão.
  - Arquivar funciona em qualquer coluna e mostra "Desfazer" por alguns segundos.
- Arraste o cartão para outra coluna. No celular, use os botões ← →.
- **Mudar a coluna de lugar:** arraste pela alça de pontinhos que aparece à esquerda do nome das colunas do meio. Uma faixa azul mostra onde ela vai ficar. A fazer e Feito ficam sempre no começo e no fim. Também dá pelas setas ← → do botão **Colunas**.
- **Ordem dentro da coluna:** arraste o cartão para cima ou para baixo. Uma linha azul mostra onde ele vai entrar. No celular, use os botões ↑ ↓.
  - A ordem fica salva para todos.
  - Enquanto ninguém mexe na ordem de uma coluna, ela segue por prazo.
  - Cartões novos, ou que chegam pelos botões ← →, entram no fim da coluna.
  - A coluna Feito continua mostrando as mais recentes primeiro.
- Clique no cartão para abrir a janela da tarefa: título, etapa, prazo, prioridade, responsável e processo.
- Filtros no topo: texto ou nº do processo, responsável, Atrasadas, Vence hoje, Próximos 7 dias, Urgentes e Paradas.
- Selos de prazo: vermelho (atrasada), laranja (vence hoje) e amarelo (vence em até 2 dias úteis).
- Cartão sem mudança há 7 dias ou mais fica esmaecido, com "Parada há X dias".
- Mais de 8 tarefas em Fazendo deixa a coluna vermelha. Os números ficam em `ORG_LIMITE_FAZENDO` e `ORG_DIAS_PARADO`, no `public/legado.html`.
- **Etiquetas:** o botão **Etiquetas** cria, renomeia, troca a cor e exclui etiquetas. Elas são marcadas na janela da tarefa e podem ser usadas no filtro.
- **Colunas:** o botão **Colunas** cria colunas com qualquer nome, renomeia e muda a ordem com ← →. Também dá para renomear com **dois cliques no nome da coluna**.
  - A primeira coluna (A fazer) e a última (Feito) são fixas: não mudam de lugar nem de nome.
  - Feito continua marcando a tarefa como feita.
  - Excluir uma coluna devolve as tarefas dela para a primeira.
- **Checklist e anotações** ficam na janela da tarefa e são salvos na hora, sem precisar clicar em Salvar.
  - O cartão mostra o progresso do checklist (ex.: 2/5) e quantas anotações tem.
  - Cada anotação fica registrada com data e hora.
  - Para anotar, basta escrever e apertar **Enter** (Shift+Enter pula linha). Se clicar em **Salvar** com uma
    anotação ou um item de checklist escritos e ainda não adicionados, eles são salvos junto com a tarefa.
- **Arquivar concluídas:** o botão "Arquivar" na coluna Feito tira todas as tarefas concluídas do quadro de uma vez.
  - Elas ficam no **Histórico**, onde dá para buscar, abrir ou devolver ao quadro.
- **Modelos:** abra uma tarefa já preenchida (etiquetas, checklist, responsável, prioridade) e clique em **Salvar como modelo**.
  - Para usar, abra **+ Adicionar tarefa**, escolha o modelo e clique em Adicionar. A tarefa nasce preenchida e já abre para completar processo e prazo.
  - O botão **Modelos** renomeia ou exclui.
- **Calendário:** o botão Quadro / Calendário mostra as tarefas pelo prazo, mês a mês.
  - Os filtros também valem no calendário.
  - No celular, vira uma lista por dia.
- **Mesmo processo:** se a tarefa tem nº de processo com perícia ou audiência cadastrada, o cartão mostra "Perícia" e/ou "Audiência".
  - A janela da tarefa lista as datas, e "Ver" leva direto para a perícia ou audiência.
- Etiquetas, colunas, ordem dos cartões, checklist, anotações, arquivo e modelos precisam do `sql/organizacao.sql` atualizado: rode o arquivo inteiro de novo (veja **Atualizar** acima). Sem isso, o Quadro funciona com as 3 colunas de sempre, sem etiquetas e em ordem de prazo.

**Telas da equipe** (precisa do `sql/organizacao.sql` atualizado: rode o arquivo inteiro de novo):
- **Cadastrar pessoas:** na Organização do gestor, clique em **Pessoas** e digite o nome. Cada pessoa ganha a própria tela, com quadro, mural e lembretes. As colunas, etiquetas e modelos são só dela.
- **Como a pessoa entra:** na tela de senha da Organização aparece "É da equipe? Entre na sua tela" com os nomes. Ela clica no nome e entra, **sem senha**.
  - O navegador lembra da pessoa até ela clicar em **Sair**.
  - Rotinas e a aba da equipe não aparecem para ela.
- **Atenção:** como não há senha, qualquer pessoa com o link do site pode escolher um nome e abrir a tela dessa pessoa. A tela do gestor continua protegida pela senha.
- **Desativar** tira o nome da lista de entrada sem apagar nada. **Excluir** apaga a tela inteira da pessoa: quadro, mural, lembretes, etiquetas, colunas e modelos.
- **Ver a tela de alguém:** no alto da Organização do gestor, escolha "Tela de …". Uma faixa amarela avisa de quem é a tela aberta. O que o gestor mudar ali aparece para a pessoa.
- **Aba Tarefas da equipe** (só para o gestor):
  - **Mandar tarefa:** escreva como numa mensagem, separando por vírgula. Exemplo: `Fazer intimação, 0001226-43.2017.8.11.0008, urgente, Ana, amanhã`.
    - O site reconhece o nº do processo (20 números), a prioridade (baixa, normal, alta, urgente), o nome da pessoa e o prazo (hoje, amanhã, um dia da semana ou uma data como 15/10).
    - O resto vira o título. Confira na linha de prévia e ajuste Para, Prazo e Prioridade se precisar.
    - A tarefa entra na primeira coluna da pessoa, com o selo "Do gestor".
    - **Várias de uma vez** (botão no alto de "Mandar tarefa"; precisa do `sql/organizacao.sql` atualizado):
      - Escreva **uma tarefa por linha**, do mesmo jeito de sempre (tarefa, processo, prioridade, pessoa, prazo, "a partir de…"). Dá para colar uma coluna só de números de processo: cada número vira uma tarefa com o **Título para linhas só com o número**.
      - **Distribuir:** tudo para uma pessoa (escolha em Para), dividir igual (um para cada, em rodízio) ou pela carga (cada tarefa vai para quem está com menos em aberto). Em "Entre quem", marque quem participa. A linha que já cita um nome vai para essa pessoa.
      - Prazo, Aparece para a pessoa em, Prioridade, Modelo de texto e Passo a passo valem para as linhas que não disserem outra coisa.
      - A **prévia** mostra cada linha, para quem vai (dá para trocar ali mesmo) e os avisos: processo já com alguém (amarelo, a linha entra) e processo repetido na própria lista ou linha sem tarefa (vermelho, fica de fora).
      - **Enviar** grava todas numa operação só: ou entram todas, ou nenhuma. No máximo 100 por vez.
    - **Tarefa agendada:** preencha **Aparece para a pessoa em** (ou escreva na mensagem "a partir de 29/10", "aparece em 29/10" ou "agendar para 29/10"). A tarefa só aparece na tela da pessoa a partir desse dia, e o prazo continua separado.
      - Até lá ela fica no filtro **Agendadas** da tabela, com o selo "Aparece para a pessoa em…", e fica fora da carga, dos prazos e das paradas do painel (que mostra quantas cada pessoa tem agendadas).
      - Para mudar ou tirar a data, clique na linha, em **Editar**, e mude **Aparece para a pessoa em**. Vazio ou hoje: a pessoa já vê.
      - Quando o gestor abre a tela da pessoa, as agendadas aparecem no quadro dela com o selo "Aparece em…"; a pessoa não as vê.
      - "Hoje" segue o horário de Cuiabá. Lembre que a tela da pessoa não tem senha: "não aparece" quer dizer que não aparece na tela dela.
      - Precisa do `sql/organizacao.sql` atualizado; sem ele o campo não aparece.
    - **Processo repetido:** se o nº do processo já estiver numa tarefa não concluída de alguém (inclusive no quadro do próprio gestor), aparece um aviso amarelo dizendo com quem está, em que coluna e qual o prazo. Clique em **Mandar mesmo assim** para enviar ou em **Cancelar** para desistir. Tarefas concluídas ou arquivadas não contam. Precisa do `sql/organizacao.sql` atualizado; sem ele, a tarefa é enviada sem o aviso.
    - **O mesmo aviso para a equipe:** quem cria uma tarefa no próprio quadro com nº de processo (ou troca o processo
      de uma tarefa) também é avisado se o processo já está com alguém: nome da pessoa, tarefa, coluna e prazo.
      Clique em **Salvar mesmo assim** ou **Cancelar**. Para funcionar, rode de novo o `sql/organizacao.sql` inteiro.
    - **Comemoração ao concluir:** quando alguém da equipe conclui uma tarefa no próprio quadro, saem confetes,
      toca um "plim" e aparece um recado ("Mandou bem! 3 tarefas feitas hoje"). A cada 10 tarefas concluídas no dia
      (10, 20, 30...), entra um banner grande de parabéns com o nome da pessoa e uma fanfarra. O som segue o botão
      **Som** da Organização. Quem usa "reduzir movimento" no computador não vê os confetes. O gestor não vê a animação.
    - **Tarefa do gestor não pode ser excluída pela equipe:** quem recebe uma tarefa do gestor não vê o botão Excluir
      nela, nem consegue arquivá-la antes de concluir. Só o gestor exclui. O banco também bloqueia (precisa do
      `sql/organizacao.sql` atualizado).
      No **+ Adicionar tarefa** do Quadro, basta escrever o número junto com o texto (ex.: "0001234-56.2026.8.11.0001
      juntar AR"): o número vai sozinho para o campo de processo da tarefa.
  - **Modelo de texto e passo a passo (opcionais):** ao mandar a tarefa, escolha o modelo de texto que a pessoa deve usar e/ou um passo a passo.
    - Com modelo de texto, o cartão da pessoa ganha o botão **Modelo**, que abre a aba Modelos de texto com o modelo escolhido e o nº do processo já preenchido. Na janela da tarefa dá para trocar ou tirar o modelo.
    - O passo a passo vem dos modelos de cartão do quadro do gestor (botão **Modelos**): a tarefa chega com o checklist do modelo.
  - **Painel da equipe** (entre "Mandar tarefa" e a tabela; precisa do `sql/organizacao.sql` atualizado, sem ele o painel não aparece):
    - Conta **todas** as tarefas do quadro de cada pessoa, inclusive as que ela mesma criou. A tabela abaixo continua mostrando só as que o gestor mandou.
    - Ficam sempre à vista os números do topo e a carga por pessoa. **Atenção**, **Paradas**, **Prazos dos próximos 7 dias** e **Desempenho** abrem e fecham ao clicar (sanfona), e cada linha mostra um resumo mesmo fechada. **Recolher** deixa só os números. O que fica aberto é lembrado neste navegador.
    - **Números do topo:** em aberto, atrasadas, vencem hoje, esperando conferência e concluídas no período. Clicar em "em aberto", "atrasadas" ou "esperando conferência" aplica o mesmo filtro na tabela.
    - **Carga por pessoa:** barra com A fazer, Em andamento (só a coluna Fazendo; as colunas que cada pessoa cria não entram na carga) e Para conferir, mais atrasadas, urgentes, próximo prazo e **feitas hoje** (concluídas hoje, no horário de Cuiabá, contando também as já arquivadas). Marca "sobrecarregada" quem tem 1,5 vez a média da equipe (e pelo menos 3 a mais) e "livre" quem não tem nada em aberto. Clicar na pessoa filtra a tabela.
    - **Dias anteriores:** em "Feitas em", acima da carga, use ‹ e › ou escolha uma data para ver quantas tarefas cada
      pessoa concluiu naquele dia. A seção **Concluídas** lista as tarefas do dia, por pessoa, com o horário, o processo
      e se foi depois do prazo. **Hoje** volta para o dia atual. Precisa do `sql/organizacao.sql` atualizado.
    - **Atenção:** quem tem tarefa atrasada, quem está acima da média, quantas esperam conferência e quem está com menos tarefas.
    - **Paradas:** tarefas em aberto sem nenhuma mudança há 7 dias ou mais (até 15).
    - **Prazos dos próximos 7 dias:** quantas tarefas vencem em cada dia, por pessoa.
    - **Desempenho** (7 ou 30 dias): concluídas, % entregue no prazo (entre as que tinham prazo), tempo médio entre criar e concluir, devolvidas na conferência e as concluídas de cada uma das últimas 8 semanas.
    - Na lista **Para**, ao lado de cada nome, aparece quantas tarefas a pessoa tem em A fazer e quantas atrasadas.
    - "Hoje" segue o horário de Cuiabá.
  - **Marcar várias na tabela** (precisa do `sql/organizacao.sql` atualizado): cada tarefa em aberto tem uma caixinha; a do cabeçalho marca todas as em aberto que estão à vista. Com alguma marcada, aparece a barra embaixo:
    - **Passar para [pessoa]:** a tarefa sai do quadro de quem estava e entra em **A fazer** da outra pessoa. As etiquetas saem (cada tela tem as suas); checklist, anotações, prazo e agendamento continuam. Se estava em conferência, a conferência é cancelada (a barra avisa antes e fica registrado no histórico).
    - **Trocar a pessoa de uma tarefa só:** clique na tarefa na lista "Tarefas da equipe", depois em **Editar**, e escolha
      outra pessoa no campo **Pessoa**. Ao salvar, a tarefa passa para o "A fazer" dela, do mesmo jeito que o "Passar para".
    - **Prazo** e/ou **Prioridade** + **Aplicar:** muda todas as marcadas.
    - **Excluir:** clique duas vezes para confirmar.
    - As ações valem só para as marcadas que estão à vista: se a busca ou um filtro esconder uma tarefa marcada, ela é desmarcada.
  - **Editar e excluir:** clique na linha da tarefa e use **Editar** (título, prazo, prioridade, processo e modelo de texto) ou **Excluir**, sem precisar abrir o quadro da pessoa.
  - **Tabela:** mostra tarefa, responsável, prazo, prioridade e situação (o nome da coluna em que a tarefa está no quadro da pessoa, ou "Concluída").
    - Filtros: por pessoa, Em aberto, Atrasadas, Pedem ação do gestor, Concluídas e Todas.
    - **Buscar:** o campo ao lado do filtro de pessoa procura no título, no nome da pessoa e no nº do processo (com ou sem pontos). Vale junto com os filtros.
    - A tabela mostra 100 linhas por vez (botão **Mostrar mais**). Os totais do topo e os filtros valem para todas.
    - A lista é buscada quando a aba é aberta. Vêm as tarefas em aberto e as concluídas nos últimos 30 dias; em **Concluídas** ou **Todas**, o botão "Mostrar também as concluídas há mais de 30 dias" busca as antigas. Nada é apagado.
    - Clique na linha para ver os detalhes e o fechamento. "Abrir no quadro" leva para a tela da pessoa com a tarefa aberta.
- **Mandar uma tarefa que já está no quadro do gestor:** abra a tarefa, escolha a pessoa em "Mandar para a tela de" e clique em Salvar. A tarefa sai do quadro do gestor e vai para a primeira coluna da pessoa (as etiquetas ficam para trás).
- **Fechamento:** quando a pessoa move para a última coluna (Feito) uma tarefa que veio do gestor, abre a janela **Concluir tarefa**. Ela responde:
  - quanto tempo levou;
  - se concluiu conforme o pedido (sim, parcialmente ou não);
  - se teve dificuldade, e qual;
  - se precisa de ação do gestor.
  - As respostas aparecem para o gestor no detalhe da tarefa e na janela da tarefa. As tarefas que a própria pessoa cria vão para Feito sem perguntas.
- **Conferência:** qualquer tarefa da tela de uma pessoa pode ir para o gestor conferir.
  - A pessoa clica no ícone de prancheta do cartão (ou em **Enviar para conferência**, na janela da tarefa) e pode deixar um recado.
  - Enquanto espera, a tarefa fica parada na coluna em que está, com o selo "Em conferência". A pessoa pode **Cancelar envio** na janela da tarefa.
  - O gestor vê o número de tarefas para conferir na aba **Tarefas da equipe** e no menu. O filtro **Para conferir** lista essas tarefas.
  - Na própria linha da tabela (sem abrir a tarefa) aparecem os botões **Aprovar** e **Devolver**, e o recado de quem enviou, em itálico. Aprovar é na hora; Devolver abre a janelinha do motivo.
  - No detalhe da tarefa, o gestor também clica em **Aprovar** ou em **Devolver** (precisa escrever o motivo). Nos dois casos a tarefa continua na coluna da pessoa em que estava quando foi enviada: a aprovada com o selo "Conferida ✓", a devolvida com o selo "Devolvida" e o motivo. Quem leva para Feito é a própria pessoa.
  - Cada envio, cancelamento, aprovação e devolução fica registrado com data e hora na janela da tarefa.
- **Modelos de texto** (aba da Organização, para o gestor e para a equipe):
  - Uma biblioteca só, que todos usam e qualquer pessoa pode editar. Cada modelo mostra quem fez a última alteração.
  - Nos lugares que mudam a cada caso, o texto tem campos entre chaves, como `{{autor}}`, `{{data}}` e `{{hora}}`. Qualquer nome entre chaves vira campo, por exemplo `{{numero_do_mandado}}`.
  - Para usar: escolha o modelo, digite o nº do processo e preencha o que faltar. Os campos vazios ficam em amarelo e os preenchidos em verde. Depois clique em **Copiar texto** e cole no PJe.
  - **Preencher direto no texto:** clique num campo amarelo ou verde e digite ali mesmo (Enter confirma, Esc desfaz). A coluna "Preencher" acompanha.
  - **Nº do processo é opcional:** se ficar vazio, a linha "Processo nº …" sai do texto copiado. Na tela ela aparece esmaecida.
  - Com o nº do processo, o portal já completa o que sabe: a data, a hora e o tipo da audiência, e o autor, o perito e a especialidade da perícia. As datas saem por extenso.
  - **Minha assinatura:** cada pessoa preenche uma vez o nome e o cargo, que entram no fim do texto. A data de hoje entra sozinha.
  - **Cidade:** é uma só para todos os documentos. O gestor cadastra em "Minha assinatura", na tela dele.
  - **Favoritos:** cada pessoa marca os seus, que ficam no topo da lista. A lista também mostra quantas vezes cada modelo foi usado.
  - **Categorias:** começam com Intimação, Citação, Mandado, Ofício e Certidão. Em **+ Categorias** dá para criar, renomear ou excluir; só sai a categoria que não tem modelos.
  - O site começa com 6 modelos de exemplo, que valem a pena conferir e ajustar ao padrão de redação da vara.
  - Só os modelos ficam guardados. Os dados preenchidos de cada processo não são gravados.
- **Prioridade:** agora tem 4 níveis, Baixa, Normal, Alta e Urgente, em todos os quadros. As tarefas que eram urgentes continuam urgentes; as demais viram Normal.

**Atualização automática e aviso de tarefa urgente** (precisa do `sql/organizacao.sql` atualizado; sem ele tudo funciona como antes, só sem isso):
- Com a Organização aberta (em qualquer aba do site), a cada minuto o site pergunta ao banco se algo mudou na tela. É uma consulta de poucos bytes e não acende a faixa "Carregando…".
- Se mudou (tarefa nova, editada, movida ou excluída, nota do mural, virada do dia), a tela se atualiza sozinha. Se a pessoa estiver digitando, arrastando um cartão ou com uma janela aberta, a atualização espera ela terminar.
- Na tela do gestor, a aba Tarefas da equipe e o painel também se atualizam quando alguém da equipe mexe nas tarefas.
- **Tarefa urgente nova do gestor** (só na tela da pessoa): toca um som curto de dois tons, aparece o aviso "Chegou tarefa urgente" e o cartão pisca uma vez no quadro. A urgente que a própria pessoa cria não toca.
  - **Som: ligado/desligado:** botão no alto da tela da pessoa. Fica guardado neste navegador.
  - O navegador só libera som depois de um clique na página. Como a pessoa entra clicando no nome, isso já acontece. Se a página for recarregada e ficar parada sem clique, o primeiro aviso pode sair sem som.
  - **Avisar no Windows:** botão no alto da tela da pessoa (aparece enquanto o navegador não tiver respondido). Com a permissão dada, chega também um aviso do Windows quando a aba do site não está na frente.
  - A página precisa estar aberta em alguma aba. Com o site fechado não há aviso.
- **Tarefa para conferir** (na tela do gestor): quando alguém da equipe envia uma tarefa para conferência, toca o mesmo som e aparece o aviso "Chegou tarefa para conferir" com o título e o nome. Se a tarefa for devolvida e enviada de novo, avisa de novo. Os botões **Som** e **Avisar no Windows** também aparecem para o gestor.
- O intervalo fica em `ORG_NOVIDADES_MS`, no `public/legado.html`.

**Aniversariantes** (precisa do `sql/organizacao.sql` atualizado):
- Na Organização do gestor, aba **Aniversariantes** (depois de Rotinas): escreva o nome, o dia/mês (ex.: `15/10`) e, se quiser, um complemento curto (ex.: "Juiz", "estagiária"). Pode ser qualquer pessoa, não só quem tem tela na Organização. Só dia e mês, sem o ano.
- Lápis edita; o X exclui (clique duas vezes para confirmar). A lista começa pelo mês atual.
- A barra da esquerda do site mostra os aniversariantes do mês para **todos que abrem o site**, sem senha. Quem faz aniversário no dia aparece em destaque; os dias que já passaram ficam mais claros. Nos meses sem ninguém, o bloco some.
- A aba não aparece para a equipe nem quando o gestor está vendo a tela de alguém.

**Correção ao salvar:** títulos de tarefas, notas do mural, lembretes e rotinas começam sempre com letra maiúscula, e as palavras comuns da vara ganham acento sozinhas (ex.: "intimacao" vira "intimação", "audiencia" vira "audiência", "certidao" vira "certidão"). A lista fica em `ORG_ACENTOS`, no `public/legado.html`; para acrescentar uma palavra, ponha `"sem acento": "com acento"`. Só entram palavras que sem acento não existem, para não "corrigir" o que estava certo. O corretor do navegador (sublinhado vermelho) continua valendo para o resto. Os modelos de texto não são alterados.

**Trocar a senha (ou criar uma nova se esquecer)** — rode no SQL Editor, trocando `000000`:

```sql
update org_config set pin_hash = extensions.crypt('000000', extensions.gen_salt('bf')), tentativas = 0, bloqueado_ate = null where id = 1;
```

Os dados do mural e das tarefas não são apagados ao trocar a senha.

## Passo 2.4 — Perícias

A seção **Perícias** acompanha cada perícia da nomeação até o laudo juntado:
**Não agendada → Agendada → Intimações feitas → Pronta para perícia → Realizada → Laudo juntado** (ou **Cancelada**).

1. No GitHub, abra [`sql/pericias.sql`](sql/pericias.sql), clique em **Raw** e copie tudo (Ctrl+A, Ctrl+C).
2. No Supabase, vá em **SQL Editor → New query**, cole e clique em **Run**.

Pode rodar de novo sem perder nada. O acesso é igual ao das audiências (aberto para quem usa o site).

Como funciona:
- Ao marcar como **Realizada**, o site calcula o **prazo do laudo: 30 dias úteis** a partir do dia
  seguinte à realização. Não contam sábados, domingos, feriados nacionais (inclusive Carnaval,
  Sexta-feira Santa e Corpus Christi) e o recesso forense de 20/12 a 20/01.
- Feriados estaduais ou municipais entram pela seção **Prazos → Feriados e suspensões** (vale para todos).
  Também dá para fixá-los na lista `FERIADOS_EXTRAS` do `public/legado.html` (formato `"MM-DD"`, por exemplo `"11-08"`).
- Cada mudança de situação entra sozinha no **Andamento** da perícia; também dá para registrar
  andamentos à mão.
- **Cores das situações:**
  - Não agendada: âmbar.
  - Agendada: vermelho (falta intimar).
  - Intimações feitas: amarelo.
  - Pronta para perícia: verde.
  - Realizada: azul.
  - Laudo juntado: roxo.
  - Cancelada: cinza.
- "Intimações feitas" e "Pronta para perícia" mantêm a data marcada. Na alteração em lote, as perícias ainda sem data
  ficam de fora até serem agendadas.
- **Imprimir:** o botão **Imprimir** (em Perícias e em Audiências) gera uma folha A4 em retrato com a lista que está na
  tela, respeitando a busca e os filtros. O cabeçalho traz o filtro usado e a data de emissão. Na janela de impressão,
  dá para escolher "Salvar como PDF".
- **Peritos:** a aba **Peritos** (dentro de Perícias) tem o cadastro próprio de peritos, separado da Agenda: nome,
  especialidade, telefone, e-mail e observações. No cadastro da perícia, o perito é escolhido numa lista (ou cadastrado
  ali mesmo em "+ Cadastrar novo perito…"), e a especialidade é preenchida sozinha. Ao renomear um perito, as perícias
  dele passam a usar o nome novo. O SQL traz para o cadastro os peritos já usados nas perícias.
- Cada perícia tem o **Nome do autor** em destaque e o perito logo abaixo. Se a tabela foi criada antes desse
  campo, rode no SQL Editor: `alter table pericias add column if not exists autor text not null default '';`
- Ao marcar **Laudo juntado** (pela situação, pela alteração em lote ou pelo atalho "Laudo juntado (concluir)" do
  andamento), a perícia vai para a aba **Concluídas**, um histórico agrupado por mês. As canceladas também ficam lá.
- **Cadastrar várias de uma vez:** no formulário, escolha "Várias de uma vez", informe o perito, a data, a hora da
  primeira e o intervalo (10 minutos por padrão) e cole os processos, um por linha (nº do processo, nome do autor e,
  se quiser, a hora). A prévia mostra o horário de cada uma e avisa linhas com problema.
- **Processo repetido:** se o processo já tiver perícia em andamento, o site avisa antes de cadastrar (no cadastro
  individual pede confirmação; no lote a linha fica de fora, a menos que você marque "cadastrar mesmo assim").
- **Alterar em lote:** marque as caixinhas das perícias (ou use "Selecionar" no título de cada dia), escolha a
  nova situação e a data na barra que aparece embaixo e clique em **Aplicar**. Cada perícia recebe o andamento
  e, se for "Realizada", o prazo do laudo calculado a partir da data informada.
  Ao reagendar em lote, informe a hora da primeira e o intervalo: as perícias recebem horários em sequência.

## Passo 2.5 — Prazos

A seção **Prazos** tem cinco abas:

- **Calcular prazo:** escolha o ato (ou digite o prazo), a forma de ciência (DJEN, intimação no PJe,
  Domicílio Judicial Eletrônico, juntada de AR/mandado ou ciência direta) e a data. O site mostra o
  vencimento, o passo a passo, um calendário com os dias contados e o texto da certidão para copiar.
  Também conta para trás a partir da data da audiência (citação, desinteresse na conciliação, laudo).
  Marca prazo em dobro (Fazenda, MP, Defensoria, litisconsortes) e avisa quando o prazo não dobra.
- **Trânsito em julgado:** escolha o tipo de decisão (sentença comum, ECA, Juizado ou acordo com renúncia
  ao prazo de recurso) e informe como e quando cada parte foi intimada. O site calcula o prazo de cada uma
  (com o dobro de MP, Defensoria e Fazenda), mostra qual termina por último e dá a data do trânsito: o dia
  seguinte ao último dia do prazo mais longo. Traz o texto da certidão e o prazo da ação rescisória.
- **Idade:** idade exata numa data, capacidade (CC, arts. 3º e 4º), intervenção do MP, prioridade de
  pessoa idosa e as datas em que a parte completa 16, 18 e 21 anos. Aceita várias pessoas de uma vez.
- **Tabela de prazos:** prazos de vara cível com o artigo de cada um, inclusive audiência de
  conciliação (CEJUSC), infância e juventude (ECA, dias corridos) e Juizado.
- **Feriados e suspensões:** feriados nacionais e recesso de 20/12 a 20/01 já vêm marcados. Marque as
  suspensões do tribunal (Quarta-feira de Cinzas, Dia do Servidor, Dia da Justiça...) conforme a portaria
  do ano e cadastre feriados da comarca ou suspensões avulsas.

Para o calendário ser o mesmo para toda a equipe, rode uma vez [`sql/prazos.sql`](sql/prazos.sql) no
**SQL Editor** do Supabase (copie pelo botão **Raw**). Sem a tabela, a calculadora funciona, mas as mudanças
do calendário ficam só no navegador de quem mexeu (a aba avisa). Esse mesmo calendário passa a valer para o
prazo do laudo em Perícias e para os dias úteis da Organização.

Para acrescentar ou corrigir um prazo da tabela, edite a lista `ATOS` no `public/legado.html`.

## Busca e número do processo

- **Busca geral:** o campo de busca da seção **Perícias** (entre o título e o formulário de cadastro)
  procura de uma vez em perícias (em andamento e concluídas), audiências, contatos da Agenda e, com a Organização
  destrancada, nas tarefas. Aceita o número do processo com ou sem pontuação, ou só um pedaço dele, e nomes.
  Atalho em Perícias: **Ctrl+K** ou **/**. Agenda e Audiências usam a busca própria de cada uma.
- **Número do processo:** nos campos de processo, os pontos e o traço entram sozinhos enquanto se digita
  (padrão CNJ `0000000-00.0000.0.00.0000`), também ao colar.

## Aparência (tema, fundo e cor das colunas)

Cada pessoa monta o portal do seu jeito. A escolha fica guardada só no navegador de quem escolheu,
sem nada no Supabase e sem mudar a tela dos colegas.

- **Tema:** botão **Aparência**, no rodapé do menu lateral (no celular, dentro do menu ☰). Opções:
  **Automático** (segue o aparelho: claro de dia, noturno quando o sistema está escuro, como era antes),
  **Claro**, **Alto contraste** (texto preto, bordas escuras e cores vivas nos selos, avisos e lembretes)
  e **Noturno**.
- **Fundo da página:** no mesmo painel, uma das cores (Areia, Sálvia, Céu, Lavanda, Rosa, Amarelo, Grafite)
  ou o padrão do tema.
- **Cor das colunas do quadro (Organização):** clique na bolinha antes do nome da coluna, ou use a
  bolinha em **Colunas** (janela "Colunas do quadro"). Bolinha tracejada = sem cor.
- Cada cor tem uma versão clara, uma escura (Noturno) e uma viva (Alto contraste), e muda sozinha com o tema.
  A impressão continua em preto no branco.

### Como adicionar novas seções ao portal depois

No `public/legado.html`, cada seção tem três partes (Agenda, Audiências e Organização seguem esse padrão):
1. um link no menu lateral (`<a class="nav-item" href="#nome" data-route="nome">`);
2. um bloco `<section id="view-nome" hidden>` com o conteúdo;
3. uma entrada em `ROUTES` no script.

## Passo 2.6 — Acesso só por convite (login com e-mail e senha)

Com este passo, **só entra no sistema quem você convidar**. Quem tiver apenas o endereço do site
(ou da URL do Supabase) não vê nem altera nada. Cada pessoa recebe um e-mail, cria a própria senha e
entra com e-mail e senha de qualquer computador. Dentro do sistema continua tudo como antes (a
pessoa escolhe o próprio nome na Organização, sem senha).

Faça na ordem. Se o site já está no ar, faça tudo de uma vez, porque o passo 4 fecha o banco.

**1. Variável na Vercel** (Settings → Environment Variables), para o botão de convidar funcionar:

- `SUPABASE_SERVICE_ROLE_KEY` = a chave **service_role** (Supabase → Settings → API Keys).
  Ela dá poder total sobre o projeto: **nunca** cole no código, no GitHub nem em mensagens. Só na Vercel.
- Depois de salvar, faça um novo deploy (Deployments → Redeploy).

**2. Configurar o Supabase** (Authentication):

- **Sign In / Providers → Email**: deixe ligado e **desligue "Allow new users to sign up"**
  (assim ninguém cria conta sozinho; só entra por convite). A confirmação de e-mail pode ficar ligada.
- **URL Configuration**: em *Site URL* ponha o endereço do site (ex.: `https://sua-vara.vercel.app`)
  e em *Redirect URLs* acrescente `https://sua-vara.vercel.app/definir-senha`
  (e `http://localhost:3000/definir-senha` se for testar no computador).
- **Email Templates** (recomendado): em **Invite user** e em **Reset password**, troque o botão/link
  `{{ .ConfirmationURL }}` por um link que aponta direto para o site. Assim o Gmail/Outlook não mostram
  "não conseguimos verificar a segurança deste site" nem gastam o link antes de você clicar. Aproveite e traduza o texto.
  - Invite user: `<a href="{{ .SiteURL }}/definir-senha?token_hash={{ .TokenHash }}&type=invite">Aceitar convite</a>`
  - Reset password: `<a href="{{ .SiteURL }}/definir-senha?token_hash={{ .TokenHash }}&type=recovery">Criar nova senha</a>`
- O e-mail padrão do Supabase tem limite baixo de envios por hora. Para uso diário, configure um
  SMTP próprio em *Authentication → Emails → SMTP Settings* (Gmail, Resend, etc.).

**3. Convidar o primeiro administrador**: Authentication → Users → **Invite user** → seu e-mail.
Abra o e-mail, clique no link e crie sua senha. Em seguida, no SQL Editor, rode (trocando o e-mail):

```sql
update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"admin": true}'::jsonb
 where email = 'seu-email@exemplo.com';
```

Saia e entre de novo para o sistema reconhecer. Aparece então o botão **Acessos** no menu.

**4. Fechar o banco**: cole o conteúdo de `sql/acesso.sql` no SQL Editor e rode **uma vez**.
Isso tira de "qualquer pessoa" o direito de ler e gravar. **Rode de novo sempre que rodar outro
arquivo da pasta `sql/`**, porque eles recriam as regras abertas. Para conferir, as duas consultas
comentadas no final do arquivo têm de voltar vazias.

**5. Convidar a equipe**: no sistema, menu **Acessos** → digite o e-mail → **Enviar convite**.
A pessoa abre o e-mail, cria a senha e entra. Na mesma tela dá para ver quem já aceitou,
**reenviar** um convite pendente e **remover** o acesso de quem saiu.

Dia a dia:
- **Esqueceu a senha?** Na tela de entrada, clique em *Esqueci minha senha*; chega um link por e-mail.
- **Outro computador?** Basta abrir o endereço do site e entrar com e-mail e senha.
- **Sair:** botão *Sair* no rodapé do menu. Sem clicar, o aparelho continua entrando direto por meses.
- O link do e-mail vale por pouco tempo e funciona **uma vez**. Se aparecer "Link vencido", peça outro
  (*Esqueci minha senha*, ou *Reenviar convite* na tela Acessos).

## Passo 2.8 — Assistente do gestor (IA)

Botão flutuante **Assistente** no canto de baixo da tela, que acompanha o gestor **em todas as telas** do
portal (Agenda, Audiências, Perícias, Prazos, Organização e Arquivo; sistema atual e sistema novo). Aparece
depois que o gestor entra na **Organização** com a senha; a equipe não vê. Ele abre um painel do lado direito,
por cima da tela, sem pedir a senha de novo: dá para consultar e continuar trabalhando. Trocar de tela não
perde a conversa (se o painel estava aberto, ele reabre sozinho). Fecha no **×** ou com **Esc**.
O painel abre saindo do botão e fecha voltando para ele (animação no estilo "gênio" do Mac; quem configurou o
computador para reduzir movimento vê sem animação). Para deixar o painel mais largo, **segure e arraste a borda
esquerda** (ou, com ela selecionada, use as setas); a largura fica guardada no navegador, e **dois cliques** na
borda voltam ao tamanho padrão. No celular o painel ocupa a tela toda. Ao **Trancar** a Organização, o botão e o painel
somem e a conversa é descartada. (O painel sozinho fica em `/assistente-painel`.) Serve para:

- **Pesquisar a rotina da secretaria** ("qual a rotina de processo de INSS depois da decisão?"). A IA consulta
  primeiro as rotinas cadastradas pela vara; se não houver, responde com base no CPC e avisa que é sugestão geral.
- **Movimentação de processo** (atos ordinatórios, intimações, conclusão, arquivamento…), com o artigo de lei quando souber.
- **Escrever certidões e outros textos**. A IA olha antes os **Modelos de texto** da vara para seguir o estilo, e deixa
  o que não sabe como campo: `{{processo}}`, `{{autor}}`, `{{data}}`…
- **Salvar como modelo de texto**: botão embaixo de cada resposta. Vai para a mesma biblioteca da aba
  *Organização › Modelos de texto*.
- **Salvar rotina de secretaria**: dite na conversa ("Salve a rotina de INSS: após a decisão, intimar a APS;
  depois aguardar 30 dias; depois…"). A IA monta o passo a passo e mostra um cartão **Conferir e salvar rotina**;
  nada é salvo sem o seu clique. Também dá para escrever direto na aba **Rotinas de secretaria** (Nova rotina,
  procurar, editar, copiar e excluir).
- **Mandar a rotina para a equipe**: no cartão da rotina, **Mandar para a equipe** → escolha a pessoa, cole os
  processos (um por linha; vazio = uma tarefa só), prazo e prioridade. Cada processo vira uma tarefa no Quadro
  da pessoa, com os passos da rotina como checklist.
- **Prazos com o calendário da vara**: pergunte "a réplica foi disponibilizada no DJEN em 06/11, quando vence?".
  A IA consulta a Tabela de prazos e calcula com a mesma conta e os mesmos feriados, suspensões e recesso da seção
  **Prazos**, mostrando o passo a passo. Se faltar a data ou a forma da intimação, ela pergunta.

**Instalar:**

1. No SQL Editor do Supabase, rode o arquivo `sql/assistente.sql` (precisa do `sql/organizacao.sql` já instalado).
   Depois rode de novo o `sql/acesso.sql`, como nos outros arquivos.
2. **Chave da IA:** é a mesma `OPENAI_API_KEY` do Arquivo (leitura da capa por foto). Se ela já está na
   Vercel, não precisa fazer nada: o Assistente usa a mesma chave e os mesmos créditos.
   Se ainda não está, siga o passo **2.7 — Arquivo** (logo abaixo): platform.openai.com → API keys → Vercel → Redeploy.
   O gasto das duas seções sai dos mesmos créditos; o relatório de uso do console mostra o total.
3. (Opcional) `ASSISTENTE_MODELO` escolhe o modelo da IA. Sem ela, usa `gpt-6.2-sol`.

**Custo** (preço por milhão de "tokens"; 1 token ≈ 3/4 de palavra; um pedido típico de certidão, com as consultas
às rotinas e aos modelos, usa uns 10 mil tokens de entrada e 1 a 2 mil de saída):

| Modelo (`ASSISTENTE_MODELO`) | Entrada / saída (US$ por milhão) | Uso indicado |
|---|---|---|
| `gpt-6-luna` | 0,10 / 0,50 | O mais barato: cerca de US$ 0,002 por pedido. Bom para perguntas simples. |
| `gpt-6.2-sol` (padrão) | 2 / 10 | Melhor custo-benefício para redação jurídica: cerca de US$ 0,02 a 0,05 por pedido. |
| `gpt-6.3-astra` | 8 / 40 | O mais caprichado, quatro vezes o preço do Sol. |

Dá para pôr um limite de gasto mensal no painel da OpenAI (Settings → Limits). Os preços mudam: confira em platform.openai.com/docs/pricing.

**Privacidade (anonimização, Resolução CNJ 615/2025):** antes de a pergunta sair do navegador, CPF, CNPJ,
nº de benefício do INSS, e-mail, telefone e CEP são trocados por marcadores (`[CPF-1]`, `[TELEFONE-1]`…). A IA
escreve com os marcadores e a tela devolve os dados reais na resposta; a tabela de troca fica só naquela aba.
Embaixo da pergunta aparece o que foi protegido (ex.: "1 CPF e 1 telefone"). O número do processo não é
trocado. **Nomes, endereços e dados de saúde não são detectados**: escreva só o necessário. As rotinas e modelos só são lidos pela IA quando ela
precisa deles. A conversa fica só naquela aba do navegador e some ao fechar ou ao clicar em **Nova conversa**.
Confira sempre o texto antes de juntar ao processo: a IA pode errar.
## Passo 2.7 — Arquivo de processos físicos

O **Arquivo** é uma página própria do portal (`/arquivo`). Ele aparece no fim do menu lateral dos
dois sistemas e, ao entrar, a lateral vira a do arquivo, com o botão **← Voltar ao portal**. Serve
para achar onde está cada processo físico (prateleira, fileira e caixa), registrar saídas e
devoluções, remeter a outra vara, mandar para outra secretaria, mudar caixas de lugar (inclusive
arrastando) e conferir o que a planilha antiga deixou em dúvida. Tudo fica no histórico, com quem fez.

**1. Criar as tabelas.** No SQL Editor, rode [`sql/arquivo.sql`](sql/arquivo.sql). Ele só cria
tabelas novas (todas começam com `arquivo_`) e não mexe em nada que o portal já usa. Elas já nascem
fechadas para quem não está logado. Pode rodar de novo sem problema.

**2. Importar a planilha.** Os arquivos `arquivo_importacao_1.sql` a `_4.sql` (gerados da planilha
"ARQUIVO LOCALIZAÇÃO DAS CAIXAS"; **não ficam no GitHub**, porque têm os dados do arquivo) são
colados no SQL Editor **um de cada vez, na ordem**, clicando em Run em cada um. Cada parte confere
se a anterior já rodou e se nada foi importado antes: se algo estiver fora de ordem, ela para e
avisa, **sem gravar nada** (então não tem como duplicar). Para gerar de novo a partir da planilha:

```bash
pip install openpyxl
python3 scripts/arquivo/importar_planilha.py planilha.xlsx pasta-de-saida/
```

Como a planilha foi entendida: cada cabeçalho "P.5 F.B CX 1320" é prateleira 5, fileira B, caixa
1320; caixas com "CRI" (ex.: 141-CRI) são diferentes das sem (141); as células vermelhas (em outra
secretaria) vão para a caixa **Não informada** da estante "Outra Secretaria", lembrando a caixa de
onde vieram; a amarela fica como "para desarquivar". Caixas sem prateleira, caixas anotadas em dois
lugares, processos em mais de uma caixa e anotações estranhas aparecem na tela **Conferir**.

**3. Leitura da capa por foto (opcional).** No cadastro, a foto da capa é lida pelo **GPT-6.2 Sol**, da
OpenAI (código, número, classe, partes e ano). Para trocar o modelo, defina `LEITURA_MODELO` na Vercel. Sem a chave, o cadastro funciona digitando e a
tela avisa que a leitura não está configurada. Para ligar:
1. Crie uma conta em [platform.openai.com](https://platform.openai.com), coloque créditos
   pré-pagos (ex.: US$ 10) e, em **Limits**, defina um **limite de gasto mensal**.
2. Em **API Keys**, crie uma chave.
3. Na Vercel: **Settings → Environment Variables** → nome `OPENAI_API_KEY`, valor = a chave →
   salve e faça um **Redeploy**. A chave fica só no servidor (nunca vai para o navegador).

Custo estimado: cerca de US$ 0,01 por foto. A foto é reduzida no celular antes de ir, é usada só
para a leitura e não fica guardada. Cada pessoa pode fazer até 120 leituras por hora.

**4. Conferir prateleira por foto (usa a mesma chave).** Em **Prateleiras → Conferir por foto**,
fotografe a estante inteira, de frente. O celular manda a foto inteira e as metades de cima e de baixo
ampliadas (até 2576 px), para a IA ler as etiquetas pequenas. A IA lê o número de cada caixa, fileira
por fileira e na ordem em que estão, e a tela compara com o que está anotado: **no lugar**, **só a
sequência** (fileira certa, posição diferente), **muda de lugar** (mostra onde estava; na mesma
prateleira, "sistema: F.B → foto: F.C"), **caixa nova** ou **para corrigir**. Também avisa quais caixas
estão anotadas na prateleira, mas não aparecem na foto. As etiquetas duvidosas (com fita, riscadas ou
escritas à mão) vêm tracejadas. Se a leitura contar uma fileira a mais ou a menos, a tela sugere a letra
certa; dá para trocar a letra de uma fileira inteira no quadradinho da letra, ou subir/descer todas.
Dá para corrigir números, trocar a fileira ou tirar caixas antes de **Gravar**. Cada mudança entra no
Histórico e pode ser desfeita pelo aviso. A **fileira A é a de baixo**: o topo da estante, quando tem
caixas em cima, é a última letra; prateleira vazia também conta. Custo estimado: cerca de US$ 0,03 a
0,05 por foto, com até 40 leituras por pessoa por hora.

**Caixas criminais.** A caixa da série criminal é outra caixa: a **60-CRI** não é a **60**. Em todo o
Arquivo (busca, cadastro, renomear, conferência por foto e filtro das Prateleiras), "60 CRIME", "60 crim",
"60 CRI", "60-Criminal" ou "60CR1" viram **60-CRI**. Na estante elas aparecem com uma faixa vermelha. Nomes
antigos fora do padrão (ex.: "60CRIME") aparecem em **Conferir → nomes fora do padrão (CRI)**, com o botão
**Padronizar**.

**Sequência das caixas.** Cada caixa guarda também a posição na fileira (1ª, 2ª…, da esquerda para a
direita), junto com a prateleira e a fileira (no mesmo campo `locais`: `[prateleira, fileira, posição]`;
não precisa rodar SQL). A tela Prateleiras mostra as caixas nessa sequência; as sem posição anotada vão
para o fim, por número. A sequência é gravada pela conferência por foto e pelo **Arrastar caixas** (a
caixa entra onde for solta).

## Passo 3 — Pegar a URL e a chave do projeto

1. No painel, vá em **Settings → API**.
2. Copie o valor de **Project URL** (algo como `https://xxxxxxxx.supabase.co`).
3. Copie o valor de **anon public** (uma chave longa, começa geralmente com `eyJ...`).

## Passo 4 — Configurar a conexão com o Supabase

O endereço do projeto e a chave pública do Supabase ficam em dois lugares (os mesmos valores):

- `public/legado.html` (o sistema atual): procure `SUPABASE_URL` e `SUPABASE_ANON_KEY` perto do
  final do arquivo e cole os valores entre aspas:

  ```js
  var SUPABASE_URL = "https://xxxxxxxx.supabase.co";
  var SUPABASE_ANON_KEY = "eyJhbGciOiJI...";
  ```

- `lib/supabase.ts` (o sistema novo): os mesmos dois valores. Também dá para usar as variáveis
  `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` nas configurações da Vercel.

## Passo 5 — Publicar (Vercel)

O site é um projeto **Next.js** guardado no GitHub e publicado pela Vercel:

1. Crie uma conta grátis em https://vercel.com (pode usar login do GitHub).
2. Clique em **Add New → Project** e escolha este repositório do GitHub.
3. A Vercel reconhece o projeto pelo arquivo `vercel.json` e monta o site sozinha a cada mudança
   no `main`. Cada pull request ganha um endereço de prévia para testar antes.

### Sistema atual e sistema novo

O sistema está passando aos poucos de um arquivo HTML único para Next.js:

- O **endereço principal** (`/`) continua entregando o sistema atual, que fica em
  `public/legado.html`. Nada muda para quem usa.
- A **base do sistema novo** fica em `/novo`. As seções passam para lá uma de cada vez; enquanto
  uma seção não foi migrada, o menu do sistema novo leva para ela no sistema atual.
- **Prazos** já tem a versão nova em `/novo/prazos` (código em `lib/prazos/` e `componentes/prazos/`),
  para comparar com a atual. As contas são as mesmas, e o calendário da vara (recesso, suspensões
  e feriados da comarca) é o mesmo nos dois, porque os dois leem e gravam a tabela `prazos_config`.
  O endereço principal continua abrindo os Prazos do sistema atual até a troca ser liberada.
- **Agenda** também tem a versão nova, em `/novo/agenda` (código em `lib/agenda.ts` e
  `componentes/agenda/`). Usa as mesmas tabelas `contacts` e `categories`: um contato criado num
  sistema aparece no outro.
- **Audiências** também, em `/novo/audiencias` (código em `lib/audiencias.ts` e
  `componentes/audiencias/`), com as tabelas `audiencias` e `audiencias_tipos`, a impressão da
  pauta e o campo do processo que coloca pontos e traço enquanto se digita.
- **Perícias e Peritos** também, em `/novo/pericias` (código em `lib/pericias.ts` e
  `componentes/pericias/`), com as tabelas `pericias`, `pericias_andamentos` e `peritos`. O prazo de
  30 dias úteis do laudo usa o mesmo calendário da vara da seção Prazos. A busca geral do topo
  (Ctrl+K), que procura em todas as seções, chega ao sistema novo na etapa da busca geral.
- **Organização** está sendo migrada por partes. A primeira já existe em `/novo/organizacao` (código em
  `lib/organizacao.ts` e `componentes/organizacao/`): a entrada (senha do gestor ou nome da pessoa, com o
  mesmo acesso lembrado do sistema atual), o cabeçalho, as abas e o **Quadro** (cartões, filtros, mover
  entre colunas e ↑ ↓, adicionar tarefa, renomear coluna, janela da tarefa com checklist e anotações,
  aviso de processo repetido e fechamento da tarefa do gestor). Usa as mesmas funções `org_*` do banco.
  Ainda no sistema atual: arrastar cartões, calendário, histórico e arquivo, etiquetas/colunas/modelos,
  estrelas e bichinhos, aviso e atualização automática, e as abas Tarefas da equipe, Tarefas e mural,
  Lembretes, Modelos de texto, Rotinas e Aniversariantes (nessas abas o sistema novo mostra o caminho
  para o sistema atual). O menu e o endereço principal continuam levando ao sistema atual.
- A aparência escolhida (tema e cor de fundo) vale nos dois, porque fica guardada no navegador com
  os mesmos nomes.
- Durante a migração, as novidades grandes ficam pausadas na seção que está sendo migrada.

Para rodar no computador: `npm install` e depois `npm run dev` (abre em http://localhost:3000).
Outros comandos: `npm test` (testes de unidade), `npm run tipos` (confere o TypeScript) e os testes
de navegador na pasta `testes/`.

## Depois de publicado

- Qualquer pessoa com o link poderá ver e editar os contatos (ler o aviso de segurança acima).
- Se quiser trocar as categorias iniciais, edite a lista `DEFAULT_CATEGORIES` no arquivo antes
  de publicar, ou simplesmente use o botão "⚙ categorias" depois de publicado.
- Para atualizar o site depois (ex: mudar uma cor, adicionar um campo), a mudança entra por um
  pull request no GitHub; depois do merge a Vercel publica sozinha.

## Estrelas e bichinhos (gamificação)

Cada pessoa da equipe ganha **1 estrela** no dia em que conclui **10 tarefas**. Só contam as tarefas
concluídas naquele mesmo dia (horário da vara): tarefas de dias passados não entram. O máximo é
**5 estrelas por semana**, de segunda a domingo; a contagem da semana zera toda segunda-feira. O total
**acumulado** nunca zera e libera os prêmios. Quem dá a estrela é o banco, na hora em que a 10ª tarefa
do dia vai para Feito, e ela fica guardada (não some se a tarefa voltar de coluna, for arquivada ou
excluída). O quadro do gestor não ganha estrelas.

Acima do Quadro aparece só a barra de estrelas: as da semana, o progresso de hoje (ex.: 7/10) e o total
acumulado. A trilha de prêmios não aparece; cada conquista é avisada no banner de parabéns.

| Estrelas acumuladas | Prêmio |
|---|---|
| 3 | 1º bichinho: a pessoa escolhe entre gatinho, cachorrinho, raposinha, leoazinha, dragãozinho e peixinho (este mora num aquário e nada parado no lugar) |
| 8 | Caminha (ele dorme nela quando o sistema fica parado). Para o peixinho: luminária do aquário, que apaga quando o sistema fica parado |
| 15 | Potinho (de vez em quando vai comer). Para o peixinho: pote de ração, ele sobe para comer |
| 20 | **Brinde físico** (veja "Brinde das 20 estrelas", abaixo) |
| 25 | Bolinha (de vez em quando brinca). Para o peixinho: baú do tesouro, que de vez em quando abre e brilha |
| 40 | Cresce: vira adulto |
| 55, 75 e 100 | 2º, 3º e 4º bichinho (escolhe entre os que ainda não tem; são 6 no total) |

O bichinho mora na borda de cima das colunas do Quadro: pisca, mexe o rabo, passeia, dorme quando
ninguém mexe no sistema e comemora quando uma tarefa é concluída. Clicar nele faz carinho. Quem tem
bichinho escolhe qual fica no quadro (ou esconde) nos botões ao lado de "Histórico". Só a própria
pessoa escolhe e troca; o gestor, vendo a tela dela, só vê. Quem pede menos movimento no sistema
operacional vê o bichinho parado.

**Para ativar:** rode o `sql/organizacao.sql` inteiro de novo no SQL Editor (cria as tabelas
`org_estrelas` e `org_bichos`, o gatilho que dá a estrela e as funções de escolha). As estrelas valem
desde **15/10/2026**: ao rodar o arquivo, quem já tinha concluído 10 tarefas num dia a partir dessa data
recebe a estrela desse dia (até 5 por semana). Rodar de novo não repete estrela.

- A meta e o limite ficam no banco (função `org_estrela_confere`) e repetidos no `public/legado.html`
  (`ORG_ESTRELA_META` e `ORG_ESTRELA_SEMANA`) só para mostrar na tela. Se mudar, mude nos dois.
- Os prêmios ficam em `ORG_PREMIOS`, no `public/legado.html`. Os marcos de bichinho (3, 55, 75 e 100) se
  repetem na função `org_escolher_bicho`, no SQL.
- Os bichinhos (nome, jeito e frases) ficam em `ORG_BICHOS`, e o desenho em `orgBichoSvg`.

### Brinde das 20 estrelas

Com **20 estrelas acumuladas** a pessoa ganha um **brinde de verdade**. Aparece um banner de parabéns
com a medalha "20", as 20 estrelinhas e o texto: "São 20 dias em que você concluiu 10 tarefas ou mais.
Como agradecimento, você escolhe um brinde de verdade, basta avisar o gestor."

- O botão **"Quero meu brinde"** avisa o gestor: entra no quadro dele uma tarefa "🎁 Entregar o brinde
  de 20 estrelas para (nome)", marcada "De (nome)" e com o recado da pessoa, e ele recebe o mesmo aviso
  (som, mensagem e notificação do Windows) de quando alguém da equipe manda tarefa. Os brindes ficam à
  disposição e a pessoa escolhe na hora de receber. Depois de entregar, o gestor conclui a tarefa.
- O banner aparece sozinho **uma vez**: logo depois do banner da estrela que completou as 20, ou ao abrir
  o quadro (para quem já tinha 20 quando o brinde entrou). Se a pessoa fechar sem pedir, o botão
  **"🎁 Quero meu brinde"** fica na barra de estrelas até ela pedir. O brinde não expira.
- Cada pessoa pede **uma vez**. Só a própria pessoa pede (o gestor, vendo a tela dela, não vê o botão).
- A estrela dada pelo gestor que já foi usada para pedir o brinde não pode ser desfeita.

**Para ativar:** rode o `sql/organizacao.sql` inteiro de novo no SQL Editor (cria a tabela `org_brindes`
e a função `org_pedir_brinde`). Enquanto isso não for feito, o brinde não aparece.

- O marco (20) fica em `ORG_BRINDE_ESTRELAS`, no `public/legado.html`, e na função `org_pedir_brinde`,
  no SQL. Se mudar, mude nos dois.

### Natal (de 15/11 a 06/01)

Na época do Natal o sistema se enfeita sozinho, em todo navegador:

- **Gorro de Papai Noel** nos seis bichinhos. Ele fica preso na cabeça: cai quando o bichinho dorme,
  balança quando come e pula junto quando ele fica feliz. O peixinho ganha um gorro pequeno, e a alga
  do aquário vira uma arvorezinha com luz piscando.
- **Árvore de Natal** grande ao lado da caminha, com dois presentes e luzes em pisca-pisca. Cada
  estrela ganha **desde 15/11** vira um enfeite (bolinha) na árvore; com **10**, a estrela do topo acende.
  Quando o bichinho dorme, as luzes apagam.
- **A estrela vira presente:** o banner de parabéns diz "🎁 Presente de Natal!" e avisa quando a árvore
  ganhou um enfeite.
- **Neve** caindo na faixa do topo da página, por trás do conteúdo.

Cada pessoa pode desligar os enfeites ou só a neve em **Aparência** (a opção "Natal" só aparece na
época); a escolha fica guardada no navegador e vale no sistema atual e no novo. Quem pede menos
movimento no sistema operacional vê tudo parado (sem neve). Nada disso sai na impressão.

**Para a árvore contar as estrelas desde 15/11:** rode o `sql/organizacao.sql` inteiro de novo no SQL
Editor (a função `org_estrelas_resumo` passa a mandar a contagem `natal`). Enquanto isso não for feito,
o resto funciona e a árvore aparece já toda enfeitada.

- As datas ficam em `aparNatalEpoca`, no `public/legado.html`, e em `epocaDeNatal`, no
  `lib/aparencia.ts` (e o 15/11 também na função `org_estrelas_resumo`, no SQL). Se mudar, mude nos três.
- O desenho do gorro, da árvore e dos presentes fica em `ORG_GORRO`, `orgArvoreSvg` e `ORG_PRESENTES`.

### Estrela dada pelo gestor

O gestor também pode **dar uma estrela à mão**, por exemplo para quem não fez as 10 tarefas porque
estava numa tarefa que ele pediu. Fica no **Painel da equipe** (aba Tarefas da equipe), na última coluna
da tabela "Carga por pessoa":

- **"⭐ Dar"** abre uma janelinha com o **motivo, que é opcional** (ex.: "ficou na tarefa urgente que eu
  pedi"). A pessoa recebe um banner de parabéns com o motivo assim que a tela dela atualizar (em até
  1 minuto, ou ao voltar para a aba).
- A estrela vale para o **dia escolhido em "Feitas em"** (hoje, por padrão). Dá para dar a de ontem ou
  de outro dia passado, a partir de 15/10/2026.
- Segue as mesmas regras da automática: **uma estrela por pessoa e por dia** (se a pessoa já ganhou a do
  dia, não dá outra) e **entra no limite de 5 por semana**. A coluna mostra quantas a pessoa tem na
  semana (ex.: 3/5) e avisa "semana completa".
- A estrela dada pelo gestor pode ser **desfeita** no botão "Desfazer", na mesma linha. A automática
  não sai, e a dada pelo gestor também não sai se a pessoa já a usou para escolher um bichinho.

**Para ativar:** rode o `sql/organizacao.sql` inteiro de novo no SQL Editor. Ele acrescenta à tabela
`org_estrelas` as colunas `manual` e `motivo` e cria as funções `org_dar_estrela` e `org_tirar_estrela`.
Sem isso, a coluna de estrelas não aparece no painel.

## Mandar tarefa para o gestor

A pessoa da equipe pode mandar para o gestor uma tarefa que **ela mesma criou**: no cartão da tarefa,
botão **"Mandar para o gestor…"**, com um **recado obrigatório** (ex.: "preciso da sua assinatura no
ofício"). A tarefa **sai do quadro da pessoa** e vai para a primeira coluna do quadro do gestor, com a
marca **"De Ana"** e o recado no cartão. O gestor recebe o aviso (som e, se liberado, notificação do
Windows), como já acontece com a conferência.

- Tarefa que veio do gestor não pode ser mandada de volta por aqui: ela volta só pela **conferência**.
- Tarefa concluída, arquivada ou em conferência também não.
- Para devolver ou passar adiante, o gestor usa o "Mandar para a tela de" do próprio cartão (a marca
  e o recado saem quando ele faz isso).

**Para ativar:** rode o `sql/organizacao.sql` inteiro de novo no SQL Editor (cria as colunas
`enviada_por`, `recado_gestor` e `enviada_em` em `org_tarefas` e a função `org_enviar_ao_gestor`).

## Testes automáticos

A pasta `testes/` tem testes que abrem o sistema num navegador e conferem os fluxos principais de
cada seção, usando um Supabase simulado (não mexem no banco de verdade). Eles rodam sozinhos no
GitHub em cada pull request e não vão para o site publicado. Como rodar no computador e como funcionam:
veja `testes/LEIA-ME.md`.
