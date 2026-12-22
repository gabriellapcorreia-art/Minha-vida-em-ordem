import { icon } from '../icons.js';
import { conversationContext } from '../planner/conversation-context.js';
import { UserError } from '../errors.js';
import { queueCard } from '../planner/queue-view.js';
import { legacyCommand } from '../planner/assistant-legacy.js';
import { parseAgendaChange, prepareAgendaChange, applyAgendaChange } from '../planner/assistant-records.js';
import { moduleCommand } from '../planner/experience.js';
import { prepareBatch, parseOperation, executeBatch } from '../planner/aurora-executor.js';
import { parseCommand, toInstant, normalize } from '../domain.js';
import { interpretPlan, applyPlan } from '../planner/aurora-plan.js';
import { el, form, card, required, run, list } from '../ui.js';
import { lifeFields } from '../life/operations.js';
import { line } from './fields.js';

export async function executeCommand(ctx, input) {
  const hydration = input.trim().match(/^registrar hidrata[çc][ãa]o\s+(\d+)\s*ml$/i);
  if (hydration) {
    if (!ctx.planner || !ctx.enabledModules.includes('fitness')) return 'Este módulo está desativado nesta configuração.';
    const fields = await lifeFields('hidratacao', { name: 'Hidratação', date: ctx.today, volume: hydration[1] });
    await ctx.planner.recordAction('hidratacao', fields, 'registrar_hidratacao', crypto.randomUUID());
    return 'Hidratação registrada.';
  }
  const command = parseCommand(input, ctx.today);
  if (!command) return 'Comando não reconhecido. Use um dos exemplos.';
  const route = { purchase: 'compras', habit: 'habitos', event: 'agenda' }[command.type];
  if (!ctx.enabledModules.includes(route)) return 'Este módulo está desativado nesta configuração.';
  const db = ctx.store;
  if (command.type === 'purchase') {
    const rows = await db.list('compras');
    if (rows.some(row => !row.comprado && normalize(row.nome) === normalize(command.name))) return 'O item já está na lista.';
    await db.add('compras', { nome: required(command.name) });
    return 'Item adicionado à lista.';
  }
  if (command.type === 'habit') {
    const rows = (await db.list('habitos')).filter(row => row.ativo !== false && normalize(row.nome) === normalize(command.name));
    if (!rows.length) return 'Hábito ativo não encontrado.';
    if (rows.length > 1) return 'Há mais de um hábito com esse nome. Use o checklist.';
    await db.record(rows[0].id, command.day, 'concluido');
    return 'Hábito registrado no checklist de hoje.';
  }
  const inicio = toInstant(command.start, ctx.zone);
  const rows = await db.list('agenda');
  if (rows.some(row => row.status !== 'cancelado' && Date.parse(row.inicio) === Date.parse(inicio) &&
    normalize(row.titulo) === normalize(command.name))) return 'Esse compromisso já está na agenda.';
  await db.add('agenda', { titulo: required(command.name), inicio });
  return 'Compromisso adicionado à agenda.';
}

function savedReply(result) {
  if (result.duplicate) return 'Isso já foi registrado.';
  const notice = result.applied === 1 ? 'Pronto, salvei a alteração.' :
    result.applied > 1 ? 'Pronto, salvei ' + result.applied.toLocaleString('pt-BR') + ' alterações.' : '';
  return [notice,...(result.reads ?? [])].filter(Boolean).join('\n');
}

