const choice = (label, options) => ({ label, options });
const input = (label, type = 'text', required = false) => ({ label, type, required });
const reference = (label, collections, required = false) => ({ label, collections, required });
const scope = { ...choice('Esfera financeira', { pessoal:'Pessoal', empresarial:'Empresarial' }), default:'pessoal' };
const notes = { note: input('Observações', 'textarea') };
const date = input('Data', 'date', true);
const due = input('Vencimento', 'date');
const value = input('Valor (R$)', 'money', true);
const optionalValue = input('Valor (R$)', 'money');
const routine = choice('Frequência', { nenhuma: 'Sem repetição', diaria: 'Diária', semanal: 'Semanal', mensal: 'Mensal', anual: 'Anual' });
const status = choice('Situação', { previsto: 'Previsto', realizado: 'Realizado', cancelado: 'Cancelado' });

export const groups = {
  saude: {
    title: 'Saúde',
    entities: {
      intestino: ['Saúde Intestinal', {}],
      refeicoes: ['Alimentação opcional', { date, time:input('Horário opcional','time'),
        food:input('Alimentos ou refeição','text'), ...notes }],
      atendimentos: ['Consultas, exames e retornos', {
        type: choice('Tipo', { consulta: 'Consulta', exame: 'Exame', retorno: 'Retorno', vacina: 'Vacina', checkup: 'Check-up', ginecologia: 'Acompanhamento ginecológico' }),
        specialty: input('Especialidade', 'text', true), professional:input('Profissional'), date, time: input('Hora', 'time'), status,
        result: input('Resultado ou orientação recebida', 'textarea'), document: reference('Documento privado', ['documentos']),
        expense:reference('Despesa já registrada',['movimentacoes']), ...notes,
      }],
      tratamentos: ['Prescrições, medicamentos e suplementos', {
        type: choice('Tipo', { prescricao: 'Prescrição registrada', medicamento: 'Medicamento registrado', suplemento: 'Suplemento registrado' }),
        specialty: input('Especialidade'), date, end: input('Fim informado', 'date'), time: input('Horário informado', 'time'), recurring: routine,
        instruction: input('Orientação recebida (transcrição)', 'textarea', true),
        document: reference('Documento privado', ['documentos']), ...notes,
      }],
      utilizacoes: ['Utilização de medicamentos e suplementos', {
        treatment:reference('Medicamento ou suplemento registrado',['tratamentos'],true), date,
        time:input('Horário registrado','time'), outcome:choice('Utilização informada',{utilizado:'Utilizado',omitido:'Não utilizado'}), ...notes,
      }],
      sintomas: ['Sintomas e ciclo menstrual', {
        type: choice('Tipo', { sintoma: 'Sintoma', ciclo: 'Registro do ciclo menstrual' }), date,
        intensity: input('Intensidade informada (0–10)', 'scale'), end: input('Fim observado', 'date'), ...notes,
      }],
    },
  },
  pessoal: {
    title: 'Desenvolvimento pessoal e emocional',
    entities: {
      diario: ['Diário, humor e reflexões', {
        type: choice('Tipo', { diario: 'Diário', humor: 'Humor', reflexao: 'Reflexão', autoestima: 'Autoestima', afirmacao: 'Afirmação', carta: 'Carta para o futuro' }),
        date, mood: choice('Como me senti', { sem_registro: 'Sem registro', baixo: 'Baixo', neutro: 'Neutro', bom: 'Bom', otimo: 'Ótimo' }),
        future: input('Data para reler', 'date'), note: input('Texto privado', 'textarea', true),
      }],
    },
  },
  espiritualidade: {
    title: 'Espiritualidade',
    entities: {
      espiritual: ['Orações, gratidão e estudos', {
        type: choice('Tipo', { oracao: 'Oração', gratidao: 'Gratidão', reflexao: 'Reflexão', estudo: 'Estudo', compromisso: 'Compromisso', pratica:'Prática pessoal' }),
        date, time: input('Hora', 'time'), status:choice('Situação',{...status.options,arquivado:'Arquivado'}), recurring: routine, source: input('Referência de estudo'), ...notes,
      }],
    },
  },
  social: {
    title: 'Relacionamentos e vida social',
    entities: {
      social: ['Datas, aniversários e memórias', {
        type: choice('Tipo', { data: 'Data importante', aniversario: 'Aniversário anual', presente: 'Presente', programa: 'Programa', compromisso: 'Compromisso', memoria: 'Memória' }),
        date, time: input('Hora', 'time'), nickname: input('Apelido (opcional)'), value: optionalValue,
        document: reference('Documento ou foto privada', ['documentos']), status:choice('Situação',{...status.options,arquivado:'Arquivado'}), ...notes,
      }],
    },
  },
  viagens: {
    title: 'Viagens e experiências',
    entities: {
      destinos: ['Destinos desejados e viagens', {
        city: input('Destino', 'text', true), date: input('Ida', 'date'), end: input('Volta', 'date'),
        photo:reference('Foto privada do destino',['documentos']),
        state: choice('Etapa', { desejado: 'Desejada', planejado: 'Planejada', reservado: 'Reservada', realizado: 'Realizada', cancelado: 'Cancelada' }),
        budget: input('Orçamento (R$)', 'money'), goal:reference('Meta vinculada',['metas']), ...notes,
      }],
      roteiros: ['Roteiros, reservas e experiências', {
        trip: reference('Viagem vinculada', ['destinos'], true),
        type: choice('Tipo', { roteiro: 'Roteiro', reserva: 'Reserva', familia: 'Experiência em família' }),
        date, time: input('Hora', 'time'), value: optionalValue, status:choice('Situação',{...status.options,arquivado:'Arquivado'}),
        document: reference('Documento privado', ['documentos']), finance: reference('Despesa já registrada', ['movimentacoes']), ...notes,
      }],
    },
  },
  desejos: {
    title: 'Lista de desejos',
    entities: {
      desejos: ['Produtos desejados', {
        category: input('Categoria'), value: optionalValue, reference: input('Link do produto', 'url'),
        priority: choice('Prioridade', { baixa: 'Baixa', normal: 'Normal', alta: 'Alta' }),
        state: choice('Situação', { desejado: 'Desejado', planejado: 'Planejado', adquirido: 'Adquirido', arquivado: 'Arquivado' }),
        photo: reference('Foto vinculada', ['documentos']), due: input('Data planejada', 'date'), ...notes,
      }],
    },
  },

  financeiro: {
    title: 'Central financeira',
    entities: {
      orcamentos: ['Orçamentos por categoria', { scope, category:input('Categoria do orçamento','text',true),
        month:input('Competência do orçamento','month',true), value, ...notes }],
      transferencias: ['Transferências entre contas', { scope, value, date,
        fromBank:reference('Conta de origem',['saldos'],true), toBank:reference('Conta de destino',['saldos'],true), status, ...notes }],
      extratos: ['Extratos importados', {}],
      saldos: ['Contas bancárias e posição de caixa', { scope, value, date:input('Data-base do saldo (fim do dia)','date',true),
        balanceType:{...choice('Natureza do saldo',{credor:'Positivo ou zero',devedor:'Negativo'}),default:'credor'}, ...notes }],
      cartoes: ['Cartões', { closing: input('Dia de fechamento', 'day'), dueDay: input('Dia de vencimento', 'day'), limit: input('Limite (R$)', 'money'), scope, ...notes }],
      faturas: ['Faturas', { card: reference('Cartão', ['cartoes'], true), month: input('Competência', 'month', true), due, status, scope, ...notes }],
      movimentacoes: ['Receitas e despesas', { type: choice('Tipo', { receita: 'Receita', despesa: 'Despesa' }), value, date, category: input('Categoria'), invoice: reference('Fatura vinculada', ['faturas']),
        invoiceRole:{...choice('Papel na fatura',{compra:'Compra',pagamento:'Pagamento realizado ou previsto',estorno:'Estorno no cartão',encargo:'Encargo na fatura'}),default:'compra'},
        originalPurchase:reference('Compra original do estorno',['movimentacoes']), refundPart:input('Parcela estornada','parts'),
        chargeType:{...choice('Natureza do valor',{principal:'Principal',juros:'Juros',multa:'Multa',tarifa:'Tarifa',outro:'Outro encargo'}),default:'principal'},
        installments:input('Número de parcelas no cartão','parts'), obligation:reference('Obrigação ou recebível liquidado',['obrigacoes']),
        obligationPart:input('Parcela da obrigação','parts'), bank:reference('Conta bancária',['saldos']), scope, project: reference('Projeto vinculado', ['projetos']), recurring: routine, status, ...notes }],
      obrigacoes: ['Dívidas e valores a receber', { type: choice('Tipo', { divida: 'Dívida', receber: 'A receber' }), category:input('Categoria'), purchase:reference('Compra para terceiro',['movimentacoes']), value, due, parts: input('Quantidade de parcelas', 'parts'), status, scope, ...notes }],
      contas: ['Contas fixas e assinaturas', { type: choice('Tipo', { fixa: 'Conta fixa', assinatura: 'Assinatura' }), category:input('Categoria'), value, due, recurring: routine, status, scope, ...notes }],
      ajustescontas: ['Alterações programadas de contas', { bill:reference('Conta fixa ou assinatura',['contas'],true),
        date, action:choice('Alteração',{pausar:'Pausar',retomar:'Retomar',reajustar:'Reajustar valor'}), value:optionalValue, ...notes }],
      reservas: ['Reservas e metas financeiras', { type: choice('Tipo', { reserva: 'Reserva', meta: 'Meta', investimento:'Investimento' }), total: input('Valor-alvo (R$)', 'money'), current: input('Valor acumulado (R$)', 'money'), due, scope, ...notes }],
    },
  },
  filhos: {
    title: 'Filhos',
    entities: {
      dependentes: ['Espaços individuais', { relation:input('Vínculo familiar'), birthday:input('Data de nascimento (opcional)','date'), photo:reference('Foto privada do espaço',['documentos']), ...notes }],
      familia: ['Rotina, escola e desenvolvimento', {
        child: reference('Espaço individual', ['dependentes']),
        type: choice('Tipo de registro', { escolar: 'Rotina escolar', extra: 'Atividade extracurricular', compromisso: 'Compromisso', vitamina: 'Vitamina registrada', despesa: 'Despesa', previdencia: 'Previdência', desenvolvimento: 'Desenvolvimento', conexao: 'Momento de conexão', tarefa:'Tarefa', saude:'Acompanhamento de saúde', leitura:'Leitura', memoria:'Memória', conquista:'Conquista familiar', passeio:'Passeio', tradicao:'Tradição' }),
        date, time: input('Hora (opcional)', 'time'), recurring: routine, status:choice('Situação',{...status.options,arquivado:'Arquivado'}), finance: reference('Despesa ou reserva vinculada', ['movimentacoes', 'reservas']),
        habit:input('Hábito privado associado'), health:reference('Registro de saúde existente',['atendimentos','tratamentos','sintomas']),
        document: reference('Documento privado associado', ['documentos']), photo:reference('Foto privada associada',['documentos']), ...notes,
      }],
    },
  },
  fitness: {
    title: 'Fitness',
    entities: {
      treinos: ['Treinos e frequência', { date, modality:input('Modalidade personalizada'), status, duration: input('Duração (min)', 'integer'), ...notes }],
      exercicios: ['Exercícios e cargas', { workout: reference('Treino', ['treinos']), sets: input('Séries', 'integer'), repetitions: input('Repetições', 'integer'), load: input('Carga (kg)', 'decimal'), ...notes }],
      medidas: ['Medidas e bioimpedância', { date, weight: input('Peso (kg)', 'decimal'), waist: input('Cintura (cm)', 'decimal'), hip: input('Quadril (cm)', 'decimal'),
        fat: input('Gordura corporal (%)', 'percent'), muscle: input('Massa muscular (kg)', 'decimal'), water: input('Água corporal (%)', 'percent'),
        photo: reference('Foto de evolução', ['documentos']), ...notes }],
      hidratacao: ['Hidratação', { date, volume: input('Volume (ml)', 'positive', true), ...notes }],
    },
  },
  beleza: {
    title: 'Beleza e autocuidado',
    entities: {
      cuidados: ['Rotinas e procedimentos', { type: choice('Tipo', { hidratacao: 'Capilar · hidratação', nutricao: 'Capilar · nutrição', reconstrucao: 'Capilar · reconstrução', skincare: 'Skincare', skincare_dia:'Skincare diurno', skincare_noite:'Skincare noturno', banho: 'Banho premium', procedimento: 'Procedimento', acidificacao:'Capilar · acidificação', lamelar:'Capilar · água lamelar', lavagem:'Capilar · lavagem', unhas:'Unhas e cutículas', maos:'Mãos', pes:'Pés', labios:'Lábios', depilacao:'Depilação' }),
        date, recurring: routine, intervalDays:input('Intervalo em dias (opcional)','positive'), time:input('Horário opcional','time'), status, habit:input('Hábito vinculado'), product: reference('Produto vinculado', ['produtos']), ...notes }],
      produtos: ['Produtos e reposição', { category:input('Categoria do produto'), photo:reference('Foto privada do produto',['documentos']), quantity: input('Quantidade disponível', 'integer'), minimum: input('Avisar reposição a partir de', 'integer'), due: input('Validade ou reposição', 'date'), ...notes }],
    },
  },
  casa: {
    title: 'Organização da casa',
    entities: {
      ambientes: ['Ambientes', { ...notes }],
      tarefasdomesticas: ['Limpeza, organização e manutenção', { room: reference('Ambiente', ['ambientes']),
        type: choice('Tipo', { limpeza: 'Limpeza', organizacao: 'Organização', manutencao: 'Manutenção', armarios:'Organização de armários', roupas:'Lavagem de roupas', cama:'Troca de roupa de cama', reposicao:'Reposição' }), date, recurring: routine, intervalDays:input('Intervalo em dias (opcional)','positive'), status,
        habit:input('Hábito vinculado'), restock:input('Item a repor ao concluir'), ...notes }],
    },
  },
  documentos: {
    title: 'Central de documentos',
    entities: {
      documentos: ['Documentos privados', { person:input('Pessoa de referência'), category: input('Categoria'), date: input('Data do documento', 'date'),
        expires:input('Validade','date'), reference: input('Referência externa opcional', 'url'),
        related: reference('Vínculo com registro', ['familia', 'treinos', 'medidas', 'cuidados', 'tarefasdomesticas', 'movimentacoes', 'projetos', 'metas', 'books', 'atendimentos', 'tratamentos', 'diario', 'espiritual', 'social', 'destinos', 'roteiros', 'desejos']),
        file: input('Foto privada opcional', 'file'), ...notes }],
    },
  },
};

export const templates = Object.fromEntries(Object.values(groups).flatMap(group => Object.entries(group.entities)));
