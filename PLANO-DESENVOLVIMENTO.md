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
