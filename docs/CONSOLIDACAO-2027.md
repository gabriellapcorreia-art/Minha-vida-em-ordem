# Consolidação e homologação privada

## Desenvolvimento validado

Os quatro grupos tiveram cenários de aceitação em Supabase descartável com dados fictícios. Os testes usam duas sessões para a mesma conta e uma terceira sessão de outra conta. O cenário de consolidação reutiliza outubro para cruzar registros de produtividade, rotina, gestão pessoal e demais áreas. A prévia e o banco descartável não persistem como ambiente de homologação.

- **Offline.** A fila criptografada exige desbloqueio e declaração de dispositivo pessoal. A revisão reaplica a data original do rascunho. O envio confirmado usa um identificador estável; conflitos impedem a confirmação e mantêm o rascunho. Bloquear a fila impede uma revisão em andamento de voltar a mostrar seu conteúdo. Partida a frio offline e sincronização de todo o aplicativo seguem em aberto.
- **Anexos.** O formato segmentado permite leitura de partes autenticadas individualmente. O adaptador local grava em arquivo temporário privado e publica o destino após a verificação. Destinos existentes permanecem intactos. A prova inclui um anexo fictício de 19 MiB; falta ligar o restaurador segmentado à experiência de backup da conta e aos anexos reais.
- **Tela estreita.** A navegação tem altura limitada e rolagem própria. As provas Chromium usam larguras de 360 e 390 px. Safari, VoiceOver, ditado e instalação física permanecem na homologação.

## Preparação da homologação

1. Selecionar um ambiente privado e persistente já autorizado, com autenticação, HTTPS, conta fictícia por avaliador e projeto de dados isolado. Nenhum provisionamento externo foi feito nesta rodada.
2. Validar a recuperação de sessão em dois navegadores, políticas de isolamento, exportação e restauração, retorno do serviço após reinício e cancelamento da fila de teste.
3. Executar instalação, ditado, acessibilidade e avisos em um iPhone autorizado. Conferir retrato, paisagem, VoiceOver, navegação por foco, app fechado, tela bloqueada, revogação e retomada de sessão. Registrar horários previstos e recebidos sem inserir dados privados. [Roteiro móvel](PILOTO-MOBILE.md) · [Roteiro de avisos](IPHONE-NOTIFICACOES.md)

## ChatGPT e IA externa

O Apps SDK documenta conexão de apps por MCP, autenticação e concessão de escopos. A experiência no ChatGPT e a sessão do Minha Vida em Ordem são distintas. Uma primeira validação futura pode usar um recurso fictício de leitura, autenticação revogável e escopo limitado. Instalação, descoberta e acesso dependem da conta e do workspace. Não existe comprovação de acesso ao histórico ou à memória da conta ChatGPT por esta integração. A compatibilidade atual dos links não foi verificada novamente nesta rodada porque o proxy do executor estava indisponível. [Apps SDK](https://developers.openai.com/apps-sdk/build/auth) · [MCP e conectores](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)

O código de desenvolvimento mantém a interpretação local e os testes do gateway, com transporte simulado. Saúde, documentos e informações familiares privadas precisam continuar fora do envio. Autorização, escopos, retenção, provedor, orçamento, revogação e escrita mediada exigem uma decisão separada antes do piloto. Nenhum provedor foi ativado.
