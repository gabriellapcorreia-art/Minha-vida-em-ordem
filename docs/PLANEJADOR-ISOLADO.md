# Planejador 2027 em ambiente isolado

## Executar

Use Node.js 24 e `npm ci`. `npm run preview` abre a demonstração com as contas fictícias `a@example.invalid` e `b@example.invalid`, ambas com senha `teste`. Use os endereços apenas na prévia. O servidor substitui a inicialização pelo simulador local e impede requisições externas com CSP. A inicialização padrão continua com os módulos já integrados e não habilita as novas rotas.

As novas áreas recebem um adaptador de persistência injetado em `mount`. O adaptador valida a identidade do simulador a cada leitura e gravação e guarda os dados por conta no navegador. Em navegadores com Web Locks, as alterações da mesma conta são serializadas entre abas. Isso permite testar fluxos e impedir que uma conta veja, pela interface, os registros da outra. O armazenamento do navegador é acessível por quem controla o dispositivo ou as ferramentas de desenvolvimento. O isolamento de um produto comercial exige servidor autenticado, políticas por conta e teste de vínculos cruzados no banco.

## Funcionalidades

- **Checklists.** Períodos de manhã, tarde, noite e sem horário, com listas personalizadas. Hábitos usam o registro único por hábito e data. Compromissos usam o próprio estado na agenda. Um vínculo personalizado apenas aponta para a origem. Itens avulsos têm uma marcação por lista, item e dia.
- **Metas.** Progresso percentual manual, medida numérica ou cálculo por tarefas concluídas e registros de hábitos. Vínculo a projetos e hábitos. O cálculo de tarefas ignora as arquivadas. O cálculo de hábitos conta registros distintos no intervalo entre criação e prazo, limitado a hoje. O histórico dos lançamentos manuais e numéricos é preservado. A conclusão da meta é explícita.
- **Projetos.** Banco de ideias, planejamento, execução, pausa, conclusão e arquivamento. Tarefas têm prioridade, prazo, custo previsto e dependências. A soma das tarefas ativas é comparada ao orçamento. Dependências precisam pertencer ao mesmo projeto e não podem formar ciclos. Responsáveis são apelidos descritivos. Ao agendar ou reagendar uma tarefa com prazo, a operação reutiliza um compromisso com o mesmo identificador da tarefa.
- **Estudos.** Cursos, disciplinas, assuntos, prazos e sessões de conteúdo novo, revisão, diagnóstico e fixação. Minutos, questões, acertos, erros, pontuação e observações são editáveis no histórico da sessão. O total de acertos e erros não pode superar o total de questões. O progresso do curso usa a proporção de assuntos concluídos.
- **Biblioteca.** Livros e referências desejados, em leitura, concluídos ou abandonados. Páginas, progresso, data de conclusão, avaliação, resenha, citações e metas por ano. As metas contam apenas livros concluídos no ano escolhido. Referências externas aceitam HTTP e HTTPS. A ligação futura a documentos privados deve usar um identificador de documento da mesma conta, resolvido pelo serviço autorizado, com URLs assinadas de curta duração.

## Testes e alternativa sem custo

`npm test` executa a suíte de unidade, navegador com dados fictícios e políticas do esquema anterior em PGlite. Para o Chromium instalado pelo Playwright, defina `CHROMIUM_PATH=''`. Com Chromium do sistema, o padrão é `/usr/bin/chromium`.

O workflow **Testes isolados** usa o runner Linux padrão para repositório público e só aceita a branch `desenvolvimento-2027`. Pode iniciar pela alteração do próprio arquivo na branch. O disparo manual ficará disponível se o workflow vier a ser registrado na branch padrão em outra etapa autorizada. O job instala as dependências fixadas, roda a suíte e usa `test/integration/run-local.sh` para subir a pilha Supabase em Docker descartável. Esse teste cobre Auth, PostgREST e Storage locais com contas fictícias. O runner não recebe segredos do repositório nem credenciais do Supabase hospedado. O script também pode ser executado em um computador próprio com Docker e Supabase CLI 3.6.0 e espaço suficiente. O ambiente hospedado permanece fora do teste. Se o workflow ficar indisponível, essa é a alternativa sem contratação.

## Decisões para uma etapa futura

1. Confirmar se responsáveis serão usuários convidados ou apenas rótulos internos. Colaboração exige acesso e políticas por organização e registros de auditoria.
2. Definir regras de sincronização automática com a agenda para dependências, mudanças de prazo, cancelamento e conclusão. Hoje a sincronização é iniciada por uma ação explícita e preserva o estado do compromisso.
3. Definir a central privada de documentos, cotas, tipos, retenção, exportação e exclusão antes de permitir anexos.
4. Autorizar, em etapa separada, o esquema persistente e as políticas para os novos módulos em uma homologação dedicada. Decidir se é preciso importar dados da prévia. Como a prévia usa contas fictícias, o padrão é recomeçar sem importar.
5. Validar com exemplos reais de negócio, sem usar dados pessoais na prévia, se as métricas automáticas precisam de pesos, metas compostas ou regras adicionais de ciclo e conclusão.
