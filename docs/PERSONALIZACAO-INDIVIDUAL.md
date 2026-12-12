# Personalização, captura e arquitetura comercial

## Princípio

Cada conta configura a vida que pretende organizar. Catálogo, áreas próprias e sugestões são opcionais. Nome da assistente e Rosé & Amora são preferências individuais. A experiência padrão desta prévia começa neutra. A definição vigente de [Aurora 2027](AURORA-REQUISITOS.md) continua válida, com a regra mais recente de captura explícita e inequívoca de despesas sem confirmação adicional. Alterações sensíveis continuam a exigir confirmação.

## Funciona na prévia

- Configuração inicial com apelido, nome da assistente, paleta, tema, estilo, nível de proatividade, cartões com seleção visual e pergunta sobre a área que faltou. Ao salvar, a assistente inicia uma orientação local para registrar a primeira necessidade.
- Ativar e ocultar módulos em cartões ou por comandos. Também é possível renomear, ordenar e criar áreas pelo painel ou por comandos como “ativar Saúde”, “ocultar Saúde”, “renomear Saúde para Bem-estar”, “mover Saúde para 1” e “criar área Cuidados de animais”. Ocultar altera o menu e o acesso pela navegação. Os dados permanecem. Início, assistente e personalização são rotas essenciais.
- Áreas próprias com categorias, campos de texto, número e data, registros, tarefas, metas simples com alvo e progresso, lembretes com data e indicadores. Os lembretes dessas áreas aparecem no próprio espaço. O desenho é modular e dispensa código novo por cliente. Existe edição de itens e de nomes no painel.
- Filhos é opcional, admite nenhum, um ou vários espaços. Vínculos novos ficam no espaço selecionado e registros antigos sem referência são preservados. Cursos, projetos e áreas próprias permitem múltiplos registros independentes. Atividades profissionais e animais podem começar como áreas personalizadas.
- Captura na página inicial por texto ou ditado do teclado. Exemplos: “ideia: montar uma horta”, “tarefa: separar materiais”, “lembrete: fechar o portão amanhã às 18h”, “registrar despesa 20 reais: material”, “concluí caminhada”, “atualizar leitura: Título página 25”, “marcar dentista amanhã às 14h”. Quando o comando explícito tem destino conhecido, a captura pode gravar na área disponível mesmo oculta. Ativação permanece uma decisão da pessoa. Ideias vão ao banco de projetos por contexto quando ele estiver disponível, e tarefas sem projeto chegam à entrada da página inicial.
- A memória começa vazia. Uma entrada autorizada de preferência como “horário preferido: 19:20” orienta propostas sem hora e o horário padrão de monitoramento. Uma prioridade como “prioridade: estudos” ordena alertas daquela área primeiro. O estilo escolhido orienta o balanço. Rotinas propostas ainda pedem confirmação. O objetivo de menos de dez segundos é um alvo de usabilidade futuro para tarefa completa, incluindo digitação ou fala. O teste automatizado verifica um único envio sem confirmação adicional para despesa explícita.
- Backup cifrado do planejador com AES-GCM, senha derivada por PBKDF2 e salt e IV aleatórios. Cópias alteradas e senha incorreta são rejeitadas. O backup preserva a validação de titularidade e mescla registros sem sobrescrever. A senha não é armazenada e não há recuperação automática. Registros e anexos legados continuam com as limitações da exportação anterior.

## Persistência e execução em preparação

A migração isolada acrescenta preferências, campos e itens de áreas, com RLS, titularidade imutável e proteção contra vínculos entre contas. Também prepara vínculos de dependentes sem mover ou excluir linhas anteriores. O adaptador do browser continua usando contas fictícias e armazenamento isolado por identidade. Em produção, separar configuração da implantação da identidade da conta. O seletor de navegação não substitui permissões.

O adaptador de captura autenticada em `server/quick-capture.mjs` deriva o proprietário da sessão recebida do servidor. Prepara ações explícitas de hidratação e despesa, limitadas aos módulos permitidos, para o RPC privado validado anteriormente. O teste tenta passar outro titular e verifica que o corpo não determina a conta. Esse handler não está publicado e a prévia usa o simulador. Nenhum pagamento, movimentação externa ou alteração de tratamento é realizado.

## Pendências para homologação

- Conectar todos os módulos, áreas próprias e lembranças ao backend autenticado e fazer migração não destrutiva dos dados escolhidos. Definir isolamento comercial, integração de clientes e regras de compartilhamento.
- Selecionar modelo ou combinação de modelos após benchmark fictício, processo de privacidade e aprovação de custos. Usar resultados determinísticos sempre que possível. Veja [Comparação de modelos](MODELOS-AURORA.md).
- Ativar o worker independente com o app fechado e notificações próprias para iPhone somente após homologação de infra, permissões e políticas. A prévia monitora enquanto está aberta.
- Completar backup de dados legados e anexos, recuperação de ponta a ponta e política de retenção. Cópias do planejador são o escopo restaurável nesta etapa.
- Medir captura com pessoas reais em ambiente consentido e sem uso de seus dados pessoais no teste. Validar acessibilidade, tempo e taxa de correção antes de prometer menos de dez segundos.
