import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { createPlanner } from '../src/planner/store.js';
import { executeBatch, prepareBatch } from '../src/planner/aurora-executor.js';

const today = '2027-01-01';
function setup() {
  const data = new Map();
  return { planner: createPlanner({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }, async () => 'ficticia', null),
    enabledModules: ['financeiro','fitness','filhos','saude'], today };
}
const times = [];
function scenarios(label, items, commands) {
  for (const item of items) for (const [variant, build] of Object.entries(commands)) {
    test(label + ' · ' + item + ' · ' + variant, async () => {
      const ctx = setup();
      const [message, verify] = await build(ctx, item);
      const start = performance.now();
      await verify(message);
      times.push(performance.now() - start);
    });
  }
}

scenarios('Despesa em pt-BR', ['farmácia','feira','passagem','lanche','estacionamento','papelaria','mercado','livraria','cinema','bazar'], {
  centavos: (_, item) => expense('Gastei R$ 12,35 na ' + item, 12.35, today, item, _),
  milhares: (_, item) => expense('Paguei R$ 1.234,56 com ' + item, 1234.56, today, item, _),
  ontem: (_, item) => expense('Gastei 22 reais em ' + item + ' ontem', 22, '2026-12-31', item, _),
  duplicado: (ctx, item) => ['gastei 20 no ' + item, async message => {
    await executeBatch(ctx.planner, await prepareBatch(ctx, message));
    await assert.rejects(executeBatch(ctx.planner, await prepareBatch(ctx, message)), /igual/);
    assert.equal((await ctx.planner.list('movimentacoes')).length, 1);
  }],
  lote: (ctx, item) => ['gastei 20 com ' + item + '; bebi 350 ml de água', async message => {
    const result = await executeBatch(ctx.planner, await prepareBatch(ctx, message));
    assert.equal(result.applied, 2);
    assert.equal((await ctx.planner.list('hidratacao'))[0].volume, 350);
  }],
  ambiguidade: (ctx, item) => ['paguei um pouco com ' + item, async message => {
    await assert.rejects(prepareBatch(ctx, message), /ainda não entende/);
    assert.equal((await ctx.planner.list('movimentacoes')).length, 0);
  }],
});
function expense(message, amount, date, name, ctx) {
  return [message, async input => {
    await executeBatch(ctx.planner, await prepareBatch(ctx, input));
    const [row] = await ctx.planner.list('movimentacoes');
    assert.equal(row.value, amount);
    assert.equal(row.date, date);
    assert.equal(row.name, name);
  }];
}

const area = async ctx => ctx.planner.save('customAreas', { name: 'Oficina' });
const itemSeed = async (ctx, item) => ctx.planner.save('customEntries', { name: item, area: (await area(ctx)).id });
scenarios('Área própria', ['Organizar ferramentas','Inventário','Manutenção','Orçamento','Entrega','Revisão','Proposta','Material','Limpeza','Arquivo'], {
  cadastro: async (ctx, item) => {
    await area(ctx);
    return ['criar área Oficina: ' + item + ' | data=depois de amanhã', async message => {
      const plan = await prepareBatch(ctx, message);
      await assert.rejects(executeBatch(ctx.planner, plan), /Confirme/);
      await executeBatch(ctx.planner, plan, true);
      assert.equal((await ctx.planner.list('customEntries'))[0].day, '2027-01-03');
    }];
  },
  correcao: async (ctx, item) => {
    await itemSeed(ctx, item);
    return ['corrigir área Oficina: ' + item + ' | anotações=Material revisado', async message => {
      await executeBatch(ctx.planner, await prepareBatch(ctx, message), true);
      assert.equal((await ctx.planner.list('customEntries'))[0].note, 'Material revisado');
    }];
  },
  consulta: async (ctx, item) => {
    await itemSeed(ctx, item);
    return ['mostrar área Oficina: ' + item, async message =>
      assert.ok((await executeBatch(ctx.planner, await prepareBatch(ctx, message))).reads[0].includes(item))];
  },
  reagendar: async (ctx, item) => {
    await itemSeed(ctx, item);
    return ['adiar área Oficina: ' + item + ' | data=amanhã', async message => {
      await executeBatch(ctx.planner, await prepareBatch(ctx, message), true);
      assert.equal((await ctx.planner.list('customEntries'))[0].day, '2027-01-02');
    }];
  },
  concluir: async (ctx, item) => {
    await itemSeed(ctx, item);
    return ['finalizar área Oficina: ' + item, async message => {
      await executeBatch(ctx.planner, await prepareBatch(ctx, message), true);
      assert.equal((await ctx.planner.list('customEntries'))[0].done, true);
    }];
  },
  conflito: async (ctx, item) => {
    const row = await itemSeed(ctx, item);
    return ['editar área Oficina: ' + item + ' | título=Alterado', async message => {
      const plan = await prepareBatch(ctx, message);
      await ctx.planner.save('customEntries', { name: 'Mudou em outra sessão' }, row.id);
      await assert.rejects(executeBatch(ctx.planner, plan, true), /mudou/);
    }];
  },
});

test('universos individuais mantêm eventos homônimos separados e exigem escopo', async () => {
  const ctx = setup();
  const first = await ctx.planner.save('dependentes', { name: 'Pessoa fictícia A' });
  const second = await ctx.planner.save('dependentes', { name: 'Pessoa fictícia B' });
  for (const child of [first, second]) await ctx.planner.save('familia', { name: 'Escola', date: today, type: 'escolar', recurring: 'nenhuma', status: 'previsto', child: 'dependentes:' + child.id });
  await assert.rejects(prepareBatch(ctx, 'cancelar familia: Escola'), /filho=nome/);
  const result = await executeBatch(ctx.planner, await prepareBatch(ctx, 'cancelar familia: Escola | filho=Pessoa fictícia A'), true);
  assert.equal(result.applied, 1);
  assert.deepEqual((await ctx.planner.list('familia')).map(row => row.status), ['cancelado','previsto']);
});

test.after(() => {
  const p95 = times.sort((a, b) => a - b)[Math.ceil(times.length * .95) - 1];
  console.log('Corpus local: ' + times.length + ' casos completos · p95 ' + p95?.toFixed(2) + ' ms · sem chamadas externas.');
});

test('Agenda rege data relativa e duração, preserva ID e rejeita alterações concorrentes', async () => {
  const { parseAgendaChange, prepareAgendaChange, applyAgendaChange } = await import('../src/planner/assistant-records.js');
  const ctx = setup();
  ctx.enabledModules.push('agenda');
  ctx.zone = 'America/Sao_Paulo';
  const appointment = { id: 'ficticio', titulo: 'Revisão', inicio: '2027-01-01T15:00:00.000Z', fim: '2027-01-01T16:00:00.000Z', status: 'agendado', dia_inteiro: false };
  ctx.store = { list: async () => [appointment], update: async (_table, id, patch) => {
    assert.equal(id, 'ficticio');
    Object.assign(appointment, patch);
  } };
  await applyAgendaChange(ctx, await prepareAgendaChange(ctx, parseAgendaChange('adiar compromisso: Revisão | data=amanhã | hora=14:00')));
  assert.equal(appointment.inicio, '2027-01-02T17:00:00.000Z');
  assert.equal(appointment.fim, '2027-01-02T18:00:00.000Z');
  const cancellation = await prepareAgendaChange(ctx, parseAgendaChange('cancelar compromisso: Revisão'));
  appointment.titulo = 'Outra revisão';
  await assert.rejects(applyAgendaChange(ctx, cancellation), /mudou/);
  assert.equal(appointment.status, 'agendado');
});
