# Expansão privada do Minha Vida em Ordem

## O que pode ser avaliado

A prévia usa as contas fictícias a@example.invalid e b@example.invalid, senha teste, e armazenamento de navegador segregado por identidade. Use somente dados fictícios. O modelo da prévia não é uma fronteira contra quem tem acesso às ferramentas de desenvolvimento do mesmo navegador. As novas rotas continuam desligadas na inicialização usada pelo aplicativo integrado ao Supabase.

| Área | Fluxos da prévia |
| --- | --- |
| Financeiro | Receitas e despesas, cartões, faturas totalizadas pelas despesas vinculadas, dívidas e recebíveis com parcelas, contas fixas e assinaturas, reservas, metas e previsão mensal em reais. |
| Universo Antonella | Registros de escola, atividades, compromissos, vitaminas, despesas, previdência, desenvolvimento e momentos de conexão. Vínculos com registros financeiros e documentos. Agenda por ação explícita nas categorias que representam compromissos. |
| Fitness | Treinos, frequência por dias realizados, exercícios, séries, repetições e cargas, medidas, peso e dados de bioimpedância, fotos de evolução vinculadas a documento e hidratação. |
| Beleza e autocuidado | Rotinas capilares por hidratação, nutrição e reconstrução, skincare, banho premium e procedimentos. Produtos, estoque e sinal de reposição. |
| Casa | Cadastro de ambientes, limpeza, organização e manutenção, com frequência e criação da próxima ocorrência sem duplicar a mesma data. |
| Documentos | Metadados por categoria e proprietário, busca, vínculos, exportação JSON e fotos fictícias de até 256 KB para validar a navegação. |

A previsão usa centavos e separa previsto de realizado. Uma fatura resume as despesas vinculadas e não entra como segunda despesa. Dívidas e recebíveis têm estimativas por parcela sem gerar lançamentos paralelos. Contas fixas têm previsão por frequência. Reservas e metas mostram seus valores separadamente da previsão. As datas de recorrência mensal ajustam o dia inexistente para o fim do mês. Conciliação, pagamento integrado e juros não fazem parte deste ciclo.

A tarefa é a origem de seu compromisso. Na prévia, o mesmo UUID é usado nas duas áreas. Criar com prazo gera compromisso, editar prazo ou hora atualiza a data e concluir ou cancelar atualiza a situação. Remover o prazo cancela o compromisso existente e preserva o histórico. Se a gravação da agenda falhar depois de salvar a tarefa, a prévia mostra sincronização pendente e permite repetir o salvamento com o mesmo UUID. As migrações entregam a atualização relacional e atômica em PostgreSQL. Os compromissos vinculados são editados a partir de Projetos. Os responsáveis são rótulos ou referências a contatos particulares e não recebem acesso. O modelo preserva a fronteira de proprietário para eventual compartilhamento.

## Persistência e políticas

O arquivo em `supabase/migrations/` é preparado exclusivamente para testes e homologação futura. `planner_records` registra categorias de conteúdo com valores específicos em JSON validado no adaptador. Persistência hospedada deverá mapear as referências a `planner_links`, onde a mesma identidade é obrigatória nas duas pontas. Projetos e tarefas têm referências com a mesma identidade. Prioridade, custo, estados e dependências das tarefas têm restrições próprias. Atualizações não podem mover IDs, proprietários ou tipos de registro. A eliminação definitiva não é concedida ao cliente. O arquivo não é aplicado ao Supabase hospedado.

O bucket futuro `documentos-privados` é privado e permite inserir apenas no caminho dono/documento/arquivo com documento existente na própria conta. O bucket admite PNG, JPEG e PDF com limite de 10 MB. Leitura por URL assinada e upload são verificados em ambiente descartável. A prévia não faz upload ao bucket. A exportação JSON da prévia inclui os metadados e as fotos fictícias que o usuário da prévia já pode consultar. Uma exportação comercial de anexos deverá autenticar a conta, resolver seus arquivos no servidor, aplicar os limites escolhidos e registrar a operação.

Os formulários chamam operações nomeadas e validadas em `src/life/operations.js`. A Aurora demonstra o mesmo contrato com “registrar hidratação 250 ml”. Operações de escrita futuras devem usar DTOs permitidos por módulo e os mesmos controles de autorização, validação e idempotência das telas.

## Decisões para uma próxima entrega

1. Compartilhamento seletivo por registro, papéis e convites, incluindo visibilidade de dados de familiares, saúde e finanças, revogação e auditoria.
2. Fluxo financeiro de conciliação, fechamento dos cartões, taxas, juros, amortização, múltiplas moedas e movimentação entre reservas.
3. Regras de recorrência avançada, lembretes, replanejamento em lote e resolução de conflito caso outro cliente altere um compromisso vinculado.
4. Documentos privados com upload de arquivos reais, verificação de conteúdo, versão, exportação com anexos, limites, retenção e política de exclusão.
5. Homologação do adaptador persistente dos novos módulos, incluindo migração dos campos tipados e decisão sobre retenção de registros do ambiente de demonstração. Nenhum dado fictício precisa ser importado por padrão.
