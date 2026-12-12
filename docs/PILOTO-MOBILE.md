# Roteiro de avaliação mobile

## Onde testar

- Prévia privada da nuvem com dados fictícios. Use a@example.invalid, b@example.invalid ou c@example.invalid, senha teste. Esse endereço usa o simulador e guarda dados no navegador. Use outro perfil do navegador para reiniciar o teste sem apagar a conta atual. Não digite dados pessoais.
- A versão com persistência real usa Supabase em loopback. Execute a pilha descartável com o mesmo esquema de teste e inicie `npm run preview` com `MVO_DISPOSABLE=yes`, `MVO_PREVIEW_SUPABASE_ORIGIN=http://127.0.0.1:54321` e a chave publicável local em `MVO_PREVIEW_PUBLIC_KEY`. O servidor recusa origens remotas e chaves privilegiadas. O GitHub Actions valida essa versão em Chromium e encerra o Supabase descartável ao concluir.

## Como medir

Inicie o cronômetro antes do primeiro gesto ou palavra. Inclua abrir a área, escrever ou ditar, revisar, recuperar erros e verificar o registro final. Pare quando vir a confirmação ou conferir a gravação na área certa. Registre tempo, toques, dúvidas e correções. Repita três vezes em sessões independentes. Compare texto e ditado separadamente. O script `node test/usability-pilot.mjs` mede um roteiro automatizado, incluindo gestos e digitação simulada a 65 ms por caractere. Ele não mede tempo para pensar, falar ou corrigir o ditado no iPhone.

| Tarefa | Começar | Sucesso |
| --- | --- | --- |
| Configurar | Tela inicial de entrada | Ver seu apelido, nome da assistente, paleta e módulos selecionados. |
| Capturar por texto | Início | Ditar ou escrever “registrar despesa 25 reais: caderno”. Confirmar uma despesa. Repetir em outra sessão com ditado para comparar. |
| Operar duas áreas | Início | Usar “registrar hidratacao 250 ml; registrar despesa 12 reais: livro”. Conferir as duas gravações. |
| Personalizar área | Início | Criar “Horta fictícia”, adicionar campo Data de plantio e ver o campo no formulário. |
| Configurar rotina | Início | Usar “planejar autocuidado: pausa amanhã às 20h semanalmente”. Rever e confirmar a rotina e seu lembrete. |
| Consultar | Início | Pedir “balanço semanal”. Conferir o volume registrado. |
| Lembrete | Início | Registrar “lembrete: separar caderno hoje às 20h”, abrir Lembretes e localizar o item. |
| Alerta | Início | Ativar verificações em Configurar assistente e informar orçamento inferior ao gasto fictício. Ver um aviso interno. |
| Navegar | Tela inicial | Encontrar Finanças, Agenda e voltar ao Início sem perder dados. |

## iPhone físico

Abrir em Safari com HTTPS e adicionar à Tela de Início. Conferir nome, ícone, retorno à sessão, layout, VoiceOver e ditado do teclado. O aplicativo web registra service worker sem cachear registros. Para testar push efetivo, usar iOS 16.4 ou posterior, abrir pela Tela de Início, configurar um emissor Web Push autorizado e conceder permissão em uma ação intencional. Testar permissão recusada, revogação, tela bloqueada, entrega em rede celular, toque que abre a área correta e ausência de texto sensível na notificação. O manifesto e registro do worker são verificáveis em Chromium. Inscrição e recuperação de falha foram testadas por simulação. O envio externo ainda depende do emissor e do dispositivo físico.

## Limites técnicos

As coleções novas usam um documento JSONB por conta com revisão. As sete tabelas legadas mantêm RLS e suas chaves. A sincronização é por leitura autenticada ao navegar ou recarregar. Não há sincronização realtime nem modo offline de edição. O gateway de IA separa interpretação, proposta e aprovação. A simulação consulta áreas e cadastra registros catalogados. Ainda faltam operações de edição e conclusão por IA para todos os módulos e a validação de referências dependentes no gateway. Pagamentos e alterações de tratamento não são habilitados.

O backup real reúne as coleções ativas do planejador e as tabelas legadas no mesmo snapshot SQL, busca as fotos vinculadas e cifra antes do download. Restauração na mesma conta mescla sem sobrescrever. Fotos são verificadas e enviadas antes da transação de dados. Uma falha pode deixar um arquivo próprio disponível para retentar, e a repetição não sobrescreve arquivo diferente. Limites: 4 MB de registros em cada parte do banco, 18 MB de fotos externas e 32 MB para a carga cifrada. Fotos embutidas nos módulos acompanham o JSON. Sessões, credenciais, históricos privados internos de desfazer e objetos órfãos não entram na cópia.

## Medições em Chromium móvel simulado

Em viewport de 390 px, a execução de referência registrou configuração e entrada em 3,2 s, despesa por texto em 2,5 s, gravação em duas áreas em 4,3 s, área com campo em 2,2 s, rotina aprovada em 3,8 s, consulta em 1,1 s, lembrete em 2,7 s, conferência de alerta em 0,3 s e navegação em 0,2 s. São tempos de automação em dados fictícios. A avaliação manual mede também compreensão, fala, releitura e correções.

## Segunda rodada no iPhone

1. Entre com uma conta fictícia e selecione Rosé & Amora, ou outra paleta para comparar.
2. Dite “gastei doze reais na feira”, revise para “gastei 12 reais na feira” se o teclado transcrever por extenso e envie. Repita o lançamento e confira o aviso de duplicidade.
3. Dite ou escreva “gastei 18 reais na farmácia; bebi 250 ml de água”. Confira as duas áreas.
4. Crie “Oficina”, depois envie “criar área Oficina: Inventário | data=amanhã” e confirme. Experimente “mostrar área Oficina”, “corrigir área Oficina: Inventário | anotações=Material revisado” e “finalizar área Oficina: Inventário”.
5. Crie um compromisso separado na Agenda. Experimente “adiar compromisso: Revisão | data=amanhã | hora=14:00” e confira a nova data.
6. Abra Safari em retrato e paisagem. Explore campos, botões, teclado, leitura em voz alta e navegação de volta ao início. Registre onde precisou corrigir ou tocar mais de uma vez.
7. Adicione o app à Tela de Início. Confirme ícone, abertura e volta à sessão. A prévia fictícia e o receptor HTTPS isolado permitem verificar partes separadas do fluxo. A entrega real por Web Push no iPhone ainda exige um piloto autorizado com inscrição válida.
