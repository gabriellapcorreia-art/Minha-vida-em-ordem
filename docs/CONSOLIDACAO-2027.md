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
