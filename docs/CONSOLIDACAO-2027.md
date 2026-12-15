# Consolidação e homologação privada

## Desenvolvimento validado

Os quatro grupos tiveram cenários de aceitação em Supabase descartável com dados fictícios. Os testes usam duas sessões para a mesma conta e uma terceira sessão de outra conta. O cenário de consolidação reutiliza outubro para cruzar registros de produtividade, rotina, gestão pessoal e demais áreas. A prévia e o banco descartável não persistem como ambiente de homologação.

- **Offline.** A fila criptografada exige desbloqueio e declaração de dispositivo pessoal. A revisão reaplica a data original do rascunho. O envio confirmado usa um identificador estável; conflitos impedem a confirmação e mantêm o rascunho. Bloquear a fila impede uma revisão em andamento de voltar a mostrar seu conteúdo. Abertura sem rede lê a cópia cifrada de até 24 horas, após opt-in e senha. Exibe tarefas, hábitos e contagem da Agenda, e permite preparar rascunhos. Consultas completas aos demais módulos e persistência offline de anexos seguem em aberto.
- **Anexos.** O formato segmentado permite leitura de partes autenticadas individualmente. O adaptador local grava em arquivo temporário privado e publica o destino após a verificação. Destinos existentes permanecem intactos. A prova inclui um anexo fictício de 19 MiB; PDF, PNG e JPEG de até 10 MiB podem ser restaurados individualmente no documento autenticado em ambiente descartável. A cópia segmentada local continua limitada a 32 MiB. A restauração para outros tipos e volumes, o Safari físico e o backup unificado dos anexos do acervo seguem pendentes.
- **Tela estreita.** A navegação tem altura limitada e rolagem própria. As provas Chromium usam larguras de 360 e 390 px. Safari, VoiceOver, ditado e instalação física permanecem na homologação.

## Preparação da homologação

1. Selecionar um ambiente privado e persistente já autorizado, com autenticação, HTTPS, conta fictícia por avaliador e projeto de dados isolado. Nenhum provisionamento externo foi feito nesta rodada.
2. Validar a recuperação de sessão em dois navegadores, políticas de isolamento, exportação e restauração, retorno do serviço após reinício e cancelamento da fila de teste.
3. Executar instalação, ditado, acessibilidade e avisos em um iPhone autorizado. Conferir retrato, paisagem, VoiceOver, navegação por foco, app fechado, tela bloqueada, revogação e retomada de sessão. Registrar horários previstos e recebidos sem inserir dados privados. [Roteiro móvel](PILOTO-MOBILE.md) · [Roteiro de avisos](IPHONE-NOTIFICACOES.md)

### Ambiente persistente preparado para uma etapa autorizada

A referência reproduzível é a pilha local descrita por `test/integration/run-local.sh`: esquema sintético de `test/integration/local-schema.sql`, migrações em ordem, Auth, PostgREST e Storage. O script de CI termina com `supabase stop --no-backup`, portanto seu ambiente é descartável. Para homologação persistente, usar um projeto local com nome exclusivo e volume privado preservado entre reinícios, em máquina escolhida pela fundadora. Não reutilizar configuração do Supabase hospedado.

O servidor de prévia autenticado já aceita uma origem isolada de Supabase e chave pública via configuração de teste. Ele escuta no loopback nessa configuração. A chave administrativa fica restrita à preparação, separada do navegador e fora dos logs. A conexão do iPhone exige entrada privada autorizada e HTTPS confiável. Antes de convidar qualquer pessoa, testar uma reinicialização, fazer restauração em instância isolada, confirmar que outra conta não lê registros e remover o acesso de uma conta fictícia de teste.

## ChatGPT e IA externa

