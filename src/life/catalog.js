const choice = (label, options) => ({ label, options });
const input = (label, type = 'text', required = false) => ({ label, type, required });
const reference = (label, collections, required = false) => ({ label, collections, required });
const notes = { note: input('Observações', 'textarea') };
const date = input('Data', 'date', true);
const due = input('Vencimento', 'date');
const value = input('Valor (R$)', 'money', true);
const optionalValue = input('Valor (R$)', 'money');
const routine = choice('Frequência', { nenhuma: 'Sem repetição', diaria: 'Diária', semanal: 'Semanal', mensal: 'Mensal' });
const status = choice('Situação', { previsto: 'Previsto', realizado: 'Realizado', cancelado: 'Cancelado' });

export const groups = {
  financeiro: {
    title: 'Central financeira',
    entities: {
      cartoes: ['Cartões', { closing: input('Dia de fechamento', 'day'), dueDay: input('Dia de vencimento', 'day'), limit: input('Limite (R$)', 'money'), ...notes }],
      faturas: ['Faturas', { card: reference('Cartão', ['cartoes'], true), month: input('Competência', 'month', true), due, status, ...notes }],
      movimentacoes: ['Receitas e despesas', { type: choice('Tipo', { receita: 'Receita', despesa: 'Despesa' }), value, date, category: input('Categoria'), invoice: reference('Fatura vinculada', ['faturas']), recurring: routine, status, ...notes }],
      obrigacoes: ['Dívidas e valores a receber', { type: choice('Tipo', { divida: 'Dívida', receber: 'A receber' }), value, due, parts: input('Quantidade de parcelas', 'parts'), status, ...notes }],
      contas: ['Contas fixas e assinaturas', { type: choice('Tipo', { fixa: 'Conta fixa', assinatura: 'Assinatura' }), value, due, recurring: routine, status, ...notes }],
      reservas: ['Reservas e metas financeiras', { type: choice('Tipo', { reserva: 'Reserva', meta: 'Meta' }), total: input('Valor-alvo (R$)', 'money'), current: input('Valor acumulado (R$)', 'money'), due, ...notes }],
    },
  },
  antonella: {
    title: 'Universo Antonella',
    entities: {
      familia: ['Rotina, escola e desenvolvimento', {
        type: choice('Tipo de registro', { escolar: 'Rotina escolar', extra: 'Atividade extracurricular', compromisso: 'Compromisso', vitamina: 'Vitamina registrada', despesa: 'Despesa', previdencia: 'Previdência', desenvolvimento: 'Desenvolvimento', conexao: 'Momento de conexão' }),
        date, time: input('Hora (opcional)', 'time'), recurring: routine, status, finance: reference('Despesa ou reserva vinculada', ['movimentacoes', 'reservas']),
        document: reference('Documento privado associado', ['documentos']), ...notes,
      }],
    },
  },
  fitness: {
    title: 'Fitness',
    entities: {
      treinos: ['Treinos e frequência', { date, status, duration: input('Duração (min)', 'integer'), ...notes }],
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
      cuidados: ['Rotinas e procedimentos', { type: choice('Tipo', { hidratacao: 'Capilar · hidratação', nutricao: 'Capilar · nutrição', reconstrucao: 'Capilar · reconstrução', skincare: 'Skincare', banho: 'Banho premium', procedimento: 'Procedimento' }),
        date, recurring: routine, status, product: reference('Produto vinculado', ['produtos']), ...notes }],
      produtos: ['Produtos e reposição', { quantity: input('Quantidade disponível', 'integer'), minimum: input('Avisar reposição a partir de', 'integer'), due: input('Validade ou reposição', 'date'), ...notes }],
    },
  },
  casa: {
    title: 'Organização da casa',
    entities: {
      ambientes: ['Ambientes', { ...notes }],
      tarefasdomesticas: ['Limpeza, organização e manutenção', { room: reference('Ambiente', ['ambientes']),
        type: choice('Tipo', { limpeza: 'Limpeza', organizacao: 'Organização', manutencao: 'Manutenção' }), date, recurring: routine, status, ...notes }],
    },
  },
  documentos: {
    title: 'Central de documentos',
    entities: {
      documentos: ['Documentos privados', { category: input('Categoria'), date: input('Data do documento', 'date'), reference: input('Referência externa opcional', 'url'),
        related: reference('Vínculo com registro', ['familia', 'treinos', 'medidas', 'cuidados', 'tarefasdomesticas', 'movimentacoes', 'projetos', 'metas', 'books']),
        file: input('Foto fictícia opcional', 'file'), ...notes }],
    },
  },
};

export const templates = Object.fromEntries(Object.values(groups).flatMap(group => Object.entries(group.entities)));
