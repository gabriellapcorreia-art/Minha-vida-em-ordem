# Plano de desenvolvimento

- [x] Recuperar protótipo original e criar branch isolada.
- [x] Consolidar HTML e autenticação; perfil e fotos privadas.
- [x] Persistir agenda, hábitos, registros e compras no banco.
- [x] Implementar conquistas e temas.
- [ ] Testar isolamento entre usuários, sessão, armazenamento e regressões.
- [ ] Expandir módulos pessoais, estudos, finanças, projetos e documentos.
- [ ] Validar assistente IA, notificações, exportação e recuperação.
- [ ] Revisar publicação e privacidade antes de usar dados reais.

Não incluir dados pessoais ou segredos no repositório público. A branch principal permanece intacta durante o desenvolvimento. A meta de lançamento é 01/01/2027, sujeita aos testes e à viabilidade técnica.

## Protótipo 004 — 11 de dezembro de 2026

- Interface Rosé & Amora responsiva com visão geral, navegação por módulos, temas claro, escuro e automático e suporte à preferência de movimento reduzido.
- Entrada com e-mail e senha, verificação da sessão antes de acessar os módulos e limpeza da interface ao sair ou trocar de conta.
- Perfil com nome, foto privada, tema e fuso horário. Agenda com criação, edição e cancelamento por situação. Hábitos com checklist por data, histórico e desativação. Compras com quantidades, valores estimados e registro de compra. Pote das Conquistas com descrição, reflexão, foto e animação.
- Notas existentes mantidas em `test_notes`. A Aurora reconhece comandos locais para criar compromissos, concluir hábitos e adicionar compras. A IA ainda não está integrada.
- Os módulos de sessão, interface, datas e comandos, e persistência ficam separados em `src/`. A camada de dados da Aurora usa as tabelas `agenda`, `habitos`, `habitos_registros`, `compras`, `perfil`, `conquistas` e `test_notes`. As fotos usam os buckets privados existentes e URLs assinadas por cinco minutos.
- O esquema real foi consultado somente para leitura. Foram confirmados os campos, as chaves, as restrições, os privilégios e as políticas por proprietário. A API de agenda recusou a requisição sem sessão com HTTP 401. O SDK fixado e o endpoint de configuração do Auth responderam HTTP 200.

### Verificação

- Executar `node --test --test-isolation=none test/*.test.*` com Node.js 24, Playwright e Chromium disponíveis. O teste usa `/usr/bin/chromium` por padrão e aceita `CHROMIUM_PATH`.
- Cinco testes passaram. Cobertura de datas e horário de verão, comandos locais, paginação, troca de sessão, validação de imagens e fluxo no Chromium. O teste de navegador cobre senha inválida, entrada e saída, isolamento entre contas fictícias, notas antigas, perfil e temas, agenda, hábitos, compras, conquistas com foto, persistência após recarregar e layout em dois tamanhos de tela.
- O Chromium precisou ser lançado fora do sandbox de comandos, que bloqueava sua inicialização. Os testes de navegador interceptam o SDK e usam armazenamento fictício sem contatar o projeto real.
- Antes de publicar, validar entrada, CRUD permitido pelas políticas e uploads com duas contas de teste em ambiente autorizado. A confirmação do esquema e do acesso anônimo não substitui essa validação autenticada. Avaliar retenção de fotos sem vínculo em caso de falha após upload e revisar recuperação de conta, privacidade e comercialização.

## Revisão do Protótipo 004 — 11 de dezembro de 2026

### Concluído

- Corrigidos a leitura de perfis com fuso inválido e o retorno à data atual quando o fuso muda e a data selecionada do checklist se torna futura.
- Agenda com campos de data e hora separados, edição de dias inteiros sem preenchimento de horas, validação de início e fim e rótulos de situação.
- Checklist permite registrar as quatro situações já aceitas pelo Supabase. A desativação de um hábito mantém os registros anteriores.
- Áreas separadas em módulos e configuração por implantação para nome, título e módulos habilitados. O visual, os temas, as notas e os comandos locais existentes foram preservados.
- Prévia privada de avaliação com duas contas fictícias. O simulador usa dados locais no navegador; a prévia foi verificada em Chromium sem requisições externas.

### Verificação

- Os 11 testes da suíte passaram. A cobertura de navegador e unidade inclui o fluxo do 004, as mudanças na agenda e no checklist, a recuperação de perfil, a marca alternativa e as travas do executor de integração.
- O PostgreSQL embutido (PGlite) executa o esquema de teste com duas identidades. Valida CRUD completo de nota fictícia, bloqueio entre contas e para acesso anônimo, acesso aos seis outros módulos, vínculo de hábito e checklist e isolamento de caminhos nos dois buckets.
- O stack Supabase completo em Docker não iniciou porque o ambiente ficou sem espaço ao extrair as imagens. O simulador e o PostgreSQL embutido foram executados. A integração com os serviços reais de Auth, PostgREST e Storage está preparada e aguarda execução em um ambiente adequado.
- O projeto hospedado foi consultado somente para obter metadados do esquema. Nenhuma conta, nota ou foto foi criada nele. A execução hospedada requer autorização específica e duas contas fictícias confirmadas.

### Próximas etapas

- Confirmar o primeiro fluxo, os campos e as relações de metas, projetos, estudos e biblioteca. O plano menciona a expansão em alto nível. O registro modular está pronto para receber essas áreas quando seus requisitos forem definidos.
- Validar o executor HTTP com o stack Supabase completo e decidir se a integração hospedada será autorizada antes da revisão de publicação e privacidade.
- Consultar `docs/CONTINUIDADE.md` para requisitos, decisões, configuração por implantação e instruções reproduzíveis de testes.

## Revisão de sessão, experiência e preparação de produto — 11 de dezembro de 2026

- A área privada agora é limpa quando uma requisição identifica sessão rejeitada ou usuário alterado. Uma falha temporária de rede não encerra a sessão por si só. Ao voltar à aba, o aplicativo revalida a sessão.
- Navegação e gravação devolvem o foco ao título da área. A região de conteúdo sinaliza carregamento a tecnologias assistivas. Mensagens de validação próprias são exibidas, enquanto erros externos recebem texto genérico.
- Upload de fotos valida os bytes de identificação do formato após conferir extensão derivada, MIME e tamanho. A validação do cliente melhora o retorno do formulário. A política do bucket continua sendo a fronteira de acesso.
- Treze testes passaram em Node.js, Chromium e PGlite. A regressão cobre revogação de sessão, foco da navegação, restauração da tela de entrada e incompatibilidade entre a foto e seu tipo declarado. O `npm audit` das dependências declaradas não encontrou vulnerabilidades nesta execução.
- Pilha completa e compacta em Docker esbarraram no limite da área do driver `vfs`, inclusive com dados do PostgreSQL em memória. A suíte leve permanece disponível. O diagnóstico e as opções de ambiente estão em `docs/TESTES-DOCKER.md`.
- Reunidas as propostas de campos, estados, fluxos, relações e critérios de aceite para os quatro novos módulos em `docs/PROPOSTA-MODULOS.md`. O plano de preparação para comercialização está em `docs/COMERCIALIZACAO.md`. Essas propostas aguardam decisões de produto antes de virar telas, tabelas ou alterações no projeto hospedado.

## Implementação isolada do Planejador 2027 — 11 de dezembro de 2026

- Rotinas por período e checklists personalizados reutilizam compromissos da agenda e registros de hábitos. Itens avulsos têm marcação por dia.
- Metas possuem progresso manual, numérico e automático por tarefas ou hábitos, com histórico e vínculos. Projetos incluem ideias, etapas, tarefas, dependências, prioridades, responsáveis descritivos, prazos, orçamento e vínculo idempotente com agenda.
- Estudos organizam curso, disciplina e assunto e registram sessões, prazos, minutos, questões e avaliações. Biblioteca acompanha estados de leitura, páginas, percentual, avaliações, resenhas, citações, referências e metas anuais.
- Os novos módulos ficam restritos à prévia fictícia. A persistência é injetada, isolada por identidade no navegador e separada da inicialização padrão. Nenhuma tabela, conta ou registro foi criado no projeto hospedado.
- Suíte ampliada com regras de progresso, dependências, estudos, URLs, idempotência da agenda e fluxo dos cinco módulos em Chromium com duas contas fictícias. A integração completa ganhou um executor local reutilizável e configuração para runner Linux público do GitHub Actions.
- Regras assumidas, instruções para avaliação, limites da simulação e aprovações futuras estão em `docs/PLANEJADOR-ISOLADO.md`.

## Expansão privada — 11 de dezembro de 2026

- Responsáveis são referências privadas e rótulos. Sincronização de prazo, reagendamento, conclusão e cancelamento conserva um único compromisso por tarefa.
- Central financeira, Universo Antonella, Fitness, Beleza e autocuidado, Organização da casa e Central de documentos implementados na prévia com dados fictícios e operações tipadas para futura Aurora.
- Migração preparada para PostgreSQL descartável com RLS, vínculos de mesmo proprietário, chaves de deduplicação, dependências e agenda de tarefas, além de bucket privado de documentos sem exclusão definitiva pelo cliente.
- Os testes cobrem isolamento, agenda, arquivos assinados, cálculos e fluxos das novas áreas. Regras, limites da prévia e decisões futuras estão em `docs/EXPANSAO-PRIVADA.md`.

## Rotinas, bem-estar e evolução — 11 de dezembro de 2026

- A prévia ganhou Saúde, Desenvolvimento pessoal, Espiritualidade, Vida social, Viagens, Desejos, Evolução e uma página inicial com rituais diários.
- Lembretes recorrentes e exportação iCalendar com título genérico. Lembretes médicos refletem os horários registrados. O envio de push e as notificações nativas ficam planejados para avaliação posterior.
- A Aurora aceita resumo entre módulos e confirmação de reflexão privada, com histórico sem texto pessoal. Fontes oficiais e limites de ChatGPT e iPhone documentados.
- Backup restaurável do planejador com pré-validação por conta e mesclagem idempotente. Exportação legível separada dos registros legados, sem anexos.
- Migração aditiva para as novas coleções e fila futura de entregas, com isolamento e deduplicação verificados em ambiente descartável.
- Consulte [Rotinas 2027](docs/ROTINAS-2027.md) para requisitos, limites e decisões pendentes.

## Consolidação da Aurora — 11 de dezembro de 2026

- Diretrizes vigentes em [Aurora 2027](docs/AURORA-REQUISITOS.md). Em caso de conflito, prevalece essa especificação.
- Prévia com lotes locais validados, confirmação sensível, desfazer com controle de concorrência, memória editável por conta e balanços por período.
- Monitor determinístico com preferências e deduplicação, acionado durante a sessão independentemente de conversa. Persistência da memória, auditabilidade e fila preparadas em Supabase descartável.
- Integração com IA real, execução persistente de todos os módulos, worker com app fechado e canais externos continuam pendentes.

### Verificação da Aurora

- O GitHub Actions concluiu com sucesso os 41 testes e a integração no Supabase descartável. Os testes cobrem confirmação, rejeição atômica, deduplicação, desfazer com conflitos, configurações e memória isoladas, processamento sem conversa e bloqueio de acesso ao executor para o cliente. [Execução](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/48863101480)
- A prévia móvel foi conferida com conta fictícia e sem chamadas externas. O worker completo contínuo, a IA real e a entrega externa permanecem desativados.