export function aurora(ctx, { quick = false } = {}) {
  const name = ctx.personal?.assistant ?? 'Aurora';
  const commandContext = quick ? { ...ctx, enabledModules: [...new Set([...ctx.enabledModules, ...ctx.availableModules])] } : ctx;
  const reply = el('p', quick ? '' : 'Como posso ajudar hoje?', 'aurora-reply');
  reply.setAttribute('role', 'status');
  const transcript = el('div',null,'chat-thread');
  transcript.setAttribute('aria-label','Histórico da conversa');
  const historyMessages = el('div',null,'chat-messages');
  const latest = el('div',null,'chat-turn');
  const turns = ctx.conversation ?? [];
  let currentTurn;
  function renderAnswer(node,text,summary = false,saved = false) {
    if (summary) {
      node.classList.add('chat-summary');
      const parts = text.split(' · ');
      node.replaceChildren(...parts.map(part => el('span',part,'chat-metric')));
    } else if (saved) {
      node.replaceChildren(icon('habitos'),el('span',text));
    } else node.textContent = text;
  }
  function pastMessage(turn) {
    const group = el('div',null,'chat-turn');
    group.append(el('p',turn.prompt,'chat-user'));
    if (turn.answer) {
      const answer = el('p',null,turn.saved ? 'chat-answer chat-saved' : 'chat-answer');
      renderAnswer(answer,turn.answer,turn.summary,turn.saved);
      group.append(answer);
    }
    if (turn.confirmations) group.append(confirmationCard(turn.confirmations));
    return group;
  }
  function confirmationCard(items) {
    const result = el('ul',null,'chat-confirmations');
    for (const [label,symbol] of items) {
      const item = el('li');
      item.append(icon(symbol),el('span',label));
      result.append(item);
    }
    return result;
  }
  if (!quick) {
    historyMessages.append(...turns.map(pastMessage));
    reply.classList.add('chat-answer');
    latest.append(reply);
    const greeting = el('div',null,'chat-introduction');
    const salutation = new Intl.DateTimeFormat('pt-BR',{timeZone:ctx.zone,hour:'numeric',hourCycle:'h23'}).format(new Date());
    const hour = Number(salutation);
    const mark = el('span',null,'chat-intro-mark');
    mark.append(icon('aurora'));
    const introduction = el('div');
    introduction.append(el('strong',hour < 12 ? 'Bom dia!' : hour < 18 ? 'Boa tarde!' : 'Boa noite!'),
      el('span','Como posso te ajudar hoje?'));
    greeting.append(mark,introduction);
    transcript.append(greeting,historyMessages,latest);
    reply.hidden = true;
    const observer = new MutationObserver(() => {
      if (!currentTurn) return;
      currentTurn.answer = reply.classList.contains('chat-summary') ? [...reply.children].map(node => node.textContent).join(' · ') : reply.textContent;
      if (reply.isConnected) reply.scrollIntoView({block:'nearest'});
    });
    observer.observe(reply,{childList:true,subtree:true,characterData:true});
  }
  function beginTurn(prompt) {
    if (quick) return;
    reply.hidden = false;
    if (currentTurn) {
      currentTurn.answer = reply.classList.contains('chat-summary') ? [...reply.children].map(node => node.textContent).join(' · ') : reply.textContent;
      historyMessages.append(pastMessage(currentTurn));
    }
    currentTurn = {prompt};
    turns.push(currentTurn);
    if (turns.length > 30) {
      turns.shift();
      historyMessages.firstElementChild?.remove();
    }
    latest.replaceChildren(el('p',prompt,'chat-user'),reply);
    reply.classList.remove('chat-saved','chat-summary');
    reply.classList.add('chat-processing');
    reply.textContent = 'Estou conferindo…';
  }
  function showCommit(result) {
    if (quick || !result.applied || result.duplicate) return;
    reply.classList.add('chat-saved');
    if (currentTurn) currentTurn.saved = true;
  }
  let pending;
  let lastChecklist;
  let lastBook;
  const continuity = conversationContext();
  const confirm = el('button', 'Confirmar registro privado');
  confirm.type = 'button';
  confirm.dataset.commandConfirmation = '';
  confirm.hidden = true;
  const discard = el('button', 'Cancelar confirmação', 'quiet');
  discard.type = 'button';
  discard.hidden = true;
  function resetConfirmation() {
    pending = undefined;
    confirm.hidden = true;
    discard.hidden = true;
  }
  discard.onclick = () => {
    resetConfirmation();
    reply.textContent = 'Operação cancelada.';
  };
  confirm.onclick = () => run(confirm, async () => {
    if (!pending) return;
    if (pending.batch) {
      const result = await executeBatch(ctx.planner, pending.batch, true);
      showCommit(result);
      if (!result.duplicate) continuity.remember(pending.batch);
      if (pending.batch.bookContext) lastBook = { id: pending.batch.bookContext, at: Date.now() };
      if (pending.batch.checklistContext) lastChecklist = { name: pending.batch.checklistContext, at: Date.now() };
      reply.textContent = savedReply(result);
      if (!quick && result.applied && !result.duplicate) renderAnswer(reply,reply.textContent,false,true);
    } else if (pending.agenda) reply.textContent = await applyAgendaChange(ctx, pending.agenda);
    else reply.textContent = await applyPlan(ctx, pending, true);
    resetConfirmation();
  });
  const editor = form(line(quick ? 'Captura rápida por texto ou ditado' : 'Comando', 'comando', 'text', 'required maxlength="1200"'), quick ? 'Registrar' : 'Enviar', async (data, node) => {
    resetConfirmation();
    ctx.clearNotice?.();
    beginTurn(data.comando.trim());
    try {
      const address = /^(?<name>[^,:]+)[,:]\s*(?<command>.+)$/u.exec(data.comando.trim())?.groups;
      if (address && normalize(address.name) === normalize(name)) data.comando = address.command;
      if (/^(adaptar|revisar) lembretes (?:de|dos) habitos$/.test(normalize(data.comando))) {
        const link = el('a', 'Revisar lembretes dos hábitos');
        link.href = '#aurora-config';
        reply.replaceChildren(link);
        node.reset();
        return;
      }
      const waterAndReading = /^bebi (\d+)\s*ml de água e li (\d+) páginas do meu livro[.!]?$/iu.exec(data.comando.trim());
      if (waterAndReading) data.comando = 'registrar hidratação ' + waterAndReading[1] + ' ml; li ' + waterAndReading[2] + ' páginas hoje';
      const followUp = continuity.correction(data.comando);
      if (followUp?.expired) throw new UserError('Informe o volume anterior e o novo: “corrigir hidratação: 250 ml para 300 ml”.');
      if (followUp) data.comando = followUp.command;
      const customization = await moduleCommand(ctx, data.comando.trim());
      if (customization) {
        reply.textContent = customization;
        node.reset();
        return;
      }
      const agenda = ctx.planner && !ctx.planner.canCommitMixed && !data.comando.includes(';') && parseAgendaChange(data.comando.trim());
      if (agenda) {
        pending = { agenda: await prepareAgendaChange(commandContext, agenda) };
        confirm.textContent = 'Confirmar alteração na agenda';
        confirm.hidden = false;
        discard.hidden = false;
        reply.textContent = 'Revise antes de confirmar. ' + agenda.verb + ' ' + pending.agenda.event.titulo + '.';
        node.reset();
        return;
      }
      const action = ctx.planner && interpretPlan(data.comando);
      const supported = ctx.planner && parseOperation(data.comando.trim());
      const mixed = ctx.planner?.canCommitMixed && !data.comando.includes(';') && legacyCommand(data.comando, ctx.today);
      if (ctx.planner && (mixed || /^j[áa] fiz (?:meu|minha) .+ e li .+ p[áa]ginas?[.!]?$/iu.test(data.comando.trim()) || data.comando.includes(';') || supported && ['hydration', 'expense', 'reading', 'external-event', 'routine-selection', 'routine-read', 'waiting-projects', 'routine', 'finish-care', 'capture', 'reminder', 'records', 'daily', 'agenda-series', 'productivity', 'study', 'reading-local', 'achievement', 'finance-local', 'bowel', 'care-today', 'fitness-report', 'house-complete', 'care-edit', 'care-replan', 'wish-forecast', 'wish-shopping', 'product-restock', 'document-reminder', 'diary-celebration', 'rename-custom-area'].includes(supported.type))) {
        const batch = await prepareBatch({ ...commandContext, correctionRecordId: followUp?.id, currentBook: Date.now() - (lastBook?.at ?? 0) < 600000 ? lastBook.id : undefined, lastChecklist: Date.now() - (lastChecklist?.at ?? 0) < 600000 ? lastChecklist.name : undefined }, data.comando);
        if (batch.requiresConfirmation) {
          pending = { batch };
          confirm.textContent = 'Confirmar alterações';
          confirm.hidden = false;
          discard.hidden = false;
          reply.textContent = 'Confira o que será alterado antes de confirmar:\n' + [...batch.steps, ...(batch.reads ?? [])].map(step => '• ' + step).join('\n');
        } else {
          const result = await executeBatch(ctx.planner, batch);
          showCommit(result);
          if (!result.duplicate) continuity.remember(batch);
          if (batch.bookContext) lastBook = { id: batch.bookContext, at: Date.now() };
          if (batch.checklistContext) lastChecklist = { name: batch.checklistContext, at: Date.now() };
          reply.textContent = supported?.type === 'hydration' && !data.comando.includes(';') && result.applied === 1 ? 'Hidratação registrada.' :
            savedReply(result);
          if (!quick && result.applied && !result.duplicate) {
            if (waterAndReading && currentTurn) {
              currentTurn.confirmations = [['Hidratação +' + waterAndReading[1] + ' ml','agua'],['Leitura +' + waterAndReading[2] + ' páginas','biblioteca']];
              reply.textContent = 'Prontinho! Registrei os dois.';
              latest.append(confirmationCard(currentTurn.confirmations));
            } else renderAnswer(reply,reply.textContent,false,true);
          }
        }
        node.reset();
        return;
      }
      if (action?.confirm) {
        pending = action;
        confirm.textContent = 'Confirmar registro privado';
        confirm.hidden = false;
        discard.hidden = false;
        reply.textContent = 'Confirme para guardar o texto como reflexão privada no diário.';
      } else {
        reply.textContent = action ? await applyPlan(ctx,action) : await executeCommand(commandContext,data.comando);
        if (!quick && ['resumo_hoje','balanco'].includes(action?.type)) {
          currentTurn.summary = true;
          renderAnswer(reply,reply.textContent,true);
        }
        if (!action && ['Hidratação registrada.','Item adicionado à lista.','Hábito registrado no checklist de hoje.',
          'Compromisso adicionado à agenda.'].includes(reply.textContent)) {
          showCommit({applied:1});
          if (!quick) renderAnswer(reply,reply.textContent,false,true);
        }
      }
      node.reset();
    } catch (error) {
      if (!quick) reply.textContent = error instanceof UserError ? error.message : 'Não consegui concluir. Tente novamente.';
      throw error;
    } finally {
      reply.classList.remove('chat-processing');
    }
  });
  if (quick) {
    const link = el('a', 'Conversar com ' + name);
    link.href = '#aurora';
    editor.elements.comando.placeholder = 'Escreva ou dite aqui';
    const capture = card('Captura rápida', editor, reply, confirm, discard, link);
    capture.classList.add('quick-capture');
    return capture;
  }
  editor.classList.add('chat-composer');
  const send = editor.querySelector('button');
  send.setAttribute('aria-label','Enviar');
  send.replaceChildren(icon('enviar'));
  editor.elements.comando.placeholder = 'Escreva uma mensagem…';
  addLocalDictation(editor,send);
  const history = el('div');
  if (ctx.planner) {
    const button = el('button', 'Mostrar alterações da Aurora', 'quiet');
    button.onclick = () => run(button, async () => {
      const rows = await ctx.planner.list('auroraHistory');
      history.replaceChildren(list(rows.slice(-10).reverse(), 'Sem alterações sensíveis registradas.', row => {
        const item = el('li');
        const labels = { registrar_reflexao: 'Reflexão guardada', registrar_hidratacao: 'Hidratação registrada' };
        item.textContent = (labels[row.action] ?? 'Alteração registrada') + ' · ' + row.date.slice(0, 10);
        return item;
      }));
    });
    const settings = el('a', 'Configurar memória, alertas e histórico');
    settings.href = '#aurora-config';
    const preferred = ctx.personal?.enabled?.find(key => ['agenda','habitos','financeiro','biblioteca','projetos','lembretes'].includes(key));
    const suggestedName = preferred && (ctx.moduleLabels[preferred] || ctx.moduleCatalog.get(preferred));
    const conversation = ctx.personal?.configured
      ? el('p', 'Por onde quer começar? Diga sua próxima ideia, tarefa, compromisso ou lembrete.' +
        (suggestedName ? ' Posso guiar você se disser “configurar ' + suggestedName + '”.' : '') +
        (ctx.personal.missing ? ' Área que você pediu: ' + ctx.personal.missing + '. Você pode dizer “criar área ' + ctx.personal.missing + '”.' : ''))
      : el('p', 'Experimente um comando.');
    const help = el('details');
    help.append(el('summary','Exemplos de comandos e ditado'),conversation,
      el('p','Use o ditado do teclado e revise o texto antes de enviar.'),
      el('p','Experimente “resumo de hoje”, “registrar hidratação 250 ml”, “balanço semanal” ou “registrar reflexão: meu texto”.'),
      el('p','Para reunir operações, separe cada comando por ponto e vírgula.'));
    const actions = el('div',null,'chat-actions');
    actions.append(confirm,discard);
    const suggestions = el('div',null,'chat-suggestions');
    suggestions.setAttribute('aria-label','Sugestões de conversa');
    const prompts = ['Resumo de hoje','Como foi essa semana?'];
    if (ctx.enabledModules.includes('projetos')) prompts.push('Minhas prioridades de hoje');
    if (ctx.enabledModules.includes('fitness')) prompts.push('Bebi 250 ml de água');
    if (ctx.personal?.configured) help.append(el('p','Para consultar o plano anual já importado, diga “resuma meu planejamento de 2027”.'));
    for (const prompt of prompts) {
      const suggestion = el('button',prompt,'quiet');
      suggestion.type = 'button';
      suggestion.onclick = () => {
        editor.elements.comando.value = prompt;
        editor.elements.comando.focus();
      };
      suggestions.append(suggestion);
    }
    const undo = el('a','Revisar ou desfazer operações');
    undo.href = '#aurora-config';

    if (ctx.enabledModules.includes('evolucao')) help.append(el('p','Exemplo: “registrar resultado da avaliação: Revisão mensal | hoje | concluí três etapas”.'));
    help.append(el('p','Informe qual registro e o que deve mudar. Exemplo: “corrigir hidratação: 250 ml para 300 ml”. Para reverter um lote, abra o histórico de operações.'));
    const tools = el('details',null,'chat-tools');
    tools.append(el('summary','Mais opções'),undo,help,button,history,settings,
      ...(ctx.planner.canCommitMixed && ctx.userId ? [queueCard(ctx)] : []));
    const chat = el('section',null,'chat-card chat-reference premium-chat');
    chat.append(el('h2','Comandos da ' + name),transcript,suggestions,actions,tools,editor);
    const syncSuggestions = () => { suggestions.hidden = turns.length > 0; };
    syncSuggestions();
    editor.addEventListener('submit',syncSuggestions);

    return chat;
  }
  const chat = el('section',null,'chat-card chat-reference premium-chat');
  chat.append(el('h2','Comandos da Aurora'),transcript,editor);
  return chat;
}

