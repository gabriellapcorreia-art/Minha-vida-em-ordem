# Grupo 3 · Primeira etapa de Finanças

| Fluxo | Comportamento de desenvolvimento | Próxima verificação ou entrega |
| --- | --- | --- |
| Caixa | Saldo informado ao fim do dia, ajustado por movimentos efetivos posteriores ligados à conta. Limites de cartão e receitas previstas aparecem separadamente | Transferências internas recalculam cada conta sem alterar receitas ou despesas. Falta conciliação de extratos. O saldo informado não é consultado em bancos |
| Cartões e faturas | Competência calculada por fechamento e vencimento. Compra parcelada, pagamento e estorno têm papéis distintos. A projeção de parcelas futuras não cria faturas novas | Crédito excedente registrado abate competências posteriores do mesmo cartão. Falta cobrir estorno repartido por várias competências. Decidir como representar adiantamento de parcelas |
| Recebíveis e dívidas | Conciliação total ou parcial, com data efetiva e conta. A previsão mantém só a parcela restante. A renegociação guarda o acordo anterior e os pagamentos | Estender correções de acordos já renegociados e registrar encargos discriminados a partir de valores fornecidos |
| Orçamento | Limite por categoria, competência e esfera. Compromissos no cartão são distintos do caixa. Pagamento da fatura não duplica as compras e só estornos categorizados alteram o orçamento daquela categoria | Desdobrar alertas configuráveis, transferências, investimentos e patrimônio |
| Recorrência | Contas fixas e assinaturas mantêm as frequências existentes no planejamento. A projeção é derivada, sem lançamentos extras | Pausa, retomada e reajuste por data alteram apenas as ocorrências projetadas. Falta validar as edições pela interface móvel |
| Aurora | Consultas locais de saldo, fatura, recebíveis, vencimentos e próximos meses. Registros e correções financeiras foram adicionados como operações internas confirmadas | Adicionar variações de comandos e acompanhar desempenho em uso real na futura homologação |

As decisões de cálculo desta etapa são reversíveis. A competência de uma fatura é o mês do vencimento. Quando o dia de vencimento cair até o fechamento, o vencimento é calculado no mês seguinte. Somente dados registrados entram na projeção. O saldo de fim do dia inclui os movimentos daquele dia segundo o valor informado.

A fila de notificações, a homologação privada persistente e o iPhone permanecem em desenvolvimento. Nenhuma operação acessa bancos, movimenta dinheiro ou aciona IA paga.

A [execução 49296935187](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49296935187) validou o checkpoint `70227fb` com dados fictícios. Ela cobre transferência e edição autenticadas, crédito por competência e pausa, retomada e reajuste. Permanecem as lacunas registradas na matriz, incluindo conciliação de extratos, estorno repartido, encargos discriminados e alertas.

Extratos fictícios podem ser importados por arquivo ou texto CSV com cabeçalho `data;descricao;valor;id`. A conciliação é explícita e usa lançamentos efetivos da mesma conta, com data e valor compatíveis. A Aurora consulta, vincula e desvincula linhas. Não há conexão com bancos.

Estornos vinculados preservam compra original, parcela informada e fatura de destino. A repartição usa um lote confirmado, e a soma é validada contra a compra e a parcela. Encargos bancários e de fatura ficam discriminados como juros, multa, tarifa ou outro encargo. Recebíveis de terceiros referenciam a compra e podem ser conciliados parcialmente. Estornos legados sem origem continuam identificados como registros avulsos.

Os três fluxos financeiros desta retomada passaram no [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49334097630), incluindo upload de CSV no Chromium autenticado, vinculação de extrato, encargos, estorno repartido e conciliação parcial de devolução. O cenário usa dados fictícios. Bancos e provedores externos não foram conectados.