## Personalização individual — 12 de dezembro de 2026

- Início por conta, com cartões de seleção de módulos, paletas, tema, nome e estilo de assistente e nível de proatividade.
- Áreas configuráveis, captura imediata, espaços opcionais por filho e memória autorizada aplicada em casos determinísticos.
- Migração aditiva de identidade, áreas próprias e filhos no ambiente descartável, adaptador de captura autenticada para homologação e cópia cifrada do planejador.
- [Personalização individual](docs/PERSONALIZACAO-INDIVIDUAL.md) e [comparação de modelos](docs/MODELOS-AURORA.md) definem o escopo, os testes e os próximos marcos.

### Verificação da personalização

- 48 testes passaram no workspace e no GitHub Actions. Chromium verificou três perfis fictícios com assistentes, paletas, temas e combinações diferentes, incluindo um perfil sem filhos e outro com dois espaços. Ocultar e reativar Finanças preservou o registro capturado, e áreas próprias permaneceram privadas. A integração do runner bloqueou vínculos entre contas no Supabase descartável. [Execução](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49003046352)
- A prévia móvel gravou uma despesa com um envio e sem chamadas externas. O teste mediu 74 ms do clique ao retorno, excluindo digitação e fala. O tempo total de uso ainda precisa de validação.

## Consolidação funcional — 12 de dezembro de 2026

- Adaptador autenticado do Supabase descartável para todas as coleções, com comparação de revisões e idempotência. Tabelas e buckets legados continuam nas rotas originais.
- Interface de prévia com dois modos. A prévia privada usa dados fictícios. O modo autenticado usa a instância descartável em loopback.
- Motor de verificação independente da conversa com fila, retentativa e suporte a ciclo contínuo no servidor. PWA com manifesto, service worker sem cache privado e opt-in de push em teste.
- Backup criptografado do planejador e das sete tabelas anteriores, com exportação de fotos vinculadas e mesclagem restaurável na mesma conta.
- Porta de modelo substituível e contrato de ferramentas autenticadas. Simulações verificam proposta tipada, escopos, confirmação e restrições de saúde.
- [Roteiro mobile e pendências](docs/PILOTO-MOBILE.md) · [Custos e viabilidade](docs/CUSTOS-FUNCIONAIS.md).

### Resultado da validação funcional

- 52 testes passaram no workspace e no GitHub Actions. O Supabase descartável validou Auth, PostgREST e Storage, duas sessões da mesma conta, isolamento de outra conta, gravação concorrente, renovação de sessão, restauração idempotente com foto e monitoramento sem navegador. A prévia autenticada também passou no Chromium. [Execução](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49007522068)
- A primeira execução terminou com erro genérico. A repetição com diagnóstico por etapa e tolerância a registros de alerta incompletos passou.
- A prévia privada ainda usa o simulador. A prova de uso manual com ditado, a entrega Web Push no iPhone físico, a integração de um provedor de IA e a cobertura de edição e conclusão via IA seguem pendentes.

## Primeira versão pessoal

- Expansão da interpretação local para PT-BR, operações catalogadas, áreas próprias, espaços dos filhos e ajustes confirmados da Agenda.
- Monitor com projeção de orçamento e sugestões por área. Emissor Web Push verificado em HTTPS local com receptor fictício.
- Limites de IA e reservas isoladas por conta, cópia criptografada com pré-validação de anexos, atualização manual entre dispositivos e contrato comercial sem cobrança.
- [Escopo, modelos e critérios do corpus](docs/PRIMEIRA-VERSAO-PESSOAL.md) · [Roteiro prático de iPhone](docs/PILOTO-MOBILE.md).

## Confiabilidade do piloto pessoal

- Transação de conversa no Supabase descartável para coleções do planejador e seis tabelas legadas, com CAS, RLS, replay e teste de falha em meio ao lote.
- Fila durável por dispositivo, ligação com o monitor e envio de texto genérico. Envio externo protegido por restrição de loopback nesta rodada.
- Revisão automática de versão no Início sem substituir edição ativa. Fila cifrada de comandos com desbloqueio explícito e revisão ao reconectar.
- Minimização de contexto externo, reserva de orçamento e protótipo de backup segmentado.
- [Matriz de funcionalidades, roteiro e bloqueadores do piloto](docs/PILOTO-PESSOAL-CONFIABILIDADE.md).

## Estratégia por grupos

- Grupo 1 em execução. Priorizadas correções contextuais de hidratação, checklists, lembretes vinculados à Agenda, horário de hábitos e resumo baseado em registros.
- Os grupos 2, 3 e 4 aguardam os critérios do Grupo 1. O plano privado gratuito, o roteiro para iPhone e as opções oficiais para ChatGPT estão documentados.
- [Matriz do Grupo 1 e homologação](docs/GRUPO-1-HOMOLOGACAO.md).

### Checkpoint de retomada · 13 de dezembro de 2026

