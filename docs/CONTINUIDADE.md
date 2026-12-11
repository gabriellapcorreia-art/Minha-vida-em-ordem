# Continuidade do Minha Vida em Ordem 2027

## Requisitos confirmados

- Manter a identidade Rosé & Amora, a responsividade e os fluxos do Protótipo 004.
- Usar autenticação por e-mail e senha e preservar a separação de dados por conta.
- Usar a agenda, os hábitos, os checklists e as demais tabelas existentes sem alterar o projeto hospedado durante este ciclo.
- Proteger fotos com buckets privados e manter as notas existentes.
- Deixar explícito que a Aurora reconhece comandos locais e ainda não usa IA.
- Usar `desenvolvimento-2027` para trabalho e testes. Qualquer validação que escreva no projeto hospedado depende de autorização específica.

## Arquitetura

| Arquivo | Responsabilidade |
| --- | --- |
| `src/bootstrap.js` | Inicia o aplicativo com a configuração da implantação. |
| `src/deployment.js` | Define URL e chave publicável do Supabase e permite personalizar o nome, título e módulos ativos. |
| `src/product.js` | Fornece a configuração padrão e valida as rotas habilitadas. |
| `src/app.js` | Coordena autenticação, temas, navegação e o ciclo de carregamento das páginas. |
| `src/views.js` e `src/modules/` | Registram e implementam as áreas do produto. |
| `src/domain.js` | Concentra regras de datas, fusos e interpretação de comandos. |
| `src/store.js` | Centraliza o acesso aos dados e ao armazenamento por proprietário. |
| `src/ui.js` e `src/styles.css` | Oferecem componentes e os tokens da identidade Rosé & Amora. |

Para personalizar uma implantação, configure `deployment.product.name`, `title` e `enabledModules`. O início permanece disponível. Uma rota desativada fica fora da navegação, e comandos da Aurora que dependam dela são recusados antes de acessar dados. Esses controles são de apresentação. A autenticação e as políticas de linha e de objetos no Supabase são a fronteira de acesso. Uma implantação por cliente pode apontar para seu próprio projeto Supabase. Isolamento entre organizações num projeto compartilhado exigirá um modelo de titularidade e políticas aprovados.

Para adicionar um módulo, implemente uma função de renderização em `src/modules/` que recebe o contexto de sessão e devolve elementos da interface. Registre a rota em `src/views.js`, escreva testes e valide o contrato de persistência antes de adicionar tabelas. As vistas usam a camada de dados existente. Os formulários usam texto seguro para exibir conteúdo gravado.

Datas do checklist seguem o fuso do perfil. A agenda usa a data e a hora locais escolhidas para calcular o instante. Um compromisso de dia inteiro grava o meio-dia no fuso do perfil, e a interface mostra apenas a data. O início e o fim são inclusivos na apresentação de compromissos de dia inteiro. Eventos com hora continuam usando o horário selecionado. Cancelamento e desativação preservam histórico. A exclusão exercitada nos testes é de artefatos sintéticos, pelo transporte de integração. Ela permanece ausente da interface de produção.

## Decisões de produto pendentes

| Área | O que falta decidir para implementar |
| --- | --- |
| Metas | Como representar progresso e se uma meta se vincula a hábitos ou projetos. |
| Projetos | Quais registros, estados e relações o primeiro fluxo precisa. |
| Estudos | Se a primeira entrega organiza matérias, sessões, tarefas ou outro fluxo. |
| Biblioteca | Se o acervo inicial reúne livros, documentos, links ou outro tipo de item, e se inclui upload. |
| Checklists | Se haverá listas independentes além dos checklists diários de hábitos e como devem funcionar. |

O plano cita expansão de módulos, estudos, projetos e documentos em alto nível. Os fluxos, campos e permissões acima dependem de definição antes de adicionar telas e persistência. A estrutura modular já está disponível para incorporar esses módulos.

## Testes

### Suíte de navegador e unidade

Com Node.js 24 e Chromium disponíveis, execute `npm ci` e `npm test`. Playwright e PGlite têm versões fixadas no lockfile. Use `CHROMIUM_PATH` se o executável estiver em outro local. O teste de navegador intercepta o SDK e usa um simulador local. Os testes em PGlite executam o esquema SQL com duas identidades e verificam regras de acesso, CRUD e isolamento sem API externa. A prévia `npm run preview` serve a interface na porta 3000 com CSP, sem chamadas externas e com as contas visíveis na página.

### Integração com Auth, PostgREST e Storage

1. Inicialize o Supabase CLI em um diretório descartável e confirme que ele não está vinculado a um projeto hospedado. Inicie o stack local com Docker e aplique `test/integration/local-schema.sql` ao Postgres local. O arquivo recria campos, constraints e políticas em uma base vazia de teste.
2. Configure `MVO_TEST_URL` para a origem local da API e `MVO_TEST_PUBLIC_KEY` para a chave publicável ou anon local. Configure `MVO_PROVISION_LOCAL=yes` para o script criar duas contas fictícias descartáveis. Use confirmação de e-mail desativada no stack local ou forneça contas locais já confirmadas pelas variáveis abaixo.
3. Execute `npm run test:supabase`. O teste valida senha inválida, sessão, criação, leitura, atualização, exclusão, bloqueios entre contas, acesso anônimo, upload nos dois buckets e leitura por URL assinada. O script limita a limpeza aos IDs e caminhos gerados nessa execução. Descarte o stack local ao concluir.

**Projeto hospedado, somente após autorização.** Forneça duas contas fictícias já confirmadas em `MVO_TEST_EMAIL_A`, `MVO_TEST_PASSWORD_A`, `MVO_TEST_EMAIL_B` e `MVO_TEST_PASSWORD_B` por variáveis protegidas. Forneça também `MVO_TEST_URL`, `MVO_TEST_PUBLIC_KEY`, a referência exata em `MVO_APPROVED_PROJECT` e `MVO_APPROVED_WRITES=yes`. O script recusa criar contas hospedadas e recusa chaves de serviço. A execução inclui uma nota temporária e uma foto em cada bucket, com limpeza dos próprios artefatos. Não coloque senhas em argumentos de shell, arquivos versionados ou mensagens.

## Documentos para a próxima etapa

- [Proposta dos quatro módulos](PROPOSTA-MODULOS.md) para aprovação de campos, fluxos e relações.
- [Preparação para comercialização](COMERCIALIZACAO.md) para decisões de isolamento, configuração e operação.
- [Diagnóstico do Docker](TESTES-DOCKER.md) para escolher um ambiente de integração com capacidade adequada.
- [Planejador 2027 em ambiente isolado](PLANEJADOR-ISOLADO.md) para escopo implementado, testes completos e limites da prévia.
- [Expansão privada](EXPANSAO-PRIVADA.md) para os seis domínios, a migração isolada e o contrato de operações para Aurora.
