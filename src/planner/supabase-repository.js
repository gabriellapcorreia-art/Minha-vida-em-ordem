import { UserError } from '../errors.js';

export function supabaseRepository(db) {
  async function write(name, args) {
    let result = await db.rpc(name, args);
    if (result.error && !result.error.code) result = await db.rpc(name, args);
    if (result.error) {
      if (result.error.code === '40001') return false;
      if (result.error.code === '23P01') throw new UserError('A Agenda mudou. Escolha um horário disponível.');
      if (result.error.code === '23505') throw new UserError('Já existe um registro igual. Confira antes de tentar novamente.');
      if (result.error.code === '22023') throw new UserError('Revise os dados ou o tamanho do espaço antes de salvar.');
      throw result.error;
    }
    return true;
  }
  return {
    async backup() {
      const { data, error } = await db.rpc('mvo_export_backup');
      if (error) throw error;
      return data;
    },
    async readRevision(owner) {
      const { data, error } = await db.from('mvo_workspaces').select('revision').eq('user_id', owner).maybeSingle();
      if (error) throw error;
      return data ?? { revision:0 };
    },
    async read(owner) {
      const { data, error } = await db.from('mvo_workspaces').select('revision,records').eq('user_id', owner).maybeSingle();
      if (error) throw error;
      return data ?? { revision: 0, records: {} };
    },
    commit(owner, expected, writeId, records) {
      return write('mvo_commit_workspace', { owner_id: owner, expected_revision: expected, operation_id: writeId, new_records: records });
    },
    async readLegacy(owner, name, id) {
      if (!['habitos','habitos_registros','agenda','compras'].includes(name)) throw new UserError('Origem indisponível.');
      const { data, error } = await db.from(name).select('*').eq('user_id', owner).eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    commitStudyPlan(owner, expected, operation, records, agenda) {
      return write('mvo_commit_study_plan', { owner_id:owner, expected_revision:expected,
        operation_id:operation, new_records:records, expected_agenda:agenda });
    },
    commitMixed(owner, expected, operation, records, actions) {
      const command = actions.length > 16 && actions.every(row=>['agenda','habitos'].includes(row.table)) ? 'mvo_commit_annual_plan' : 'mvo_commit_mixed';
      return write(command, { owner_id: owner, expected_revision: expected, operation_id: operation,
        new_records: records, legacy_actions: actions });
    },
    restore(owner, expected, writeId, records, legacy) {
      const compatible = { ...legacy,
        conquistas: (legacy.conquistas ?? []).map(row => ({ arquivado: false, ...row })),
        agenda: (legacy.agenda ?? []).map(row => ({ arquivado: false, serie_excecao: false, revisao_origem:0, ...row })),
        compras: (legacy.compras ?? []).map(row => ({ arquivado:false, revisao_origem:0, ...row })),
        habitos_registros: (legacy.habitos_registros ?? []).map(row => ({ revisao_origem:0, ...row })),
        habitos: (legacy.habitos ?? []).map(row => ({ programacao: [], ...row })),
      };
      return write('mvo_restore_backup', { owner_id: owner, expected_revision: expected, operation_id: writeId, new_records: records, legacy: compatible });
    },
  };
}
