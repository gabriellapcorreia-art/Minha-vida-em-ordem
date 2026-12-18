# Homologação privada no iPhone

O pacote estático usa o Supabase dedicado ao piloto e o tema padrão Rosé & Amora. O piloto aceita login por senha com contas previamente autorizadas. Convites, recuperação por link e login social exigiriam um fluxo de retorno próprio. O código de homologação não interpreta tokens de autenticação na URL.

## Preparar em ambiente local

1. Execute `npm ci`.
2. Configure `MVO_PUBLIC_SUPABASE_URL` com a origem HTTPS do projeto descartável, `MVO_PUBLIC_SUPABASE_KEY` com sua chave pública, `MVO_BUILD_VERSION` com a revisão curta e `MVO_BUILD_OUTPUT` com um diretório novo.
3. Execute `npm run build:homologacao`. O diretório resultante é o pacote completo da interface. Revise `_headers`, `manifest.webmanifest` e `src/bootstrap.js`. O código contém a origem e a chave pública do projeto. Senhas, chave administrativa, chave VAPID privada, dados de teste e dados de contas ficam fora do pacote.
4. Execute `bash test/integration/run-local.sh` em uma máquina com Supabase CLI, Docker, Chromium do Playwright e OpenSSL. O teste serve o pacote com um certificado local descartável e envia as chamadas para a pilha Supabase isolada. O certificado serve apenas para o ensaio.

## Configurar após autorização

1. Criar um novo projeto Supabase Free só para homologação, em vaga gratuita disponível. Aplicar o esquema e as migrações de forma explícita nesse projeto. Verificar as políticas por titular, os buckets privados e o bloqueio de cadastro público. Provisionar somente a conta da fundadora e as contas fictícias autorizadas. Usar uma cópia local de implantação sem apontar para o projeto já hospedado.
2. Preparar o projeto Cloudflare Pages sem entregar o aplicativo na raiz pública `<projeto>.pages.dev`. Habilitar a proteção Access para prévias antes do primeiro pacote funcional. Restringir a política aos e-mails autorizados e revisar os demais hosts. Se houver domínio personalizado no futuro, exigir política Access própria e verificar o acesso direto no domínio padrão também.
3. Em sessão anônima, visitar a raiz, o alias, cada URL por hash, qualquer domínio alternativo e os caminhos de HTML, JavaScript, manifesto, ícones e service worker. Nenhum endereço deve servir a aplicação a alguém fora da lista. A raiz pode responder com uma página vazia ou sem conteúdo do aplicativo. Fazer a mesma verificação com uma conta autorizada e conferir que os arquivos têm o tipo de conteúdo correto, sem redirecionamento para login após autenticar no Access. Só entregar o alias fixo se todos os testes passarem.
4. Manter o backup cifrado e o código da implantação sob controle. Registrar versões do esquema, dos assets e da lista de contas de teste. Ensaiar a recuperação num novo projeto descartável antes de incorporar dados pessoais. A restauração atual exige a mesma identidade autenticada para formatos vinculados ao titular. A migração para outro titular ou projeto com novo UUID exige procedimento próprio.
5. Se o Supabase suspender o projeto por inatividade, reativá-lo no painel e repetir login, Storage e isolamento. Se algum painel exigir contratação ou se não houver vaga gratuita, pausar o provisionamento.

