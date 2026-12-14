import { UserError } from '../errors.js';
import { normalize } from '../domain.js';
import { cents } from './operations.js';

export function parseStatement(text, bank) {
  const lines = text.trim().split(/\r?\n/);
  if (lines[0]?.replace(/^\uFEFF/,'').trim() !== 'data;descricao;valor;id' || lines.length < 2 || lines.length > 101) {
    throw new UserError('Use o cabeçalho data;descricao;valor;id e importe até 100 linhas.');
  }
  return lines.slice(1).map((line,index) => {
    const match = /^(\d{4}-\d{2}-\d{2});([^;]{1,150});(-?\d{1,9}(?:[,.]\d{1,2})?);([\w.-]{1,80})$/.exec(line.trim());
    if (!match || !Number.isFinite(Date.parse(match[1])) || new Date(match[1]).toISOString().slice(0,10) !== match[1] ||
        !Number(match[3].replace(',','.')) || !match[2].trim()) throw new UserError('Confira a linha ' + (index + 2) + ' do extrato.');
    const amount = Number(match[3].replace(',','.'));
    return {name:match[2].trim(),date:match[1],value:Math.abs(amount),type:amount > 0 ? 'receita' : 'despesa',
      bank, externalId:match[4], movement:''};
  });
}

export function statementCandidates(row, movements) {
  const eligible = movements.filter(item => item.bank === row.bank && item.status === 'realizado' && item.type === row.type &&
    (!item.invoice || item.invoiceRole === 'pagamento'));
  const exact = eligible.filter(item => item.date === row.date && cents(item.value) === cents(row.value));
  const divergent = eligible.filter(item => !exact.includes(item) && normalize(item.name) === normalize(row.name));
  return {exact,divergent};
}

export function statementStatus(row, movements, entries) {
  const {exact,divergent} = statementCandidates(row,movements);
  if (row.movement) return exact.some(item => item.id === row.movement) ? 'Conciliado' : 'Vínculo divergente';
  if (exact.length > 1 || exact.some(item => entries.some(other => other.id !== row.id && other.movement === item.id))) return 'Possível duplicidade';
  if (exact.length) return 'Lançamento existente';
  return divergent.length ? 'Divergência de data ou valor' : 'Sem lançamento correspondente';
}

export function validateStatement(row, list) {
  if (!list('saldos').some(item => 'saldos:' + item.id === row.bank)) throw new UserError('Conta indisponível.');
  const entries = list('extratos');
  if (entries.some(item => item.id !== row.id && item.bank === row.bank && item.externalId === row.externalId)) {
    throw new UserError('Identificador de extrato já importado para esta conta.');
  }
  if (row.movement && (!statementCandidates(row,list('movimentacoes')).exact.some(item => item.id === row.movement) ||
      entries.some(item => item.id !== row.id && item.movement === row.movement))) {
    throw new UserError('Corrija a divergência ou o vínculo duplicado antes de conciliar.');
  }
}

export function statementLink(row, movement, today) {
  return [{kind:'extratos',id:row.id,before:row,fields:{movement},validate:validateStatement},
    {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{action:'statement_link',target:row.id,
      previousMovement:row.movement || '',movement,effective:today,date:new Date().toISOString()}}];
}
