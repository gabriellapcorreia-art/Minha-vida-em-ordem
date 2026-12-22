# Revisão após a primeira inspeção no iPhone

A inspeção física encontrou navegação lenta, densidade irregular, formulários expostos e títulos legados nas áreas próprias. A aprovação visual e funcional do aplicativo permanece pendente.

## Primeira etapa

- O SDK Supabase 2.49.4 serializa getUser por meio de uma trava. Leituras simultâneas da mesma sessão agora compartilham a verificação em andamento. A sessão continua sendo consultada no servidor em novos ciclos e as políticas do banco continuam em vigor.
- As coleções do planejador vivem no mesmo documento. Listas simultâneas da mesma conta usam uma única leitura do documento, devolvendo cópias independentes. O compartilhamento termina com a resposta. A gravação continua lendo a revisão atual e repetindo o commit em caso de concorrência.
- A leitura do perfil ocorre junto com as preferências no início da sessão. Operações na mesma tela mantêm o conteúdo anterior durante a atualização e navegação para outra tela apresenta um estado de carregamento compacto. Trocar de conta limpa a interface como antes.
- Perfil, configuração da Aurora e backup ficam acessíveis em Configurações. As preferências posteriores usam grupos recolhíveis e cada área tem um único controle de visibilidade, com detalhes de favoritos, nome e posição. Ocultar uma área preserva os dados. O onboarding de cinco etapas permanece separado.
- Áreas próprias usam o cabeçalho contextual, três indicadores reais e a criação recolhida. O cenário fictício Cuidados com pets valida campo de espécie, inclusão de registro e favoritos. Ícones personalizados persistentes, sugestões específicas da Aurora e vínculos adicionais continuam na fila.
- O contrato anual ganhou um JSON Schema estrutural vinculado à validação real e ao pacote fictício completo. As dependências, duplicidades e permissões continuam a ser validadas pelo importador autenticado.

## Medição controlada

Node.js 24, doze execuções com dados fictícios e 75 ms por resposta simulada. O cenário faz três leituras legadas e quatro leituras de coleções do planejador em paralelo. Somente a autenticação foi serializada pelo simulador, reproduzindo a trava do SDK.

| Métrica | Antes | Depois |
|---|---:|---:|
| Mediana da operação | 607 ms | 152 ms |
| P95 da operação | 629 ms | 159 ms |
| Solicitações de identidade | 7 | 1 |
| Downloads do documento de trabalho | 4 | 1 |
| Leituras legadas | 3 | 3 |

Para repetir o cenário no checkpoint atual, use `node test/navigation-performance.mjs` com Node.js 24. No checkpoint anterior, execute o mesmo script apontando para as versões anteriores de `src/store.js` e `src/planner/store.js`.

A medição cobre a camada de dados. Não inclui rede real, tempo de inicialização, parse e layout do navegador nem o tempo fim a fim no Safari. O custo de carregamento do grafo inicial de JavaScript, as leituras paginadas da Agenda e o comportamento de redes móveis precisam de medição separada. As metas físicas de 500 ms, 1 s e 3 s ainda não ficam homologadas.

## Ponto de retomada

Medir abertura fria e navegação com o pacote real em Safari, com uma conta fictícia preenchida e uma conexão móvel. Depois, tratar os principais módulos de acordo com a ordem da fila consolidada, começando por Início, Agenda, Aurora e Evolução. O Perfil oferece indicação do fuso, escolha do fuso do dispositivo e prévia local de JPEG, PNG e WebP. HEIC/HEIF original continua pendente de conversão e validação física. Permanecem também as sugestões locais para áreas próprias, a revisão do Pote, a auditoria completa de contraste e VoiceOver e a restauração pela interface no iPhone.