O Cloudflare Pages documenta 500 builds por mês e 25 MiB por arquivo estático no Free. Access é gratuito para equipes pequenas dentro do limite anunciado. No Supabase Free, verificar no painel as cotas vigentes antes de aprovar o volume do piloto. As referências do projeto registram 500 MB de banco, 1 GB de arquivos e pausa após uma semana de inatividade. Os limites de transferência e a restauração podem restringir testes com fotos grandes. O pacote estático não executa uma rotina agendada de notificações no servidor. A entrega com o app fechado precisa de homologação separada do emissor e autorização para enviar. [Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Access para prévias](https://developers.cloudflare.com/pages/configuration/preview-deployments/) · [Supabase Free](https://supabase.com/pricing) · [Web Push no iPhone](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Roteiro no iPhone

Use somente registros fictícios. Anote o resultado e, se falhar, anote em qual passo ocorreu.

| Passo | Como fazer | O que deve acontecer |
|---|---|---|
| 1. Acesso | Abrir o endereço no Safari e passar pelas duas telas de acesso | O Access libera o endereço. O login do aplicativo abre a página inicial da conta correta |
| 2. Instalar | Abrir Compartilhar → Adicionar à Tela de Início e abrir pelo ícone | Ícone, nome e visual aparecem corretamente. A janela instalada recupera o acesso ou solicita entrar novamente de forma compreensível |
| 3. Registrar | Ditar em português pelo teclado do iPhone. Registrar um compromisso e conferir na Agenda | Texto pode ser revisado antes do envio. Aparece um único compromisso, com a data pretendida |
| 4. Sessão e atualização | Fechar, reabrir e atualizar o pacote com uma nova versão de teste | A conta correta permanece disponível. A versão nova abre após fechar as janelas antigas |
| 5. Offline | Habilitar a cópia local para um conjunto fictício, ativar modo avião, reabrir e salvar um rascunho | A tela offline abre, pede a senha local e preserva apenas o escopo autorizado. Após reconectar, o rascunho entra uma vez |
| 6. Privacidade | Sair e entrar na conta fictícia separada autorizada | A outra conta não exibe registros nem abre arquivos da primeira. A cópia local anterior não pode mais ser aberta |
| 7. Recuperação | Criar um backup cifrado e restaurar com a conta titular de teste | Documentos e fotos esperados são abertos. Repetir a restauração não duplica registros |
| 8. Notificações | Somente após autorização específica, instalar no iOS 16.4 ou posterior, permitir avisos, fechar o app e bloquear a tela | Texto genérico na tela bloqueada, aviso único, reagendamento e cancelamento respeitados e toque abre o destino previsto |

A fundadora precisa autorizar a criação dos dois recursos dedicados, indicar quem pode entrar, aprovar o texto de avisos e autorizar separadamente o teste físico de notificações. Antes da autorização de uso real, confirmar privacidade, instalação, autenticação, restauração, isolamento e regressões no iPhone.

### Revisão em largura de iPhone

A revisão local usou viewport de 390 × 844 pontos, toque emulado, movimento reduzido e conta fictícia. As capturas cobrem configuração inicial, Aurora, início, Agenda, Hábitos, Checklists e personalização. A navegação já limita sua altura em telas estreitas. O destaque de página fica separado do estado de passagem do ponteiro, e os controles de escolha offline têm área de toque de 44 px. Safari instalado, VoiceOver, ditado, tratamento de recortes da tela e downloads no app Arquivos entram no roteiro físico.

O pacote incorpora no service worker somente os arquivos estáticos da abertura offline. A instalação do cache não baixa páginas de login do Access nem respostas da API. A verificação de acesso no alias e nos endereços por hash continua sendo requisito do piloto.

Quando o piloto de notificações for autorizado, `MVO_PUBLIC_VAPID_KEY` permite incluir a chave pública VAPID no pacote para inscrever o aparelho. Sem essa opção, a tela não oferece inscrição. A chave privada e o emissor agendado pertencem a um ambiente separado.

O campo da Aurora aparece antes da ajuda. A usuária pode dizer o nome que escolheu para a assistente e pedir “como foi ontem?” ou “como foi essa semana?”. As respostas consultam os registros do período e usam regras locais. A ajuda expansível reúne exemplos e ditado.

### Identidade visual e navegação inferior

1. Em retrato e paisagem, confira o recorte da tela, a barra inferior e o indicador de início do iPhone. Todos os controles devem ficar alcançáveis.
2. Com VoiceOver, abra Menu, escolha uma categoria, navegue para um módulo e volte ao Início. Confira a leitura dos nomes e da aba selecionada. Oculte uma área de teste e confirme que ela deixa de aparecer sem apagar seus registros.
3. Abra a Aurora, ative o teclado e dite uma mensagem em português. Verifique se o campo e Enviar continuam visíveis, inclusive após girar o aparelho. Confira um registro, uma confirmação e uma correção. Saia da conta e confirme que a conversa anterior desaparece.
4. Percorra os cartões do Início com dados fictícios e confira os mesmos registros em Agenda, Hábitos, Hidratação e Evolução. Mude de tema, feche o aplicativo e confira as preferências ao reabrir.

### Aceitação dos fluxos desta rodada

| Fluxo | Ensaio físico com dados fictícios | Critério de aprovação |
|---|---|---|
| Fotos e PDFs | Abrir o aplicativo instalado, anexar uma foto a um registro e um PDF no acervo. Substituir a foto. Sair e entrar novamente. | A foto nova abre, o PDF permanece legível e a conta secundária recebe acesso negado. A foto anterior permanece retida sob a política provisória. |
| Cópia cifrada | Exportar a cópia integral com anexo, guardar no app Arquivos e restaurar em ambiente descartável com o mesmo titular. Repetir. | Os bytes dos arquivos e os vínculos são recuperados. A repetição preserva a cardinalidade dos registros. |
| Recuperação de senha | Usar uma conta fictícia e, depois de autorização, uma caixa de teste. Abrir o link no Safari, trocar a senha, tentar com a anterior e com a nova. Repetir com link expirado. | O painel permanece fechado durante a troca, a senha antiga falha, a nova autentica e o link vencido orienta novo pedido. O ambiente privado continua com cadastro público desativado. |
| Interface e acessibilidade | Usar iPhone em português do Brasil, VoiceOver e texto ampliado para escolher arquivo, selecionar humor e navegar pelo calendário de cuidados. | Os controles têm nomes compreensíveis, o foco fica visível, os formulários ficam fechados até a abertura e a barra inferior não encobre ações. Conferir o formato dos controles nativos. |
| Notificações fechadas | Após autorização específica, testar uma mensagem genérica, um reagendamento e um cancelamento com tela bloqueada. | Entrega única no horário, sem dados sensíveis na prévia. Cancelamento respeitado e toque abre o destino previsto. |

### Jornada contínua para esta rodada

Use a mesma conta fictícia durante a jornada. Entre, personalize a assistente e selecione as áreas. Dite dois registros numa mensagem, revise uma ação sujeita a confirmação e desfaça a ação errada. Crie um prazo de carreira e compare os detalhes com a Agenda. Busque na Biblioteca por palavra sem acento e combine com um filtro de situação. Registre uma saída e conclua um cuidado pelo checklist, conferindo que há apenas uma marca do hábito correspondente. Revise a semana, exporte a cópia, repita a restauração e tente abrir o mesmo acervo com a segunda conta. Registre problemas de toque, foco, leitura, duplicação ou persistência por etapa.

Antes de levar a prévia ao aparelho, acrescente a migração de importação anual e proteção de horários à pilha descartável do piloto. Rode primeiro o ensaio de duas sessões com a conta fictícia, incluindo replay após perda de resposta e reversão de um pacote longo. Consulte o [procedimento de importação](IMPORTACAO-PLANEJAMENTO-2027.md) e o [roteiro físico com VoiceOver](ROTEIRO-IPHONE-PESSOAL.md). O provisionamento gratuito do ambiente privado continua sujeito à autorização da proprietária.

Inclua a migração de projeção de recorrências na pilha isolada. A Agenda aplica a proteção a séries reservadas e a propostas que cruzam uma série no futuro, sem exigir abertura da janela de calendário. A homologação deve incluir horário local, séries com exceção, disputa entre duas sessões e restauração ou reversão após materialização. Autorize o ambiente privado antes de provisionar qualquer recurso.

Na candidata, valide também as consultas locais do planejamento e a confirmação ao mover prioridades. Se o dia tiver uma avaliação planejada, confirme que mudanças na rotina diária preservam a avaliação. Os resultados em Chromium e Postgres descartável antecedem o ensaio físico no Safari.

## Opção preferencial verificada em 18/12/2026

**Workers Static Assets no Workers Free, protegido pelo Cloudflare Access, com um novo Supabase Free.** A documentação atual permite proteger o endereço `workers.dev` inteiro, sem domínio próprio. O serviço permanece disponível sem um computador ligado. O Access restringe o acesso ao aplicativo e o Supabase exige uma segunda sessão, que identifica a conta e limita o banco e os arquivos por titular. A API pública do Supabase continua com autenticação e RLS; seu endereço e sua chave pública não substituem uma credencial administrativa.

O modelo [Wrangler de homologação](../deploy/wrangler.homologacao.jsonc) desliga endereços de prévia. A pasta indicada deve conter apenas o pacote estático de homologação. Preserve CSP, manifesto, ícones e service worker produzidos pelo build. Não reutilize o endereço ou o banco atual da produção.

Depois da autorização específica:

1. Confirme que o painel mostra Workers Free, Zero Trust Free e uma vaga no Supabase Free. Se o painel indicar cobrança, pare antes de criar o recurso. Prepare primeiro uma página neutra sem dados nem configuração do banco.
2. Ative **Access → Protect this Worker behind Access → All traffic**. Permita apenas os e-mails autorizados, sem bypass. Mantenha as URLs de versão desligadas e sem domínios adicionais.
3. Teste em janela anônima a raiz e caminhos diretos dos arquivos, incluindo manifesto, JS, service worker e arquivos de instalação. Todos devem exigir Access. Confirme também que endereços de versão estão desabilitados. Só então disponibilize o pacote funcional.
4. No novo Supabase, aplique o esquema no projeto isolado, feche cadastro público, use buckets privados e verifique a leitura anônima, o isolamento entre duas contas fictícias e a rejeição de arquivos de outro titular. Restrinja os redirecionamentos de autenticação ao endereço HTTPS autorizado.
5. Faça login no Safari e novamente a partir do ícone de tela inicial. Verifique reautenticação no Access, sessão do Supabase, cache offline, troca de conta e revogação. A persistência da sessão no ícone do iPhone ainda requer homologação física.

Workers Free documenta até 100.000 solicitações de Worker por dia e 20.000 arquivos estáticos por versão. Supabase Free informa 500 MB de banco, 1 GB de arquivos e possibilidade de pausa depois de uma semana sem atividade. A ativação real e a presença de vagas gratuitas dependem do painel da conta da proprietária. [Access para Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Endereços workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/) · [Supabase Free](https://supabase.com/pricing)
