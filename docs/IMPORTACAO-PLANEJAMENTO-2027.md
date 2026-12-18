# Preparação e importação do planejamento anual

1. Faça uma cópia de segurança cifrada da conta fictícia de homologação.
2. Prepare um JSON UTF-8 do formato `mvo-planejamento`, versão 1, com até 256 KB. Use uma chave permanente para cada área e registro. O exemplo adiante usa somente dados fictícios.
3. Entre na conta de destino. Em **Perfil → Importar um planejamento anual**, selecione o arquivo e toque em **Validar e visualizar**. Confira ano, visão, número de áreas, nomes e prazos.
4. Confirme a prévia apenas se ela corresponder à conta e ao plano pretendidos. O lote cria registros em suas áreas, associa tarefas a projetos e mantém o resumo em Perfil. Não sobrescreve registros existentes.
5. Confira Metas, Projetos, Hábitos, Agenda e Finanças em outra sessão da mesma conta. Um acontecimento esperado ainda não libera o prazo. Confirme-o em Evolução depois da ocorrência.
6. Se houver erro, abra o planejamento em Perfil e use **Reverter este lote**. O aplicativo bloqueia reversões quando detecta alterações ou novos vínculos com os registros importados. Agenda é arquivada e hábitos são desativados, com seus registros históricos preservados.

```json
{
  "format": "mvo-planejamento",
  "version": 1,
  "year": 2027,
  "key": "exemplo-ficticio",
  "vision": "Reservar tempo para aprender e descansar.",
  "priorities": ["Estudo", "Descanso", "Saúde", "Casa", "Organização"],
  "areas": [{"key": "aprendizado", "name": "Aprendizado", "summary": "Preparar o curso."}],
  "january": ["Organizar as primeiras leituras."],
  "rules": ["Rever a agenda antes de assumir novos prazos."],
  "review": ["semanal", "mensal", "trimestral", "anual"],
  "metrics": ["Sessões registradas e observações da revisão."],
  "routines": {"minima": "Ler", "habitual": "Ler e revisar", "completa": "Ler, revisar e planejar"},
  "records": [
    {"key": "prova", "type": "acontecimento", "name": "Prova fictícia", "condition": "Comparecer à prova", "date": "2027-01-18", "alternative": "2027-01-25"},
    {"key": "curso", "type": "projeto", "name": "Curso fictício", "event": "prova", "offset": 1},
    {"key": "etapa-1", "type": "tarefa", "name": "Reunir materiais", "project": "curso"},
    {"key": "etapa-2", "type": "tarefa", "name": "Escolher aulas", "project": "curso", "dependencies": ["etapa-1"]},
    {"key": "meta", "type": "meta", "name": "Concluir formação", "mode": "projetos", "project": "curso", "period": "anual", "dream": true, "area": "aprendizado"},
    {"key": "leitura", "type": "habito", "name": "Leitura fictícia", "versions": ["minima", "habitual", "completa"]},
    {"key": "revisao", "type": "agenda", "name": "Revisão fictícia", "date": "2027-01-23", "time": "09:00", "minutes": 30},
    {"key": "cursos", "type": "orçamento", "name": "Orçamento de cursos", "category": "Cursos", "month": "2027-01", "amount": 200}
  ]
}
```

O formato aceita até cinco prioridades, até 60 áreas e até 160 registros. Agenda e Hábitos exigem sessão autenticada e os módulos ativos. O lote combinado aceita até 16 registros dessas duas áreas. Para manter o rollback previsível, comece com uma amostra e divida calendários maiores em pacotes com chaves distintas. As referências por chave têm escopo dentro do pacote.

Visão, prioridades centrais, janeiro, regras, ritmos de avaliação e indicadores são informações consultáveis do pacote. Ainda precisam de mapeamento específico para rotinas com frequências variadas, planejamento financeiro detalhado, avaliações e evidências como registros operacionais. O formulário de importação usa hábitos diários e pode associá-los às versões da rotina em uma conta que ainda não tenha configuração. O número de áreas e prioridades não obriga as futuras clientes a usar o planejamento pessoal de exemplo.