A documentação oficial verificada nesta execução descreve plugins personalizados no ChatGPT conectados a um servidor MCP remoto por HTTPS ou Secure MCP Tunnel. Testar com um túnel privado é uma opção documentada. A submissão de um plugin exige o endpoint público indicado pelo guia. Conta e políticas do workspace determinam a disponibilidade. O guia de autenticação prescreve OAuth 2.1 para ferramentas com dados de clientes ou escrita. [Conectar e testar](https://developers.openai.com/plugins/deploy/connect-chatgpt) · [Autenticação](https://developers.openai.com/apps-sdk/build/auth)

A ferramenta receberia somente os parâmetros da chamada e as permissões concedidas. A experiência no ChatGPT e a sessão do Minha Vida em Ordem são distintas. Nenhum dos recursos verificados concede acesso ao histórico ou à memória da conta ChatGPT ao nosso servidor. O gateway MCP da API Responses é outra integração, da aplicação para um modelo e suas ferramentas. Não é o mesmo caminho de disponibilizar um plugin no ChatGPT. [MCP na API](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)

A primeira prova deve usar dados fictícios, um recurso de leitura, autenticação revogável, privilégio mínimo e auditoria por conta. Validação de entrada, ausência de credenciais nas respostas e confirmação separada para futura escrita são critérios de aceitação. Nenhum endpoint, túnel ou plugin foi criado nesta rodada. [Segurança e privacidade](https://developers.openai.com/apps-sdk/guides/security-privacy)

O código de desenvolvimento mantém a interpretação local e os testes do gateway, com transporte simulado. Saúde, documentos e informações familiares privadas precisam continuar fora do envio. Autorização, escopos, retenção, provedor, orçamento, revogação e escrita mediada exigem uma decisão separada antes do piloto. Nenhum provedor foi ativado.

Em Backup, a inspeção segmentada aceita um manifesto cifrado e partes chamadas `parte-000.json`, `parte-001.json` e assim por diante. A ordem de seleção é livre. Partes ausentes, repetidas, extras ou modificadas são rejeitadas. A inspeção autentica e descarta cada bloco, sem publicar anexo nem enviar conteúdo ao servidor.

A mesma tela pode gerar uma cópia segmentada de arquivo local de até 32 MiB. Para o acervo, use o manifesto vinculado à conta, documento e objeto. O armazenamento recebe a versão autenticada somente depois de todas as partes passarem pela validação. A restauração repetida de bytes idênticos reaproveita o objeto e preserva o ID do documento. Um conflito no vínculo mantém os dados existentes; um objeto enviado antes de uma interrupção pode ser reaproveitado ao repetir o manifesto. Baixe individualmente as partes e mantenha o manifesto junto a elas.

Se a confirmação de sincronização se perder na rede, a fila consulta o identificador enviado e só retira o rascunho se encontrar a gravação. Um conflito de edição continua exigindo revisão explícita.

## Critérios para a meta de 1º de janeiro de 2027

1. Manter a suíte descartável verde e a versão pessoal reproduzível, com checkpoints menores.
2. Antes de usar dados pessoais, aprovar e ensaiar uma instalação privada persistente, restauração em conta isolada e recuperação após reinício.
3. Executar os roteiros físicos com conta fictícia e registrar os resultados de instalação, ditado, acessibilidade e avisos. A abertura offline integral e a restauração de anexos no acervo ficam explícitas na decisão de liberar.
4. Só liberar com autorização separada. IA externa e integração com ChatGPT podem permanecer desativadas na versão pessoal.

### Disponibilidade por plano do ChatGPT

O artigo oficial de disponibilidade consultado nesta rodada documenta MCP personalizado completo, com leitura e escrita, no ChatGPT Web para Business e Enterprise/Edu. No Business, criar e publicar depende de administrador ou proprietário; Enterprise/Edu também oferece delegação por RBAC. O artigo diz que a conexão de servidor personalizado não pode ser feita no aplicativo móvel. Isso não comprova que uma ferramenta já instalada possa ser executada pelo iPhone da fundadora. O plano e o workspace efetivos não estavam verificáveis nesta sessão. Para testar essa conta, é necessário que a fundadora confirme o plano e autorize um ensaio no Web e no iPhone com dados fictícios. Não foi criada conexão nem acessada a conta. [Disponibilidade e permissões](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)

Com R$ 0,00, a alternativa atual é instalar o próprio aplicativo via Safari após homologação privada, usar o ditado do teclado e manter a Aurora local. Uma futura prova MCP começaria com leitura revogável, escopo mínimo e dados fictícios. Escrita e execução no iPhone exigem ensaios independentes, confirmação de permissões e autorização.

### Opções de homologação persistente sem custo adicional

| Opção | Persistência e limites | iPhone e notificações |
| --- | --- | --- |
| Supabase local em computador disponível | Docker e volumes persistentes, limitados pelo disco local. Configurar Auth, banco e Storage privados, aplicar migrações só na instância isolada e guardar cópia cifrada. Serviço depende de o computador permanecer ligado. Energia, armazenamento e disponibilidade podem gerar custos futuros. | Exige HTTPS confiável e acesso restrito ao dispositivo. Para Web Push real, testar inscrição e saída de rede em piloto autorizado. O ambiente descartável continua com transporte simulado. |
| Projeto Supabase Free **novo e separado**, após autorização | A página consultada anuncia 500 MB de banco, 1 GB de arquivos, 50 mil usuários ativos mensais, 5 GB de egress e 5 GB de egress em cache. Projetos gratuitos podem pausar após uma semana sem atividade. O backend hospedado atual fica fora dessa opção. Será preciso decidir onde hospedar a interface privada e como fazer cópias, pois a tabela anuncia backups diários no Pro. | HTTPS privado da interface, login separado e instalação pelo Safari. O processamento persistente de avisos precisa de infraestrutura autorizada. Capacidade adicional, backups gerenciados ou processo contínuo podem exigir orçamento. |

A fundadora deve escolher a opção, aprovar o alcance de rede e usuários de homologação e autorizar separadamente os testes físicos. Nenhum ambiente, projeto, túnel ou emissor externo foi criado. [Limites oficiais do Supabase](https://supabase.com/pricing)

Checkpoint `4c50321`: 269 testes aprovados, com Supabase descartável e Chromium móvel. A prova restaurou um anexo do acervo no vínculo original e abriu a cópia offline após recarregar sem rede. A revogação local foi exercitada ao sair. Um aparelho desligado da rede não recebe revogação remota; por isso a cópia opcional expira em 24 horas e exige senha. [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49550464800)

## Proposta prioritária de homologação em nuvem, sem computador ligado

A combinação a validar após autorização é **Cloudflare Pages Free (prévia protegida pelo Access) + um projeto Supabase Free dedicado**. Servir somente o pacote da interface em HTTPS. Cada avaliadora passa pelo Access e entra com sua própria conta fictícia no Supabase. A interface recebe apenas a chave pública. As políticas por titular protegem banco e Storage mesmo se alguém conseguir baixar o código da interface. Senhas administrativas e chaves de assinatura permanecem no servidor.

- **Interface:** a prévia do Pages é pública por padrão. Ativar Cloudflare Access com lista de e-mails autorizados e verificar sem login tanto o endereço por hash quanto o alias da branch. O controle descrito nas configurações do Pages protege só as prévias; a raiz de produção não pode servir esta aplicação. Usar raiz sem conteúdo do app e verificar seu bloqueio ou ausência de conteúdo antes do piloto. Prévia antiga pode ser removida, portanto manter o alias autorizado ou recriar uma prévia quando necessário. A conta gratuita anuncia 500 builds por mês, 20 mil arquivos e 25 MiB por arquivo de interface. O Access gratuito é oferecido para equipes com menos de 50 pessoas. [Prévia protegida](https://developers.cloudflare.com/pages/configuration/preview-deployments/) · [Limites do Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Access](https://www.cloudflare.com/plans/zero-trust-services/)
- **Banco e arquivos:** o projeto Supabase Free separado oferece 500 MB de banco, 1 GB de arquivos, 50 mil usuários ativos mensais, 5 GB de tráfego e mais 5 GB em cache. A hospedagem pode pausar após uma semana sem atividade, portanto a alternativa é persistente, porém não tem disponibilidade contínua comprovada. Preparar retomada manual e cópias cifradas. Usar volumes/documentos fictícios e manter o projeto hospedado atual fora do ensaio. [Limites do Supabase](https://supabase.com/pricing)
- **Avisos no iPhone:** iOS 16.4 ou posterior, instalação na Tela de Início, HTTPS e permissão acionada pela pessoa. Para enviar com o app fechado, falta autorizar e homologar um emissor agendado em nuvem. Cloudflare Workers Free lista 100 mil requisições/dia e cinco agendamentos por conta, com limites de CPU. O emissor Node existente precisa de prova de compatibilidade e medição antes de selecionar esse serviço. O piloto pode começar com avisos internos e transporte simulado. [Web Push no iPhone](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) · [Limites de Workers](https://developers.cloudflare.com/workers/platform/limits/)

Antes de qualquer provisionamento, a fundadora precisa autorizar um projeto Supabase **novo**, o uso dessas contas gratuitas, os e-mails fictícios da lista e o piloto pelo iPhone. Validar o endereço protegido em sessão anônima, a sessão persistente, o isolamento entre duas contas e uma restauração. Custos futuros podem surgir se houver exigência de disponibilidade contínua, backups gerenciados, armazenamento adicional ou execução agendada acima dos limites. Não usar plano pago sem autorização.

### ChatGPT Plus no aplicativo do iPhone

Os guias oficiais consultados descrevem apps do diretório, cuja disponibilidade varia conforme o plano, a plataforma e o app. O guia de MCP personalizado completo, com leitura e escrita, lista Business e Enterprise/Edu no **ChatGPT Web** e informa que conectar um servidor personalizado não é possível no celular. Esses guias não confirmam um caminho oficial completo para consultar e atualizar este aplicativo pelo **Plus no iPhone**. Uma ferramenta existente no diretório não concede acesso aos dados do Minha Vida em Ordem. Não houve tentativa de conexão na conta da fundadora. [Apps no ChatGPT](https://help.openai.com/en/articles/11487775-apps-in-chatgpt) · [Disponibilidade de MCP personalizado](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)

A alternativa gratuita é a Aurora no aplicativo instalado pelo Safari, com o ditado do teclado e processamento local. Uma integração futura num plano e plataforma elegíveis deve iniciar com leitura fictícia e OAuth revogável; depois testar escrita com confirmação e controlar os escopos. MCP não concede acesso automático ao histórico nem à memória do ChatGPT.

### Limites do backup

O **backup integral unificado** reúne metadados, vínculos, fotos legadas e anexos referenciados no acervo. Seu teto atual é 18 MiB de anexos somados, além dos limites separados de 4 MiB para os registros do planejador e 44 MiB para o envelope cifrado. **32 MiB** é o limite para criar localmente uma cópia segmentada de **um arquivo**, sem upload; **10 MiB** é o limite **por anexo** da restauração autenticada de PDF, PNG ou JPEG no bucket privado atual. Dividir o backup em manifestos autenticados por conta permite ampliar o volume combinado sem aumentar esse limite individual; elevar o limite do bucket exigirá medição de memória e quotas em um projeto de homologação autorizado.

O checkpoint `a1cb7fd` passou com 271 testes, Chromium e Supabase descartável. A prova retirou de uma conta fictícia um PDF e o documento vinculado, interrompeu a restauração após carregar o anexo e retomou o processo. Repetição, vínculo, titular incorreto e inserção sem reserva foram conferidos. Os objetos preparados continuam privados; a reserva autoriza somente o caminho específico por 20 minutos. [Execução validada](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49553142709)

### Cópia integral em partes

A tela de backup oferece também um manifesto cifrado e uma parte cifrada por anexo, até 500 anexos. Cada parte contém o identificador da cópia, o caminho e a titularidade do manifesto. A restauração confere o conjunto completo antes da primeira gravação e relê cada parte durante a importação. O teto combinado de 18 MiB continua no formato de arquivo único. Os limites individuais de 5 MiB para foto de perfil e 10 MiB para os demais arquivos continuam aplicáveis. Os anexos já preparados permanecem privados para uma eventual retomada, e os registros são mesclados ao fim. A tela mantém os arquivos cifrados disponíveis para baixar durante a sessão, portanto o uso de memória e o fluxo Arquivos no Safari precisam de medição física antes do piloto.