- Base confirmada: `fb591ed` com 185 testes. Recuperados `583e085`, `d2d9581` e `55692e5`. O checkout da branch estava limpo e a cópia de trabalho coincidia com o remoto, exceto temporários locais do Supabase. A integração de `d2d9581` passou com 189 testes. [Execução](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49014864393)
- Grupo 1: interface e conversa recuperam itens arquivados de checklist sem perder as marcas por data. Validação compartilhada bloqueia título ou vínculo ativo duplicado. Prazo opcional de item avulso pode ser consultado e reagendado sem modificar marcas anteriores.
- Grupo 3: [especificação de Saúde Intestinal](docs/SAUDE-INTESTINAL.md), planejada após Grupos 1 e 2.
- Próximo passo exato: em \`src/planner/daily-commands.js\`, implementar “concluir checklist: Lista” para marcar, em um lote e somente na data selecionada, itens avulsos elegíveis e vínculos ativos com hábito ou compromisso do dia. Reaproveitar o registro original do vínculo, omitir itens já concluídos e abortar o lote se uma origem mudar. Adicionar teste de lista mista com um item fora da data e concorrência entre duas sessões.

### Conclusão em lote do Grupo 1

- O checklist de uma lista agora prepara um lote atômico que ignora itens já concluídos e fora da data e valida a lista, os itens e os vínculos antes da gravação. A conversa aceita lista explícita, exceção com contexto e correção de situação. A reabertura individual mantém o histórico. A compensação integral foi adicionada para lotes mistos de situação de checklist, hábito e Agenda. Lotes com outros tipos de escrita ainda exigem correção individual.
- Próximo ponto: Agenda. Definir identidade estável da série e da ocorrência, preservação de ocorrências registradas e regras distintas de edição da série ou do compromisso.

### Agenda recorrente

- No modo autenticado, séries finitas diárias ou semanais gravam até 16 ocorrências em lote com identidade da série e data original. Arquivamento e reativação mantêm o ID do compromisso. Alterar uma ocorrência cria uma exceção. Renomear a série preserva ocorrências passadas, concluídas e exceções.
- Próxima tarefa: ampliar alterações de série além do título e validar mudança de horário sem deslocar ocorrências concluídas. A seguir, ligar a frequência de hábitos e as ocorrências de lembretes ao calendário diário.

### Frequência dos hábitos

- Hábitos aceitam frequência diária, semanal, alternada, dias específicos e intervalo. A regra ganha uma data de início e os resumos consultam a regra vigente em cada dia. A edição manual conserva a fase de implementação, consolidação ou manutenção, e o checklist do dia respeita a programação.
- Próximo ponto: conciliar cada ocorrência elegível de lembrete com a fila persistente, descartando entregas canceladas, concluídas ou fora da janela e atualizando a hora sem duplicar a inscrição.

### Fila de ocorrências e validação

- O monitor em loopback reconcilia hoje e amanhã por dispositivo, lembrete e dia. Conclusão, falta de autorização, cancelamento e arquivamento retiram entregas pendentes. Mudança de hora atualiza a ocorrência ainda sem tentativa e conserva o atraso das retentativas existentes.
- A próxima execução deve ampliar a série de Agenda para alteração de horário, cancelamento e arquivo do conjunto, cobrindo exceções e histórico. Em seguida, colocar revisão e reversão integral de lotes mistos no histórico antes de marcar o Grupo 1 como concluído.

- Ajuste de validação final: o reagendamento da série altera a hora comum das próximas ocorrências, mantendo duração, exceções e dias originais. O importador aceita backups anteriores às colunas de série e frequência. O teste mobile autenticado passou a criar uma série pela interface.
- Próximo ponto exato: adicionar compensação atômica de um lote misto no histórico, validando os valores atuais das origens e restaurando as marcações anteriores sem apagar o histórico. Em seguida, validar uma semana completa em duas sessões com o relógio controlado, fila de lembretes e alteração concorrente.


### Compensação do checklist em lote

- O histórico pode desfazer lotes mistos de conclusão, desde que as marcações e compromissos ainda coincidam com os resultados gravados. A mudança usa a mesma transação de escrita, preserva o evento de auditoria e restaura uma marca nova de hábito para “sem registro”.
- Próximo ponto exato: em `test/integration/persistent.mjs`, converter a semana fictícia em um teste com dois clientes autenticados e relógio controlado. Combinar rotina noturna, série com exceção, hábitos fora da programação, cancelamento de lembrete e restauração de uma sessão. Medir a consistência dos resumos ao final de cada dia.

- A semana fictícia foi incluída na integração autenticada em duas sessões: dois checklists diários, recorrência com exceção, situações realizadas e não realizadas, correção retroativa, reautenticação, conflito de checklist e balanço por dia.
- Após validar este checkpoint, o próximo bloco é ligar sugestões de mudança de lembrete do hábito a confirmação explícita, com rastreio da regra anterior. Permanecem pendentes a edição do padrão de toda uma série, recorrências além do limite finito atual e a validação física das notificações.

### Adaptação de lembretes de hábitos

- A sugestão é local, requer fase de consolidação ou manutenção definida pela pessoa, pelo menos 28 dias de existência e cobertura mínima de registros. Separa falta explicitamente registrada de ausência de informação.
- A tela da Aurora mostra a regra atual e a proposta, aceita confirmação, recusa, adiamento de 14 dias, personalização e restauração. A trilha registra decisões, e a fila de testes respeita a regra por ocorrência. Desativar a notificação preserva a programação e o histórico do hábito.
- Próximo ponto: armazenar regras abertas da Agenda e materializar somente uma janela próxima com identidade estável por data original. Manter compatibilidade com séries finitas existentes.

### Agenda com regras por janela

- Séries mensais, anuais, abertas, com intervalo, dias específicos, término por data ou quantidade além de 16 são armazenadas como regras. A Agenda materializa uma janela de 31 dias, com IDs estáveis, e o monitor em loopback projeta as mesmas datas sem precisar abrir a interface.
- Edição de hora, título e estado passa a criar uma versão com vigência. As consultas mantêm histórico e exceções materializadas. Datas mensais inexistentes e 29 de fevereiro em anos comuns são pulados sem consumir a contagem. Séries finitas legadas continuam no formato anterior.
- [Roteiro de testes físicos no iPhone](docs/IPHONE-NOTIFICACOES.md). Depende de autorização, sem envio externo nesta etapa.
- Próximo ponto exato: evoluir o formulário de edição da regra para frequência, intervalo, dias e encerramento, reconciliando ocorrências futuras já materializadas e explicitando o alcance da revisão. Valide também a resolução de conflitos em envios concorrentes e a leitura quando a série começa fora da janela atual.

- A edição versionada da Agenda aceita alteração de padrão, intervalo, dias e encerramento, com data de vigência na interface. A reconciliação atualiza ocorrências futuras que já existiam fora da janela sem recriar IDs ou alterar exceções.
- Próximo ponto exato: migrar opcionalmente uma série finita anterior para o formato versionado, reaproveitando os IDs existentes, com prévia do alcance e confirmação. Exercitar a edição de uma ocorrência antes e depois da migração, inclusive quando existe lembrete vinculado.

- Séries finitas anteriores podem ser adotadas por uma regra versionada com autorização explícita na Agenda ou na Aurora. A reconciliação reaproveita o ID legado pela data original, preservando vínculos e exceções.
- Ajuste da regressão mobile: a seleção de repetição usa rótulo exato para distinguir o seletor da regra e o campo de intervalo.
- Próximo ponto: ampliar a confirmação e evidência das alterações de série em iPhone e validar uma sessão completa na homologação privada. Concluir o teste de disparo real apenas após autorização.

- Lembretes vinculados ao identificador da série agora derivam sua entrega da ocorrência individual. O servidor usa identidade por lembrete, ocorrência e data e cancela as entregas pendentes quando a série é cancelada.
- Próximo ponto após a integração final do Grupo 1: começar Metas e Projetos pela camada de comandos da Aurora. Preservar ficha de progresso, vínculos Agenda–Tarefas e confirmação antes de alterar prioridades ou prazos.

### Grupo 2 · primeira entrega de Metas e Projetos

- A Aurora prepara cadastro, consulta, edição e mudanças de situação de metas, projetos e tarefas. Lotes podem criar um projeto, vinculá-lo à meta e gravar tarefa com prazo na Agenda usando o mesmo ID. Mudanças de prazo e prioridade exigem confirmação. Dependência aberta bloqueia conclusão.
- A consulta distingue progresso manual de cálculo por tarefas. Balanços semanal, mensal e anual contam eventos com data registrada. As telas anteriores seguem disponíveis.
- Próximo ponto exato: implementar rascunho de plano orientado por objetivo, com decomposição em etapas e estimativa de recursos, sem efetivar mudanças até aprovação. Depois ampliar consulta retrospectiva, histórico e sugestões de atraso de projetos antes de passar para Estudos.

- A Aurora também apresenta rascunho de até cinco etapas dependentes para uma meta. O plano só grava após aprovação e deixa em branco recursos, responsáveis e prazos que a usuária não definiu. Vincular hábitos permite progresso calculado a partir de conclusões registradas. A consulta de projeto mostra atrasos e sugere revisão sem alterar dados.
- Próximo passo exato do Grupo 2: ampliar histórico de conclusão e reabertura sem substituir datas anteriores, e incluir correção de lançamentos de progresso com motivo e trilha de auditoria. Depois validar relatórios históricos antes de avançar a Estudos.

- Correções de progresso manual acrescentam uma versão ligada ao registro original. Corrigir um dia anterior não desloca o progresso atual de um dia posterior. Conclusões e reaberturas pela Aurora têm trilha datada, usada nos balanços.
- Próximo ponto exato: em `src/planner/goals.js`, distinguir original e correção na lista visual de lançamentos, com filtro por período. Em `src/planner/productivity-commands.js`, ampliar o painel de prazos para sugerir redistribuição de etapas conforme dependências e orçamento sem aplicar alterações. Validar pela interface e pela conversa e só então passe para Estudos.

### Grupo 2 · histórico e redistribuição

- O histórico visual de Metas marca originais, correções e itens substituídos. Aceita intervalo de datas.
- A Aurora propõe replanejamento de tarefas atrasadas por horário e duração informados, considerando Agenda, prazo do projeto, ordem de dependências, prioridade e orçamento previsto. Grava após confirmação.
- Próximo ponto: estudar e registrar sessões na Aurora, mantendo ausência de registro distinta de falta e deixando a seleção ambígua para esclarecimento.

- Estudos aceita cadastro da hierarquia pela Aurora, captura explícita de duração e questões, consulta mensal e revisão espaçada mediante aprovação. Os lembretes são reaproveitados por sessão e intervalo. Ao reorganizar um dia perdido, a proposta move apenas revisões pendentes, sem criar sessão ou resultado fictício.
- Próximo ponto: Biblioteca, com edição de páginas, percentual, avaliação, histórico e seleção inequívoca do livro.

- Biblioteca distingue livro ativo de referência ambígua. Comandos registram páginas, percentual independente, duração, avaliação e conclusão. O histórico registra correções, e a interface inclui formato, gênero, pausa e metas mensais.
- Próximo ponto: ampliar balanços por período e recuperar conquistas da conta sem contabilizar itens arquivados.

- Evolução e Aurora aceitam trimestre; o painel também oferece dia e comparação com a mesma extensão do período anterior. Leituras concluídas são contadas pelo registro do livro. Campos de hábito distinguem ausência de registro de fora da programação.
- O Pote aceita registro retroativo, edição, vínculo e arquivamento. O filtro mensal/anual e a animação opcional preservam a identidade visual. Fotos continuam nos buckets privados.
- Próximo ponto: validar um mês autenticado com correções, ausência, revisões, leitura, conquistas e propostas aprovadas ou recusadas em duas sessões antes de encerrar o Grupo 2.

- A Aurora também agenda prova, trabalho, aula ou atividade com data/hora informadas e vínculo ao assunto. Permite classificar assunto e vinculá-lo a uma meta. Reorganizar revisões evita escolher um dia já ocupado por outra revisão do mesmo assunto.
- O cenário integrado de abril de 2027 usa duas sessões e inclui projetos, divergência concorrente, revisão, leitura, correções e conquistas retroativas. A liberação para uso real continua pendente.
- Próximo ponto exato: separar formação, certificados, candidaturas e oportunidades em Estudos, com vínculo privado à Central de Documentos. Validar criação, edição, consulta e arquivamento na interface e na Aurora antes de considerar o Grupo 2 concluído.

- Formação e carreira usa coleção privada em Estudos, com formação, certificado, currículo, candidatura e oportunidade. A interface e a Aurora cadastram, consultam, editam, arquivam e vinculam documentos privados sem duplicar o arquivo.
- Próximo ponto exato: validar o calendário de revisões com disponibilidade da Agenda para o mês todo e apresentar antecipadamente os conflitos do replanejamento. Em seguida, oferecer retrospectiva mensal de conquistas e comparação mais abrangente de evolução antes de fechar o Grupo 2.

- Metas aceitam horizonte mensal, trimestral ou anual e relação com uma meta maior, sem permitir ciclo. A comparação de evolução inclui conquistas. Revisões remarcadas respeitam dias com compromissos já lançados na Agenda.
- A regressão mobile passou a selecionar o controle de período dentro do próprio cartão, distinguindo-o dos rótulos das comparações.
- Ponto exato para retomar após a validação: em `src/planner/project-replan.js` e `productivity-commands.js`, somar despesas já vinculadas ao projeto sem copiar registros nem confundir custo previsto com realizado. Adicionar teste concorrente em que o orçamento muda antes da aprovação. Depois, ampliar a organização de aulas e conteúdos e o contexto conversacional de Biblioteca.

- Projetos consulta despesas realizadas e documentos já existentes pelos vínculos da conta. O replanejamento compara custo previsto e gasto realizado separadamente. Uma nova despesa vinculada invalida a aprovação anterior.
- Ponto exato seguinte: acompanhar aulas e conteúdos em Estudos como itens próprios, acrescentar histórico de notas por avaliação e oferecer à Aurora contexto de livro explícito com possibilidade de revisar a escolha. Depois validar os fluxos no mesmo cenário mensal conservando o Grupo 3 em planejamento.

- Aulas e conteúdos têm origem no assunto, e cursos e disciplinas podem ser renomeados ou arquivados mantendo o histórico. A Aurora permite selecionar explicitamente um livro por título para a conversa em curso.
- Próximo ponto exato: criar avaliações independentes com situação, nota e histórico de revisão no domínio de Estudos. Usar os IDs de Agenda para compromissos já vinculados e comparar notas por período. No Pote, ampliar retrospectiva por categoria e vínculos de carreira, sem criar conquistas automaticamente. Só avançar ao Grupo 3 após fechar essas pendências do Grupo 2.

### Retomada após interrupção

- O remoto continha oito commits após o checkpoint de 210 testes. A cópia local também continha aulas, conteúdos e contexto de leitura ainda sem commit. A CI mais recente parara no texto do estado vazio do Pote, antes da integração. A mensagem inicial voltou a ser exibida quando nenhum filtro foi aplicado.

- O checkpoint de recuperação `0ee2669` passou no GitHub Actions, incluindo Chromium e Supabase descartável. O cenário mensal foi verificado com duas sessões fictícias.
- Estudos ganhou avaliações privadas independentes das sessões, com situação, nota, escala, comparação mensal e histórico de correções. A Aurora exige confirmação para revisar uma nota ou cancelar uma avaliação. O vínculo referencia o mesmo compromisso de Estudos na Agenda, sem criar outro. A migração inclui avaliações no workspace privado e no backup existente.
- Próximo ponto exato: ampliar a retrospectiva por categoria e permitir vínculos com registros de carreira no Pote. Em seguida, completar gráficos e fluxos restantes de Estudos e Biblioteca e repetir a validação integrada antes de encerrar o Grupo 2.

- A retrospectiva do Pote agrupa conquistas ativas por categoria no período informado, na interface e na Aurora. O vínculo de carreira usa o registro existente com o mesmo isolamento dos demais vínculos.
- Próximo ponto exato: ampliar a comparação de evolução com séries semanais no mês, ligando dados de Metas e Projetos ao balanço; depois completar pela interface a edição de título, assunto e prazo, reagendamento e cancelamento das avaliações de Estudos. Validar via Chromium e no cenário mensal com duas sessões antes de passar ao Grupo 3.

- O painel mensal de Evolução mostra a duração de estudos por semana e inclui metas concluídas, lançamentos vigentes de progresso, projetos, tarefas e atrasos atuais. A Aurora compartilha os critérios do painel e distingue ocorrências de hábito sem registro das que estavam fora da programação. As conclusões são contadas pelas datas registradas e as correções de progresso substituem o lançamento na contagem sem apagar o histórico.
- Próximo ponto exato no Grupo 2: em `src/planner/study-assessments.js`, completar edição de título, assunto, vínculo e prazo na interface, com cancelamento e reagendamento revisáveis. Validar alterações concorrentes do vínculo à Agenda, depois completar as metas mensais de leitura e repetir o mês completo. Saúde Intestinal permanece na sequência do Grupo 3.

- Avaliações previstas podem ser corrigidas, reagendadas ou canceladas na interface e na Aurora. Em avaliação vinculada, a mesma transação preserva o ID do compromisso e aplica a nova data ou o cancelamento, desde que a Agenda permaneça na versão revisada. Uma alteração concorrente aborta o lote.
- Próximo ponto exato: em `src/planner/library.js` e `src/planner/reading-commands.js`, completar metas mensais de leitura com a mesma contagem de conclusões datadas usada na meta anual. Validar prevenção de dupla contagem com o hábito vinculado e cobrir o fluxo pela interface e pela Aurora no cenário mensal. A homologação externa e o piloto continuam separados dos testes descartáveis.

- A interface já oferecia metas mensais de leitura. A Aurora agora cadastra e consulta metas de mês ou ano, exige aprovação para alterar uma meta existente e responde à contagem mensal. Interface e Aurora usam a mesma regra de livros únicos com conclusão datada até hoje.
- Próximo ponto exato no Grupo 2: vincular opcionalmente o livro ao hábito de leitura pelo identificador, sem criar conclusão de hábito por inferência. Validar a atualização de ambos em uma única mensagem explícita e confirmar que o balanço conta um livro, um hábito e seus registros de origem. Revisar as operações restantes de carreira e Estudos antes de encerrar o Grupo 2.

- Biblioteca pode referenciar um hábito ativo existente, pelo formulário ou pela Aurora. O vínculo sozinho não marca o hábito como realizado. O cenário autenticado verifica ausência de marcação automática, seguida de progresso de leitura e conclusão de hábito explicitamente solicitados no mesmo lote.
- Próximo ponto exato: completar o planejamento de aulas e atividades por disponibilidade semanal em `src/planner/study-commands.js`, garantindo que a Aurora apresente uma proposta antes de reagendar e mantenha dia sem estudo separado de dia sem registro. Revisar também operações de carreira e cobertura integrada de fotos no Pote antes de avaliar o fechamento do Grupo 2.

- Estudos passou a distinguir o dia explicitamente informado como sem estudo de lacunas no histórico. O registro original permanece auditável quando uma sessão retroativa corrige o balanço. A proposta de revisão rejeita uma marcação ou revisão conflitante inserida antes da aprovação.
- Próximo ponto exato: completar o planejamento semanal de aulas e atividades por disponibilidade em `src/planner/study-commands.js` e na interface de Estudos. A proposta deve mostrar origem, prazo e novos horários antes da aprovação. Exercitar o fluxo em duas sessões e revisar cobertura de fotos no Pote e operações de carreira antes de fechar o Grupo 2.

### Grupo 2 · Planejamento semanal e fechamento

- Estudos propõe blocos da semana pela disponibilidade informada, desconta eventos, trabalho e ocorrências recorrentes da Agenda, respeita limites diários e prazos e apresenta itens com dados faltantes. Dificuldades, avaliações e prioridades registradas orientam a ordenação. A aprovação grava blocos nas origens sem criar sessões realizadas ou duplicar compromissos. O plano compara a Agenda imediatamente antes da gravação e verifica as versões do planejador na transação. Alterações concorrentes do calendário exatamente entre a leitura e a gravação permanecem uma janela de concorrência.
- Próximo ponto exato: consolidar os fluxos de Carreira e o ciclo das fotos do Pote, aplicando a privacidade existente e ampliando o cenário mensal descartável.

- Pote permite remover a associação da foto sem apagar o registro. A troca grava um novo objeto privado, sem sobrescrever anexos existentes. As cópias atuais incluem os arquivos referenciados no momento da exportação, inclusive fotos de conquistas arquivadas. Objetos anteriores ficam privados no Storage e não são apagados automaticamente. A cobertura exercita visualização móvel, troca em segunda sessão, remoção, arquivamento, isolamento e recuperação byte a byte de foto vinculada.

- Carreira registra experiências, competências, qualificações, cursos, objetivos e entrevistas além das categorias anteriores. Liga referências existentes de Metas, Estudos, Documentos e Conquistas. Agenda e reagenda o acompanhamento usando o mesmo compromisso autenticado, e o lembrete do prazo acompanha alterações e arquivo. Os estados profissionais registram acompanhamento interno.
- Próximo ponto exato: conferir a matriz de aceitação do Grupo 2 com a validação integrada destes checkpoints. Completar os fluxos que permanecerem pendentes antes de ativar o Grupo 3.

- Revisões incluídas no planejamento semanal mantêm a data mínima do espaçamento e atualizam seu lembrete existente. A Aurora identifica “essa matéria” quando há uma única matéria com prova registrada na próxima semana. Se houver várias, pede o assunto. A aprovação perde validade quando um horário já passou.
- A [matriz de aceitação do Grupo 2](docs/GRUPO-2-ACEITACAO.md) reúne o escopo testado e os pontos ainda funcionais. Próximo ponto exato: em `src/planner/reading-commands.js`, completar a edição conversacional de metadados, resenhas e citações da Biblioteca com confirmação para substituições. Depois validar a linha do tempo de Carreira no fluxo autenticado e retomar a proteção transacional da proposta semanal.

- A Aurora edita autor, gênero e formato, registra resenhas e consulta ou guarda citações privadas da Biblioteca. A substituição de metadados existentes ou de uma resenha exige confirmação. O cenário mensal exercita o registro em lote e leitura em outra sessão.
- Próximo ponto exato: ampliar em `src/planner/career.js` a linha do tempo de candidaturas e oportunidades com entrevistas e retornos independentes. Na sequência, fechar a proteção transacional do plano semanal e repetir a cobertura da matriz antes de seguir ao Grupo 3.

- Candidaturas e oportunidades têm linha do tempo de entrevistas e retornos independentes, consultável na interface e na Aurora. Cada entrevista mantém seu próprio vínculo com a Agenda. O arquivamento preserva o acompanhamento, e as regras impedem vínculos que formariam ciclos.
- Próximo ponto exato: tornar a verificação de colisões entre o planejamento semanal de Estudos e a Agenda uma garantia do banco descartável no mesmo commit, incluindo inclusões concorrentes. Depois executar o cenário da matriz de aceitação com os itens de interface ainda abertos.

- A aprovação autenticada de Estudos compara a versão da Agenda na mesma transação que grava o plano. As escritas da Agenda e a validação usam um bloqueio por conta. Uma nova ocorrência que muda a versão reverte o plano integralmente, mesmo quando a checagem do cliente é ignorada. Também foi corrigida a devolução do rascunho à interface após salvar a disponibilidade.
- Próximo ponto exato: validar um ciclo completo de Carreira pela interface móvel autenticada e implementar edição de janelas múltiplas e limites de disponibilidade no formulário semanal. Em seguida, concluir a cobertura de Metas, Projetos, Biblioteca e Evolução listada na matriz do Grupo 2.

- A disponibilidade de Estudos aceita janelas independentes no mesmo dia, editáveis ou removíveis sem alterar as demais. O limite diário é compartilhado entre essas janelas, e o limite de hoje prevalece quando informado. O backup valida especificamente janelas e blocos de estudo, preservando a rejeição de objetos arbitrários.
- Próximo ponto exato: exercitar as janelas de Estudos e o ciclo de acompanhamento de Carreira pela interface móvel autenticada. Em seguida, revisar correções de citações e os vínculos de Metas e Projetos no cenário mensal da matriz de aceitação do Grupo 2.

- A verificação móvel autenticada cobre duas janelas no mesmo dia, remoção independente, cadastro de entrevista, lembrete, compromisso e arquivamento, além de upload visual e remoção da referência de foto. A imagem sintética usada pelo teste agora tem um PNG íntegro para permitir a verificação real de decodificação.
- Próximo ponto exato: completar correção e arquivamento de citações em `src/planner/reading-commands.js` e `src/planner/library.js`. Depois revisar vínculos de Metas e Projetos no cenário mensal, sem antecipar a implementação do Grupo 3.

- Biblioteca corrige e arquiva citações pela interface ou pela Aurora. O texto anterior e a página permanecem na trilha de auditoria, e a consulta de citações ativas omite os arquivos. Alterações pela Aurora exigem confirmação.
- Próximo ponto exato: em `src/planner/goals.js` e `src/planner/projects.js`, cobrir pela interface os vínculos e as correções concorrentes que a matriz já cobre pela Aurora. Em seguida, validar os balanços mistos e o fechamento funcional do Grupo 2 antes de avançar para Finanças.

- Metas corrige lançamentos pela própria interface, com o mesmo histórico e a mesma proteção de concorrência da Aurora. Edições de metas e projetos protegem a versão aberta. Na prévia autenticada, a edição de tarefas grava também o compromisso na mesma transação e mantém o ID ao remover prazo, cancelar ou reagendar.
- Próximo ponto exato: verificar a matriz do Grupo 2 com os cenários móveis autenticados de Metas, Projetos, Carreira e Conquistas. Completar previsões e retrospectivas de Evolução para um período com registros mistos. O Grupo 3 continua condicionado ao fechamento funcional deste grupo.

- Ao mover o horário da tarefa vinculada, a Agenda mantém a duração explícita do compromisso, se houver. A verificação móvel procura o estado arquivado no cartão de Carreira, sem confundi-lo com a opção no formulário.

- A edição autenticada de tarefas devolve o registro como persistido pelo Supabase, para que a próxima edição use a mesma versão confirmada pelo banco.

- O checkpoint de código `81db903` passou com 233 testes no GitHub Actions, com prévia mobile autenticada, backup com foto e cenários de uma semana e um mês em duas sessões. A validação confirmou duração e versão da tarefa vinculada no Supabase descartável.
- Próxima retomada em `src/planner/evolution.js` e no cenário mensal: comparar períodos mistos de registros de Metas, Projetos, Estudos, Carreira, Biblioteca e Conquistas, com ajustes de plano avaliados a partir de dados efetivos. Depois fechar os pontos de interface da matriz e só então começar Finanças no Grupo 3.

- Grupo 2: a Aurora e Evolução compartilham comparações dos cinco períodos. Carreira pode cancelar e reagendar pelo mesmo vínculo da Agenda, e Estudos indica explicitamente quando as janelas registradas não comportam as pendências. A cobertura autenticada e a matriz continuam sendo os critérios de fechamento.
- A política provisória de anexos foi preservada. As alternativas para aprovação estão em [Retenção de anexos](docs/RETENCAO-DE-ANEXOS.md).

- As três pendências da retomada do Grupo 2 foram concluídas no escopo de desenvolvimento e passaram no GitHub Actions. As evoluções adicionais da matriz, a homologação e o iPhone continuam no planejamento. Próximo bloco iniciado: Finanças, separando compras, pagamentos e estornos e conciliando projeções com os saldos informados.

### Grupo 3 · Primeiro bloco de Finanças

- A Central e a Aurora separam as esferas pessoal e empresarial, o saldo bancário informado, o limite cadastrado e o fluxo previsto. As parcelas são repartidas em centavos. Compras vinculadas à fatura compõem a dívida, estornos reduzem o valor em aberto e pagamentos efetivos reduzem caixa e dívida uma vez. O cálculo projeta parcelas futuras sem gravar lançamentos adicionais.
- A Aurora consulta recebíveis do mês, faturas em aberto, vencimentos da semana, saldo e projeção de três meses. O registro interno de pagamento, estorno e correção de valor exige confirmação e preserva a origem. O caixa parte do saldo informado no fim do dia, com movimentos posteriores vinculados à conta; movimentos sem conta são sinalizados.
- Próximo ponto exato: validar o primeiro bloco em duas sessões, implementar ciclo automático de competência por fechamento/vencimento, reconciliação de recebíveis e pagamentos parciais, orçamentos por categoria e histórico de saldos. Continuar então aos demais módulos do Grupo 3, mantendo Saúde Intestinal na ordem definida.

- A Aurora também registra receita efetiva e compra parcelada a partir do cartão, após confirmação. A competência representa o mês do vencimento. O cálculo usa a data da compra e os dias de fechamento e vencimento cadastrados e reaproveita a fatura da competência. O teste exercita duas compras no mesmo lote e uma compra empresarial gravada em ambiente autenticado.
- Próximo ponto exato: reconciliar valores a receber com liquidações efetivas e contas bancárias, incluindo pagamentos parciais, sem contar a obrigação e o depósito como duas receitas. Depois acrescentar limites por categoria e verificar projeções com renegociação e alterações retroativas.

- A conciliação de uma obrigação permite registrar recebimento ou pagamento efetivo total ou parcial, com data e conta. A projeção inclui apenas o restante da parcela, e o caixa inclui apenas o movimento efetivamente vinculado. O histórico da obrigação é preservado e o valor acima do saldo da parcela é rejeitado.
- Próximo ponto exato: orçamentos por categoria e competência em Finanças, com comparação entre compromissos, realizado e projeção. Depois revisar assinaturas e renegociações e avançar para Universo dos Filhos, mantendo Saúde Intestinal na sequência.

- Finanças oferece orçamento por categoria, esfera e competência, com edição e consulta autenticadas. O painel separa realizado, previsto, comprometido no cartão e estornos categorizados. O pagamento da fatura não é contado novamente como gasto da categoria. Estorno sem categoria permanece na fatura e não é redistribuído automaticamente.
- Próximo ponto exato: em `src/life/finance.js`, revisar o horizonte de recorrências, saldos históricos após renegociação e encargos explícitos. Depois concluir a matriz de aceitação de Finanças antes de abrir Universo dos Filhos. Saúde Intestinal, homologação privada e as demais pendências transversais permanecem no planejamento.

- Renegociação de dívida na Aurora exige valor acordado, vencimento, parcelas e motivo. Preserva os pagamentos efetivos e transfere só a previsão pendente para um novo acordo vinculado. O histórico não é apagado. A regressão da criação de ocorrência recorrente pela interface foi corrigida.
- Próximo ponto exato: homologar pela interface móvel o ciclo de Finanças com cadastros fictícios e conferir recibos, juros informados e recorrências com renegociação. Em seguida, avançar para o Universo dos Filhos, mantendo Saúde Intestinal no planejamento.

- A matriz inicial de [Finanças](docs/GRUPO-3-FINANCAS.md) separa o que foi implementado das próximas verificações. O teste móvel inclui cadastro de conta, saldo e orçamento e consulta da mesma gravação por outra sessão autenticada. Dados antigos incompletos continuam editáveis sem invalidar o painel.
- Próxima retomada: em `src/life/finance.js`, completar crédito excedente, exceções de recorrência e transferência entre contas. Em seguida, revisar o isolamento de dados de menores ao abrir Universo dos Filhos. Não alterar a política provisória de anexos.

### Retomada após o checkpoint 015267a

- Recuperados 12 commits, com a cópia local idêntica ao remoto. O checkpoint de código 57001b0 passou com 240 testes, Chromium mobile e Supabase descartável na execução 49200931159. As três pendências de desenvolvimento do Grupo 2 estavam fechadas.
- Finanças agora registra transferências internas entre contas da mesma esfera como um único registro. A data-base de cada saldo determina se sua entrada ou saída já está refletida. A transferência fica fora de receitas, despesas e orçamento. A Aurora exige confirmação. O teste direcionado passou e a validação autenticada cobre duas sessões.
- Próximo ponto exato: em `src/life/finance.js`, tratar crédito excedente de fatura e exceções de recorrência. Em seguida, conferir a edição e a representação de transferências pela interface móvel e retomar a matriz de Finanças antes de abrir Universo dos Filhos.

- Crédito excedente registrado é transportado para as competências posteriores do mesmo cartão, mesmo quando há apenas uma parcela projetada naquele mês. O crédito permanece separado do saldo bancário. O painel informa crédito aplicado e remanescente.
- Próxima retomada: implementar pausa ou reajuste datado de contas fixas e assinaturas, preservando o histórico. Depois validar edição de transferências e recorrências pela interface mobile e retomar Universo dos Filhos após revisar a matriz de Finanças.

- Contas fixas e assinaturas aceitam pausa, retomada e reajuste datados. A projeção reaproveita a série original, sem copiar lançamentos nem reescrever pagamentos já efetivados. Alterações conflitantes no mesmo dia são recusadas. A interface usa a mesma coleção que a Aurora.
- Próximo ponto exato: no teste móvel autenticado em `test/integration/persistent.mjs`, verificar criação e edição de transferência e criação de ajuste recorrente. Incluir a prova de isolamento antes de iniciar Universo dos Filhos e manter Saúde Intestinal na sequência documentada.

- As edições de transferências e ajustes recorrentes na interface conferem a versão aberta e registram os valores anteriores na trilha. A validação autenticada cobre registro e correção de transferência e cadastro de pausa, com leitura em outra sessão. A verificação de isolamento do Supabase inclui as coleções adicionadas.
- Próxima retomada: revisar a matriz financeira com os resultados autenticados e iniciar os vínculos privados do Universo dos Filhos. O próximo arquivo de implementação é `src/life/catalog.js`, nas entidades `dependentes` e `familia`, seguido dos testes de isolamento de vínculos e documentos.

- A integração confirmou o fluxo móvel de Finanças e revelou uma restrição indevida ao pausar assinatura antes do primeiro vencimento. A pausa antecipada foi corrigida e ganhou verificação direcionada e autenticada.

- Checkpoint `70227fb` aprovado com 243 testes no GitHub Actions, incluindo Chromium autenticado, renovação de sessão, isolamento, cenário mensal e Supabase descartável. Transferências, crédito excedente e ajustes recorrentes estão validados em desenvolvimento. A próxima tarefa continua sendo revisar os vínculos de `dependentes` e `familia` com Saúde, Finanças, Agenda e Documentos, começando pela proteção em duas contas fictícias.

- Retomada de 1a2531d sem alterações remotas posteriores ou diferenças no código local. Extratos em CSV local distinguem lançamentos existentes, divergências, possíveis duplicidades e ausência de correspondência. A conciliação vincula o movimento existente com confirmação, sem criar um segundo lançamento.
- Próximo ponto exato: discriminar encargos e preservar o vínculo entre estornos e compra original, incluindo parcelas e competências distintas.

- Estornos de compra passaram a manter o vínculo da origem e podem ser repartidos por parcela e fatura em um lote confirmado pela Aurora. A validação limita o total à compra e impede alterar a origem de estornos ativos. Encargos na fatura são separados do principal. Compras para terceiros aceitam recebível vinculado, com conciliação parcial no caixa.
- Próxima retomada: verificar os cenários no Supabase descartável e cobrir isolamento dos vínculos do Universo dos Filhos antes de ampliar Saúde.

- O Universo dos Filhos ganhou tipos de tarefas, acompanhamento de saúde, leitura, memórias, passeios e tradições, com referências privadas de Saúde, Documentos e fotos. A Aurora resolve nomes dentro dos módulos ativos. Reagendamento e arquivamento de registros familiares vinculados atualizam o compromisso existente na mesma transação no ambiente autenticado. A integração cobre duas sessões da mesma conta, uma conta sem dependentes e a rejeição de vínculo cruzado.
- Próximo ponto exato: em `src/life/catalog.js` e `src/life/views.js`, completar vínculos com Hábitos e conferir a experiência mobile de família, incluindo o fluxo de fotografias e próximos passos de Saúde Intestinal.

- Registros familiares podem referenciar um hábito ativo da mesma conta sem duplicá-lo. O campo é opcional e preservado quando o módulo está oculto. A importação de extratos aceita texto colado ou arquivo CSV local, com teste de upload fictício pela interface.
- Próximo ponto exato: conferir o resultado autenticado de Finanças e Família, acrescentar histórico das revisões da família, testar a opção de guardar fotografias privadas e revisar a matriz de Saúde Intestinal antes de implementar o calendário.

- Edições familiares registram situação, data e horário anteriores na trilha, sem copiar notas privadas. Há cobertura mobile de foto vinculada a documento privado, além de consulta da trilha pela segunda sessão.
- Próximo ponto exato: confirmar a integração final de Família, exercer fluxos de vínculo e arquivo com múltiplos dependentes e então implementar os estados e as métricas do calendário privado de Saúde Intestinal conforme `docs/SAUDE-INTESTINAL.md`.

- O fluxo de encargos também registra tarifas, juros, multas e outros encargos efetivos na conta bancária pela Aurora. A esfera vem da conta selecionada e o saldo da outra esfera permanece separado.

- Saúde Intestinal ganhou ocorrência individual, distinção entre ausência confirmada e lacuna, calendário diário/semanal/mensal, correções com trilha, sintomas opcionais, escala de Bristol descrita, cruzamentos informativos e comandos locais com confirmação. O lembrete opcional usa descrição genérica. O módulo permanece privado.
- Próximo ponto exato: confirmar o cenário autenticado de Família, Finanças e Saúde Intestinal. Depois completar atalho opcional da tela inicial, cruzamento com alimentação quando houver fonte e ensaiar restauração cifrada específica da coleção. As lacunas e o teste físico permanecem registrados em `docs/SAUDE-INTESTINAL.md`.

- O atalho de registro pessoal na tela inicial é opcional por perfil. A proteção da Aurora rejeita comandos intestinais antes de chamar um provedor e mantém Saúde, Família e extratos fora das ferramentas externas. O backup cifrado do registro intestinal foi ensaiado localmente, com deduplicação e rejeição do titular errado no cenário autenticado.
- Próximo ponto exato: ampliar em `src/life/bowel.js` a visualização da escala de Bristol e a cobertura de lembrete opt-in e correções retroativas em tela estreita. A integração de alimentação depende de uma fonte registrada. Em seguida, revisar a matriz de Saúde geral e continuar Atividade Física, Beleza e Casa.

- Checkpoint `3cb50a2` aprovado na execução 49334097630 do GitHub Actions. A suíte incluiu Chromium, Supabase descartável, upload de CSV, cenário financeiro em duas sessões, vínculos familiares e backup intestinal com isolamento. Grupo 3 permanece em desenvolvimento. Próxima tarefa: visualização acessível de Bristol e verificação mobile do lembrete, seguida de revisão de Saúde geral, Atividade Física, Beleza e Casa.

- Retomada de 1070101 com branch remota e código local idênticos. Família usa a mesma operação na interface e na Aurora para repetir eventos. O calendário preserva a âncora mensal, impede recriar a mesma ocorrência e permite concluir ou reagendar uma ocorrência específica sem alterar a origem.
- Próxima etapa: complementar a escala de Bristol e ligar a fonte privada e opcional de alimentação a Saúde e Atividade Física.

- Saúde Intestinal exibe guia ilustrado com padrões visuais dos sete tipos de Bristol e rótulos acessíveis. Os quatro estados do calendário têm texto, expressões e contornos distinguíveis. Alimentação é opcional, com uma única coleção privada lida por Saúde, Atividade Física e pelo cruzamento informativo intestinal.
- Próximo ponto exato: verificar a suíte autenticada desses fluxos. Ampliar a matriz de Saúde geral com registro de utilização e vínculos profissionais, seguindo depois para Atividade Física, Beleza e Casa.

- Saúde ganhou registro de utilização ou não utilização de medicamento e suplemento. O vínculo local preserva a orientação original e impede duplicidade de horário. Consultas podem referenciar profissional e despesa existente. Atividade Física ganhou modalidades livres e visão da semana com planejado, realizado, cancelado e ausência de registros.
- Próximo ponto exato: validar os cenários novos, completar metas e comparações de Atividade Física e então avançar para a programação diária de Beleza e as recorrências de Casa. O cenário mensal integrado deste grupo permanece pendente.

- Beleza ganhou estágios adicionais, skincare diurno e noturno e intervalos em dias. A tela e a Aurora consultam o cronograma do dia sem inferir execução e indicam dias sem lavagem quando houver um cronograma. Casa ganhou categorias e previsão com última execução. Os testes cobrem alternância e exceção cancelada.
- Próximo ponto exato: conferir a execução integrada e fechar a cobertura de correções de utilização em Saúde, metas e comparação em Atividade Física, histórico dos ajustes de Beleza e vínculos de Casa com Hábitos e Compras. A matriz está em [Rotinas do Grupo 3](docs/GRUPO-3-ROTINAS.md).

- Atividade Física usa o mesmo balanço comparável de semana e mês na tela e na Aurora. São separados planejados, realizados, cancelados e dias sem registro. A ausência de base histórica aparece como informação indisponível.
- Próximo ponto exato: ampliar as metas e o histórico de cargas em Atividade Física e os vínculos de Casa com Agenda, Hábitos e Compras. Revisar os cenários mobile de Família e Saúde Intestinal pendentes na matriz antes do cenário mensal completo do Grupo 3.

- A prova de tela estreita confirma edição e recorrência familiar, guia de Bristol, alimentação, cadastro de lembrete opcional e atalho discreto. A preferência do atalho também pode ser ativada por perfis anteriores à configuração personalizada. Notificações físicas e ditado continuam pendentes.

- Checkpoint `973785a` aprovado na execução 49338228312. A validação inclui Chromium em tela estreita, Supabase descartável, duas sessões, isolamento e os cenários de semana e mês já existentes. O Grupo 3 permanece aberto. Próxima tarefa: completar a vinculação de Casa com Hábitos e Compras e verificar o histórico de ajustes dos cronogramas de Beleza, preparando o mês integrado completo do Grupo 3.

- Retomada a partir de `8595434`: sem commits posteriores e cópia local correspondente à árvore remota. Casa ganhou conclusão conjunta de tarefa, Agenda, hábito programado e reposição existente ou reaberta como novo item pendente. O histórico da compra anterior é preservado. Cenário autenticado preparado para concorrência, repetição e isolamento. Próximo ponto: histórico auditável das edições de Beleza e consulta capilar por data.
- Beleza agora consulta a etapa capilar por data, separa previsão de realização e permite substituir uma ocorrência futura mediante aprovação, preservando a série. Beleza e Saúde registram o estado anterior em correções feitas pela interface ou pela Aurora. Próxima tarefa: adicionar adiamento de uma etapa com supressão da data anterior e proposta de replanejamento de uma série de Beleza, preservando ocorrências realizadas. Em seguida, concluir metas físicas e a matriz móvel de Família antes do mês integrado.
- Atividade Física compara as últimas cargas, séries, repetições e medições de janelas equivalentes pela interface e pela Aurora. Somente os exercícios vinculados a treinos realizados entram na comparação. O teste descartável de Casa foi movido para o escopo que dispõe das duas sessões e da conta de isolamento.
- A Aurora aceita `Adiar etapa capilar: título | data original | nova data`. O plano aprovado suprime a data antiga e inclui a nova sem mover as demais ocorrências. O teste cobre recusa sem confirmação e sobreposição com a ocorrência da própria série. Próximo ponto exato em `src/planner/aurora-executor.js`: extrair a preparação capilar e implementar proposta de replanejamento de série com data de vigência, preservando as ocorrências realizadas, as exceções e os vínculos com Agenda.
- Saúde aceita check-up e acompanhamento ginecológico como tipos de atendimento. Edição pela interface e reagendamento ou conclusão pela Aurora sincronizam o atendimento e seu compromisso existente na mesma transação autenticada. O próximo bloco continua sendo o replanejamento com vigência de Beleza, seguido das lacunas de Saúde e da validação mensal do Grupo 3.

- Recuperação a partir de `48b014f`: sete commits após `8595434` e atualização local da matriz. O checkpoint `a564510` passou com 256 testes e Supabase descartável. Na execução de `48b014f`, a integração revelou que o backup rejeitava o estado anterior das correções de Saúde e Beleza. A restauração agora aceita exclusivamente o formato auditado dessas correções. Próximo ponto: replanejamento capilar a partir de data de vigência, sem alterar o passado.
- Cronograma capilar agora pode ser replanejado a partir de uma vigência pela interface e pela Aurora. A proposta preserva o período anterior e as exceções, exige aprovação e bloqueia alterações concorrentes. Próximo ponto exato: conectar metas de Atividade Física aos indicadores de Evolução e ampliar a prova mensal.
- Metas físicas podem usar dias com treino realizado como indicador calculado. O mesmo treino ou atividades simultâneas no mesmo dia não inflacionam o resultado. Evolução e Aurora exibem a comparação do período. Próximo ponto: cenário mensal conjunto do Grupo 3 com sessões autenticadas, registros em todos os módulos e backup.
- O cenário autenticado `test/integration/life-month.mjs` reúne as sete áreas do Grupo 3 em julho fictício, duas sessões, conta separada e backup criptografado. A cobertura móvel tem cenário próprio. Próximo ponto exato após a execução do cenário: completar a atualização e reversão de tarefas domésticas vinculadas em `src/life/house.js`.
- Reagendar ou editar tarefa doméstica vinculada altera a Agenda no mesmo lote, preservando o identificador. A conclusão direta pela edição é bloqueada para evitar inconsistência com hábitos e compras. Próximo ponto: reversão segura em Casa quando o lote abriu uma reposição, com tratamento explícito de compras já atendidas.
- Saúde Intestinal usa a mesma leitura de hidratação, alimentação, sintomas, treinos realizados e utilização registrada na tela e na Aurora. O cenário mensal corrige uma ocorrência intestinal retroativa. A aceitação mensal continua separada da homologação em dispositivo.
- A prova móvel de Família foi ampliada para escola, Saúde, vitaminas, despesas, previdência, desenvolvimento, tarefas e conexão, com dependentes distintos e consulta em segunda sessão. O Grupo 3 segue aberto até validar o mês integrado e fechar correções com reposição em Casa, vínculos do cronograma de Beleza e ensaio de fotos privadas de Atividade Física.
- Beleza sincroniza edições de registros já vinculados à Agenda, incluindo alterações de horário e produto com trilha de auditoria. Próximo ponto de retomada em `src/life/house.js`: reversão de lotes com reposição aberta. Depois, finalizar o vínculo entre Beleza e Hábitos preservando o registro de origem.
- Checkpoint validado `2ec337f`, GitHub Actions 49404469000, 260 testes aprovados e Supabase descartável completo. A prova cobriu a interface móvel de Família, Casa com vínculos em lote e o mês integrado com sete áreas, duas sessões, backup criptografado e isolamento. Grupos 1 e 2 permanecem encerrados em desenvolvimento. Os critérios de Casa e Beleza ainda impedem o encerramento funcional do Grupo 3. Grupo 4 aguarda essa aceitação. Próxima tarefa em `src/life/house.js`: modelar a reversão de um lote que abriu uma reposição, cancelando apenas a pendência criada pelo lote e bloqueando a reversão em caso de compra atendida ou alteração posterior.
- Retomada de `ab06e6f` com árvore local correspondente. Casa agora registra a revisão da reposição criada pelo lote e a arquiva ao desfazer. O mesmo lote trata Agenda, marca do hábito e tarefa. Compra atendida, edição posterior ou alteração da origem impedem a reversão integral. Próximo ponto: vínculos diretos entre Beleza e Hábitos.
- A conclusão de autocuidado pode atualizar o hábito e o compromisso de origem em um lote, inclusive quando acionada no checklist. O replanejamento com vigência preserva o compromisso histórico e cria um compromisso para a nova âncora, respeitando as exceções registradas. Próximo ponto: exercício completo de ginecologia, ciclo e lembrete privado.
- O cenário mensal passou a exercitar ginecologia, sintomas e ciclo observado, laudo, despesa, retorno e lembrete reagendado. A prova móvel cobre foto física em documento privado, troca, desvinculação e restauração cifrada da imagem e da medida. Próximo ponto: percorrer recorrências e alteração de vínculos em Família.
- Família usa o mesmo ajuste transacional de Agenda na interface e na Aurora, preservando duração e ID. O cenário descartável foi ampliado para recorrer, editar vínculos, reagendar, cancelar e arquivar em oito modalidades, com teste de dois dependentes e de outra conta. Próximo passo: conferir a execução descartável consolidada e atualizar a matriz.
- Exceções capilares vinculadas à Agenda agora usam um compromisso próprio. Adiar a exceção preserva seu identificador e marca o dia anterior como suprimido, mantendo as demais etapas da série. A validação descartável confere a troca de etapa e o adiamento entre sessões.
- Correções de sintomas observados, ciclo e atendimentos guardam o estado anterior e entram no backup privado. A trilha distingue a observação anterior da correção e não gera previsão menstrual nem lembrete sem registro explícito.
- O replanejamento capilar pode trocar o produto a partir da vigência. Ajustado o modo de prévia sem transação mista para que a edição familiar existente continue disponível e a integração transacional siga sendo usada na sessão autenticada.
- Grupo 3 encerrado funcionalmente em desenvolvimento no checkpoint `30f9f40`, execução 49407683840, 261 testes aprovados. O mês autenticado e as provas móveis foram concluídos. As pendências físicas e demais itens de homologação continuam na etapa transversal. Grupos 1 e 2 continuam encerrados em desenvolvimento. Próximo bloco do Grupo 4: arquivamento reversível e trilha privada do Diário.
- Grupo 4 iniciado em Desenvolvimento pessoal. Diário aceita arquivo e reativação reversíveis pela interface e pela Aurora, autorização explícita, consulta privada por título e histórico de correção. Evolução considera apenas as entradas ativas. Próximo ponto: validar a ligação com o Pote sem copiar o conteúdo privado e revisar compromissos recorrentes de Espiritualidade.
- Espiritualidade ganhou recorrência com âncora preservada, controle de duplicidade e atualização conjunta do compromisso ao editar, reagendar ou arquivar. A interface e a Aurora compartilham a mesma regra usada pelas recorrências familiares. Próximo ponto exato: em `src/life/views.js` e `src/planner/assistant-records.js`, revisar aniversários e reagendamentos de Relacionamentos, mantendo o vínculo com a Agenda.
- Relacionamentos e roteiros de viagem usam edição transacional com a Agenda. Aniversário projeta a próxima data válida e pode ser reagendado pela Aurora sem mudar a data de origem. Próximo ponto: finalizar o ciclo dos destinos, reservas e despesas vinculadas e depois revisar Compras e Desejos, Documentos e Áreas personalizadas.
- Viagens ganhou leitura de orçamento comum à interface e à Aurora. Reserva e roteiro podem apontar à mesma despesa sem duplicar valores. Valores planejados, despesas realizadas, itens cancelados e valores desconhecidos permanecem distintos. Próximo ponto: reconciliar Compras e Desejos com as versões existentes de suas previsões financeiras.
- Grupo 4: a Aurora pode propor a previsão de compra de um desejo e reutiliza o lançamento da interface. A autorização é explícita. A revisão concorrente impede duplicidades e lançamentos já liquidados permanecem sob controle da Central financeira. Próximo ponto: vínculo direto entre Compras e Desejos, seguido da revisão do arquivo privado de Documentos e das Áreas personalizadas.
- Documentos e itens de Áreas personalizadas aceitam arquivo e reativação pela interface e pela Aurora, com trilha e escopo da conta. Anexos e referências vinculadas são preservados. Próximo ponto: completar o ciclo de Compras e Desejos a partir do mesmo registro vinculado e consolidar a matriz de aceitação do Grupo 4.
- Compras e Desejos agora compartilham um vínculo: um desejo pode aproveitar uma compra já pendente ou criar um item único. Concluir a compra atualiza o desejo sem transformar, por si só, a previsão em despesa realizada. Próximo ponto: validar em tela estreita a desmarcação de uma compra vinculada e consolidar o mês de aceitação do Grupo 4.
- Checkpoint `a89d662` aprovado na execução 49409866008 com 265 testes, Chromium e Supabase descartável. O mês integrado do Grupo 3 passou novamente. O Grupo 4 segue em desenvolvimento. Próxima tarefa exata: em `test/integration/persistent.mjs`, exercitar em tela estreita a desmarcação de compra vinculada e comprovar que apenas o estado do desejo adquirido por essa compra volta ao anterior, mantendo a previsão financeira. Depois, executar a matriz integrada do Grupo 4.
- Retomada de `3da9066` com árvore local correspondente. A reversão da compra confere a conclusão que adquiriu o desejo, preserva alterações posteriores e registra histórico próprio. O cenário móvel verifica o desejo independente e a previsão financeira. Próximo ponto: cenário autenticado mensal do Grupo 4 e lacunas da matriz.
- O cenário Grupo 4 usa um outubro fictício em duas sessões com Diário e Pote, recorrência espiritual, exceção de aniversário, orçamento de viagem, documento, desejo e compras e área personalizada. Documentos passam a ter pessoa e validade; os lembretes de validade e dos itens personalizados seguem a origem e deixam de ser programados ao arquivar a origem.
- Aurora pode editar metadados de documentos, propor lembrete de validade sem expor título no aviso e criar metas, tarefas e lembretes com campos tipados em áreas personalizadas. A edição de anexos continua pela interface privada. Próxima tarefa: conferir o cenário mensal descartável e percorrer a integração dos grupos em uma janela comum.
- Aurora pode celebrar uma entrada no Pote sem copiar seu texto. Áreas e campos personalizados podem ser renomeados preservando seus identificadores, com proteção contra rótulos ambíguos. A busca documental por pessoa passou no Chromium local. Aguardando execução autenticada consolidada do Grupo 4 antes do encerramento.
- Reposição de Beleza pode reutilizar a mesma compra pendente de um desejo e de uma tarefa doméstica. O cenário de outubro confirma que as três origens apontam a um único item e que concluir a compra preserva a previsão financeira.
- A regressão identificou itens personalizados legados sem tipo. A validação trata esses itens como registros comuns e preserva edição, conclusão e reagendamento. O corpus de comandos e os testes direcionados passaram após a correção.
- Lembretes vinculados de Espiritualidade, Relacionamentos e Viagens passaram a seguir o registro de origem. Aniversário reagendado na Aurora mantém a data original, e o aviso muda para a data da exceção. Registros concluídos, cancelados ou arquivados saem da programação.
- Em tela estreita a navegação agora ocupa até 27% da altura, com rolagem própria e alvos de ao menos 44 px. Chromium confirmou ausência de transbordamento horizontal. A suíte local completa anterior à alteração de CSS aprovou 266 testes e o teste móvel com o CSS novo também passou.
- Grupo 4 encerrado funcionalmente em desenvolvimento em `e41cba6`, com 266 testes e outubro integrado aprovado na execução 49413060066. Grupos 1–3 preservados. Início da consolidação geral em `test/integration/all-groups-month.mjs`, executada após o cenário mensal do Grupo 4. A rota de homologação segue separada.
- Consolidação técnica iniciada pela fila offline: bloquear descarta ações de revisão ainda pendentes na interface; uma senha incorreta não substitui a fila ativa nem revela rascunhos. A confirmação mantém o identificador de operação para impedir reenvio duplicado. Abertura integral offline segue pendente.
- Validação técnica adicional: anexo fictício de 19 MiB restaurado por partes em arquivo temporário privado, com publicação exclusiva após verificação. Parte ausente remove o temporário e destino existente é preservado. O roteiro de consolidação registra a diferença entre teste local, homologação persistente, dispositivo físico e IA externa.
- A consolidação dos quatro grupos passou no GitHub Actions 49413784761. Na rodada seguinte, a fila executou o rascunho de ideia, mas a asserção procurava na Caixa de Entrada. Com Projetos habilitado o comando de ideia vai ao Banco de Ideias; a prova agora verifica a coleção correta. A documentação de Plugins, autenticação e MCP da OpenAI foi conferida diretamente sem implantação.
- Próximo ponto exato da consolidação: em `src/planner/backup-view.js`, preparar seleção e inspeção de manifesto segmentado para anexos fora do limite do backup unificado; manter restauração simulada ou em destino privado exclusivo, com falha de parte e de conflito testadas. Em paralelo, usar o roteiro de `docs/CONSOLIDACAO-2027.md` para preparar homologação sem provisionar serviço externo.
- Retomada de `5746af6` e conferência da execução 49414737125: 266 testes, fila móvel e mês integrado dos quatro grupos aprovados. Preservadas as anotações locais sobre homologação e a tarefa seguinte. Backup recebeu inspeção local de manifesto e partes fora de ordem, sem importar dados. Próximo ponto: exportar manifesto e partes pela mesma tela, com validação de seleção e teste de ida e volta.
- A tela de Backup gera localmente manifesto e partes cifradas de um anexo selecionado (até 32 MiB) e permite baixar cada arquivo. A prova Chromium percorre criação, downloads, falha por parte ausente e reinspeção com seleção fora de ordem. O escopo não publica anexos na conta. Próxima tarefa: conferir a prova descartável e validar a recuperação após perda de resposta no envio da fila offline.
- A fila offline confirma pelo identificador original quando o servidor conclui mas a resposta se perde. Sem confirmação persistida, o rascunho fica cifrado. A prova móvel injeta perda de resposta após gravação e edição concorrente antes da confirmação, preservando a versão de outra sessão.
- Checkpoint `cd594bc`: 267 testes, Chromium e Supabase descartável aprovados no GitHub Actions 49546406089. O mês dos quatro grupos passou novamente. A prova móvel confirmou downloads e inspeção do anexo, conflito com rascunho preservado e confirmação perdida recuperada sem repetir a gravação. Próxima tarefa exata: preparar em `src/planner/backup-parts.js` e `src/planner/backup-view.js` um manifesto de importação vinculado à conta e um destino autenticado de testes, mantendo a inspeção local independente. Testar titular divergente, parte ausente e publicação sem sobrescrever anexo existente. Homologação persistente e iPhone aguardam autorização específica.
- A revisão final `4676b5a` passou novamente com 267 testes e integração descartável completa na execução 49546545879. A meta de 1º de janeiro de 2027 depende de concluir a homologação privada e obter aprovação explícita de liberação.
- Retomada de `3e10dfa` com árvore local correspondente. Backup segmentado autenticado vincula titular, documento e objeto. O acervo valida partes antes de enviar, aceita repetição idêntica, preserva objetos existentes e mantém os vínculos por ID do documento. O limite do bucket descartável continua em 10 MiB por anexo. Próxima tarefa: abertura offline cifrada com opt-in e rascunhos revisáveis.
- Abertura sem rede agora tem cópia cifrada opcional por 24 horas, com tarefas abertas, hábitos ativos e contagem de compromissos, sem títulos da Agenda. Permite guardar comandos na fila cifrada para revisão online. Saída e troca de conta revogam a cópia local. Próximo ponto: conferir a prova em Chromium e avaliar ampliação seletiva das consultas offline.
- Aurora reconhece quantias inequívocas ditadas por extenso (reais e centavos) e preserva data relativa. Não aproxima valores ambíguos. A preparação de homologação registra limites gratuitos verificados e separa MCP completo na Web de validação no iPhone. Plano e permissões da conta da fundadora continuam sem confirmação.
- A tela offline usa os estilos do aplicativo, começa neutra e recupera a preferência de tema e paleta somente depois de desbloquear a cópia. Em teste móvel, os recursos cacheados são públicos; os dados da conta continuam apenas na cópia cifrada.
- Backup também cifra diretamente um anexo já salvo, com titular, ID do documento e ID do objeto. A prova móvel baixa as partes e testa restauração repetida no mesmo vínculo. O checkpoint `77aae7e` passou com 268 testes, incluindo abertura sem rede e revogação local.
- Próxima etapa da consolidação: incorporar anexos do acervo ao backup completo sem misturar titularidades. Em `src/planner/full-backup.js`, resolver apenas referências `attachment` dos documentos da sessão e associá-las a um manifesto autenticado por conta. Exercitar arquivo ausente, conflito, retomada e preservação das referências em conta fictícia separada. Offline integral, homologação persistente e iPhone seguem em validação separada.
- Checkpoint `4c50321` aprovado no GitHub Actions 49550464800 com 269 testes e Supabase descartável. Chromium confirmou exportar e restaurar o anexo do acervo no vínculo original, abrir a cópia sem rede, sincronizar o rascunho e limpar a cópia ao sair. Os quatro grupos seguem encerrados em desenvolvimento. Nenhum ambiente hospedado foi ativado ou alterado.
- Retomada de `22a6871`: backup completo agora resolve os anexos autenticados pelo caminho do documento e valida titular, formato, tamanho e conjunto exato. Em teste descartável, os objetos privados são preparados antes da mesclagem, sem sobrescrita, e podem ser reaproveitados após interrupção. Próximo ponto: ampliar consultas offline com agregados e rascunhos revisados.
- Offline acrescenta hidratação, estudos e marcações de checklist em agregados do dia. Saúde Intestinal e Finanças só entram se marcadas explicitamente, apenas como contagens, sem estados, valores ou notas. A autenticação de outra conta remove a cópia anterior neste aparelho.
- Aurora reconhece milhares por extenso e mantém uma correção contextual de água quando uma mensagem mescla registros e só um deles é hidratação. Duas hidratações na mesma mensagem exigem referência explícita. Documentadas disponibilidade do Plus no iPhone, hospedagem em prévia privada e roteiro físico em linguagem de uso.
- Antes de carregar objeto de documento que ainda não existe na conta, o backup integral autoriza apenas seu caminho exato por 20 minutos. Sem reserva ou documento, Storage recusa inserção. Retentativa renova a reserva; não existe política de sobrescrita.
- Checkpoint `a1cb7fd` aprovado com 271 testes e integração descartável na execução 49553142709. Os quatro grupos continuam encerrados em desenvolvimento. O backup integral recuperou anexos, metadados e vínculos após interrupção, com isolamento. A abertura offline e a conversa cotidiana passaram na regressão.
- Próximo ponto exato: em `test/preview.mjs` e na configuração de PWA, preparar um pacote estático reproduzível para homologação, sem publicar. Validar localmente que ele inicia autenticado contra o Supabase descartável, que somente a chave pública entra no pacote e que instalação, cache e URLs de login funcionam sob HTTPS. Aplicar depois o roteiro iPhone somente com autorização.

## Retomada da homologação privada no iPhone

- O checkpoint `be3a190` recuperou o gerador do pacote estático, o manifesto, os ícones, o cache por versão e o procedimento de homologação. Sua regressão passou com 272 testes. A integração chegou ao login HTTPS e à persistência autenticada, mas interrompeu no controle do service worker. `aa3a438` passou a confiar somente na chave pública do certificado efêmero para o ensaio em Chromium.
- A cópia integral em partes autentica o manifesto e o titular, valida o conjunto antes de gravar e conserva os limites por arquivo. O teste local cobriu 20 MiB combinados, parte ausente e outra titularidade. A restauração mantém os mecanismos existentes de gravação sem sobrescrita. Uma interrupção ainda pode deixar anexos privados já preparados para a retomada.
- A abertura offline permite escolher módulos para a cópia cifrada de 24 horas. Saúde e Finanças continuam opcionais e limitadas a contagens. A Aurora aceita retrospectivas informais sobre ontem, semana e mês, usando a mesma fonte de registros dos balanços existentes.
- Próximo ponto de retomada após o CI. Em `test/integration/persistent.mjs`, conferir o controle da página e a substituição do cache pelo service worker HTTPS. Em seguida, exercitar no iPhone autorizado a sessão do Access após instalar, o download e a seleção de várias partes e a reabertura offline. O roteiro encontra-se em [Homologação privada no iPhone](docs/HOMOLOGACAO-IPHONE.md).
- A suíte geral da retomada passou com 274 testes. A pré-carga do pacote HTTPS passou a incorporar os sete arquivos estáticos no próprio service worker para evitar dependência de pedidos adicionais durante a instalação. Um ensaio TLS de loopback confirmou a instalação e as sete entradas locais. O teste de integração também cobre troca de versão e saída offline. Revisar o resultado do workflow da revisão mais recente antes do provisionamento.
- A revisão móvel posicionou a entrada da Aurora antes dos exemplos, aceitou o nome personalizado como vocativo e confirmou no Chromium a entrada visível em largura de 360 px. A cobertura do backup segmentado inclui PDF, fotos e vínculo em conjunto de 20 MiB, recusa de parte alterada, interrupção simulada após os anexos e repetição. O pacote aceita opcionalmente a chave pública de Web Push, com inscrição desligada por padrão.
- No GitHub Actions, a instalação do service worker e a sessão autenticada passaram. O cenário que simula perda da resposta usa o cliente HTTP próprio do Playwright, separado do navegador. Foi ajustado para aceitar o certificado efêmero também nessa requisição de loopback. O próximo ponto exato é confirmar o cenário completo no CI, incluindo a reconexão e a atualização do cache ao final.

### Checkpoint validado da homologação

O código `e968f34` passou com **274 testes** e com a integração completa via HTTPS no Chromium e Supabase descartável. O CI confirmou manifesto e ícones, login e recuperação de sessão, cache com atualização de versão, sincronização offline com conflito e perda de resposta, backup com vínculo preservado, isolamento e arquivos privados. [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49651640594)

Próximo ponto exato após autorização da fundadora: executar o item 1 de **Configurar após autorização** em `docs/HOMOLOGACAO-IPHONE.md` em um projeto Supabase Free novo. Preparar o Pages protegido antes de subir o pacote e repetir as provas de acesso anônimo e autorizado em todos os endereços. Em seguida, seguir o roteiro no Safari instalado, com conta de homologação e registros fictícios. Inscrição e entrega real de notificações ficam no piloto específico.

## Refinamento móvel Rosé & Amora

- Barra inferior com Início, Agenda, Aurora, Evolução e Menu. As áreas ativadas, inclusive as personalizadas, aparecem no Menu em categorias. A ordem escolhida pela pessoa é respeitada dentro das categorias. Uma área principal ocultada também sai da barra.
- O início reúne frase do dia, captura rápida, compromissos, prioridades e indicadores de registros. A hidratação representa os lançamentos do dia sem presumir meta. Ideias e rituais ficam em uma seção expansível.
- A Aurora apresenta mensagens e confirmações em balões, oferece sugestões e mantém o campo de conversa próximo à barra inferior. O histórico de mensagens fica apenas em memória na sessão autenticada, limitado aos 30 turnos mais recentes. As operações registradas continuam no histórico já existente.
- Os testes de navegador cobrem a abertura do menu por teclado, Escape, retorno do foco, contraste de texto, preservação de dados e isolamento entre contas. As capturas usam dados fictícios em 390 × 844 pontos. O ensaio também verifica encaixe em 320 × 640 e paisagem.
- Próximo ponto exato. Confirmar no piloto autorizado a interação com teclado e ditado do Safari, VoiceOver, áreas seguras em retrato e paisagem e navegação na PWA instalada. Usar o roteiro de homologação e verificar os endereços protegidos antes de disponibilizar o acesso.
- Validação local do refinamento com 274 testes. A regressão de personalização também confirmou o foco após fechar o Menu com Escape e a ausência de mensagens ao trocar de conta. A galeria de 12 telas foi capturada em 1170 × 2532 pixels.

Checkpoint de código `5c86a9c` aprovado com **274 testes** e integração HTTPS completa no Chromium com Supabase descartável. O CI verificou login e sessão, cache e troca de versão, sincronização offline, CRUD, isolamento e fotos privadas. A próxima verificação depende da autorização para preparar o ambiente privado e executar o roteiro físico no Safari. [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49657799966)

## Direção Lifestyle Premium

O relatório e o código anteriores foram recuperados em `2338d3b` e `5c86a9c`, com 274 testes no checkpoint. A direção criativa e a matriz dos 16 conceitos estão em [Direção criativa](docs/DIRECAO-CRIATIVA-2027.md).

- Bloco A implementou símbolo, cores, fontes locais OFL, ícones distribuídos e destaque da Aurora na barra. Os componentes restantes do sistema visual acompanham seus módulos.
- Bloco B implementou boas-vindas e configuração em cinco etapas, com campos opcionais e os controles de personalização existentes. O Início ganhou intenção editorial, avatar por iniciais e indicador de hábitos baseado nos registros. O fluxo autenticado existente continua por senha. Recuperação de acesso e confirmações por operação em conversa ficam pendentes.
- Bloco C iniciou Meu Universo com busca e calendário de Agenda em quatro períodos, com prévia de séries futuras calculada pelas regras existentes e sem gravações para renderizar outros períodos. O Início oferece um campo de registro direto de água com quantidade editável. Favoritos são salvos por conta e aparecem no Menu e no Início. A Agenda permite escolher cores por categoria. O painel de rituais mostra progresso e períodos do dia. Fases dos hábitos e atalhos de água configuráveis por conta ficam pendentes.
- Próximo ponto exato. Retomar em `src/modules/inicio.js` para salvar os atalhos de água por conta e em `src/modules/habitos.js` para revisar a apresentação das fases do hábito. Depois concluir o painel anual e o mural no Bloco D. Os conceitos D a H aguardam implementação específica e revisão visual, embora recebam a base tipográfica e de componentes já aplicada.

- O calendário de constância apresenta semana e mês usando os registros existentes, e o Pote recebeu ilustração com papéis de conquistas efetivas. A animação respeita a configuração da conta e movimento reduzido. O mural dos sonhos e o painel anual de metas seguem pendentes no Bloco D.

### Retomada com o Manual Visual 1.0

- Recuperados os atalhos de água configuráveis por titular, já exercitados pelo teste de personalização da execução interrompida. O checkpoint remoto anterior de rituais passou no Supabase descartável.
- Bloco D. Painel anual de Metas com contagens verificáveis, mural opcional com fotos do acervo privado e resumo de trajetória em Evolução com acesso ao Pote. As telas foram comparadas ao Manual Visual, conforme [a direção criativa](docs/DIRECAO-CRIATIVA-2027.md).
- Próximo ponto exato. Exercitar a imagem do mural com duas contas autenticadas em `test/integration/persistent.mjs`, conferindo seleção, substituição, remoção, arquivo e restauração cifrada. O Bloco E iniciou pela posição de caixa com ocultação local no painel e distribuição das saídas realizadas. Na sequência, implementar atalhos para os registros financeiros e revisar a carteira de Saúde. A abertura no Safari físico e o ambiente persistente aguardam autorização.

Checkpoint `aa6eabc` aprovado com **275 testes** e integração HTTPS com Supabase descartável. O mural abriu a imagem do acervo privado e a desvinculação preservou o arquivo. O controle de Finanças ocultou e restaurou os valores do painel. A galeria contém 16 capturas reais em 1170 × 2532, com dados fictícios. [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49797214842)

Próxima sessão: em `src/life/views.js`, adicionar atalhos a receitas, despesas, cartões e dívidas, reaproveitando os painéis existentes. Depois abrir a carteira de Saúde do Bloco E. A cobertura específica de substituição e restauração de vínculos fotográficos do mural pode ser ampliada no cenário autenticado.

### Revisão estrutural em quatro telas

A auditoria da galeria e o escopo comparado com o Manual Visual 1.0 estão em [Auditoria de quatro telas](docs/AUDITORIA-QUATRO-TELAS.md). Início teve composição bento e formulários de captura e água recolhidos em ações. Aurora passou a usar histórico em tela, compositor com envio por ícone, confirmação de registros aplicados e ferramentas auxiliares recolhidas. O onboarding mantém cinco etapas com cartões que são inteiramente selecionáveis. Hábitos e rotinas priorizam ritmo do dia, indicador, marcações, constância e hidratação. As rotas e ações de edição permanecem disponíveis.

As capturas devem ser geradas a partir de uma extração limpa do commit de código, com `test/reference-captures.mjs` e manifesto contendo os hashes dos PNGs. A próxima etapa é receber aprovação visual expressa para as quatro telas. A validação física de teclado, ditado e VoiceOver continua pendente no iPhone.

A revisão `31455b4` passou com 275 testes e integração HTTPS em Supabase descartável. O ZIP de revisão contém quatro PNGs gerados dessa revisão e um manifesto de hashes. A auditoria substitui as galerias anteriores como referência para a próxima aprovação. Após a decisão explícita da fundadora, registrar por tela os ajustes aprovados antes de aplicar o padrão aos outros módulos. [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49801644672)

### Refinamento visual das quatro referências

A aprovação concedida refere-se à estrutura. A navegação principal fica fora da configuração inicial e a sessão passa pelas configurações compactas nas quatro referências. Início mostra a agenda em ordem cronológica, horários, categorias, acesso a lembretes e atalhos de água. Aurora exibe confirmações e resumos estruturados no processamento local. Hábitos usa o título Meus rituais e recolhe a edição por hábito. A galeria desta rodada inclui estados preenchidos e vazios. A expansão ainda aguarda aprovação visual definitiva.