function addLocalDictation(editor,send) {
  const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  if (typeof Recognition?.available !== 'function' || !('processLocally' in Recognition.prototype)) return;
  const options = {langs:['pt-BR'],processLocally:true};
  void Promise.resolve().then(() => Recognition.available(options)).then(availability => {
    if (availability !== 'available' || !editor.isConnected) return;
    const control = el('button',null,'quiet chat-dictation');
    control.type = 'button';
    control.append(icon('microfone'));
    control.setAttribute('aria-label','Ditar mensagem');
    const state = el('span',null,'chat-dictation-status');
    state.setAttribute('role','status');
    const input = editor.elements.comando;
    control.onclick = () => {
      const recognition = new Recognition();
      recognition.lang = 'pt-BR';
      recognition.processLocally = true;
      const watch = new MutationObserver(() => {
        if (!editor.isConnected) {
          watch.disconnect();
          recognition.abort();
        }
      });
      recognition.onresult = event => {
        if (!editor.isConnected) return;
        const text = event.results[0]?.[0]?.transcript;
        if (text) input.value = [input.value.trim(),text.trim()].filter(Boolean).join(' ').slice(0,input.maxLength);
        input.focus();
      };
      recognition.onerror = () => { state.textContent = 'Ditado indisponível. Você pode usar o teclado.'; };
      recognition.onend = () => {
        watch.disconnect();
        control.disabled = false;
        if (state.textContent === 'Ouvindo…') state.textContent = '';
      };
      try {
        recognition.start();
        watch.observe(document.body,{childList:true,subtree:true});
        control.disabled = true;
        state.textContent = 'Ouvindo…';
      } catch {
        state.textContent = 'Ditado indisponível. Você pode usar o teclado.';
      }
    };
    send.before(control);
    editor.append(state);
  }).catch(() => {});
}
