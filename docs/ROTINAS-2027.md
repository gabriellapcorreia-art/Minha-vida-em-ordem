# Rotinas, bem-estar e evolução

## Implementação na prévia

| Área | Recursos |
| --- | --- |
| Saúde | Registros privados por especialidade, consultas, exames e resultados, retornos, vacinas, prescrições transcritas, medicamentos, suplementos, sintomas, ciclo menstrual e documentos. O lembrete vinculado usa a hora, a frequência e o intervalo informados no registro de origem. O aplicativo não gera prescrições, doses ou recomendações. |
| Desenvolvimento pessoal | Diário, humor, reflexões, autoestima, afirmações e cartas com data para reler. Uma ação explícita publica apenas o título e a data no Pote das Conquistas e reutiliza o mesmo identificador. |
| Espiritualidade | Orações, gratidão, reflexões, estudos e compromissos, com registros recorrentes e agenda quando aplicável. |
| Relacionamentos | Datas, aniversários anuais, presentes, programas, compromissos e memórias. Apelidos locais e vínculos com documentos privados. |
| Viagens | Destinos desejados, orçamento, roteiros, reservas, experiências em família e referências a documentos ou despesas existentes. A estimativa da viagem usa os itens do roteiro. |
| Lista de desejos | Produtos com prioridade, estado, categoria, preço, foto de documento e endereço HTTP(S). Uma ação cria ou atualiza a previsão do mesmo desejo, sem registrar uma compra. O lançamento já liquidado ou cancelado deve ser revisado na Central financeira. |
| Evolução | Balanços semanais a partir da segunda-feira, mensais e anuais até hoje. Mostra metas atuais, hábitos, estudos, conquistas e indicadores agregados. Um dia de hábito não feito exige registro explícito. Ausência, não programado e não realizado ficam separados. |
| Início | Saudação e frase local, agenda, prioridades, hidratação, checklists, metas, lembretes e conquistas discretas, mais intenção da manhã e reflexão da noite gravadas no mesmo dia. |

## Lembretes, iPhone e privacidade

A listagem no app permite recorrência diária, semanal, mensal ou anual e marcações únicas por ocorrência. A exportação iCalendar usa UID estável, título genérico, classificação privada e alerta para ocorrências com horário. Datas mensais ou anuais inexistentes são puladas. A hora exportada é local e flutuante para seguir o horário escolhido no dispositivo. O arquivo contém data e hora e ainda é informação privada. O app não controla como o calendário de destino sincroniza esses dados. A geração de arquivos foi testada; a importação e o alerta devem ser verificados em iPhone antes de prometer entrega.

| Caminho | Estado ou requisito |
| --- | --- |
| Agenda e lembrete dentro do aplicativo | Disponíveis durante o uso. Não dependem de push. |
| Calendário nativo | Exportação voluntária de arquivo .ics. A pessoa importa e verifica o alerta. Uma atualização no app não altera sozinha um evento importado no Calendário. |
| Notificações locais nativas do iPhone | Exigem app nativo autorizado e UserNotifications. Não há app iOS nativo nesta etapa. |
| Web Push no iPhone | Web apps na Tela de Início, iOS/iPadOS 16.4 ou posterior, permissão solicitada após interação, service worker, inscrição e servidor de entrega. A fila com chave idempotente foi modelada e o envio permanece inativo. |
| Telas bloqueadas e entregas futuras | Usar texto genérico e oferecer preferências, revogação e teste da experiência real. Nunca enviar diagnóstico, nome de menor, valor financeiro ou texto do diário na notificação. |

Fontes oficiais consultadas: [Web Push no iOS, WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) e [Notificação local, Apple UserNotifications](https://developer.apple.com/documentation/usernotifications/scheduling-a-notification-locally-from-your-app).

## Aurora e conversas do ChatGPT

A prévia usa interpretação local de frases conhecidas. “Resumo de hoje” consulta agenda e hidratação. “Registrar reflexão: …” pede confirmação explícita, grava uma vez e inclui no histórico apenas tipo de ação, alvo e data, sem cópia do texto. O ditado do teclado é uma entrada opcional, sujeita às configurações de privacidade do dispositivo. A prévia não usa microfone próprio nem transcrição remota. A interpretação extensível usa intenções tipadas e validação da operação. Qualquer modelo futuro deverá produzir propostas e passar por autenticação, autorização, validação, confirmação e registro de alterações, com menos dados possíveis.

A API de Conversations/Responses mantém conversas criadas para o aplicativo. A documentação consultada não oferece um endpoint para listar ou sincronizar o histórico pessoal existente no ChatGPT. A exportação oficial da própria conta permite obter um arquivo escolhido pela pessoa. Uma importação futura deve selecionar apenas trechos escolhidos, mostrar uma prévia e excluir conteúdo sensível por padrão. Uma integração via Apps SDK autenticada por OAuth pode disponibilizar ações do aplicativo dentro de conversas em que a pessoa use o app, sujeita a escopos e confirmação. Ela não concede leitura geral dos chats da conta. Conversas antigas não foram acessadas ou importadas nesta etapa.

Fontes oficiais consultadas: [Conversations API](https://developers.openai.com/api/reference/resources/conversations/), [estado de conversas da API](https://developers.openai.com/api/docs/guides/conversation-state/), [exportação do ChatGPT](https://help.openai.com/en/articles/7260999) e [autenticação do Apps SDK](https://developers.openai.com/apps-sdk/build/auth).

## Persistência, backup e restauração

As coleções privadas do planejador continuam isoladas na prévia. A nova migração estende RLS, impede dois rituais na mesma conta e data e deduplica marcações, origens de lembretes e futuras entregas. A fila é legível somente pelo dono e não pode ser preenchida por contas do app. Ainda não existe trabalhador de entrega.

A cópia restaurável inclui somente os registros do planejador e os anexos fictícios nele guardados. É versionada, exige a mesma conta, é limitada a 4 MB e só adiciona dados ausentes. A exportação de agenda, hábitos, compras, perfil, conquistas e notas é separada, sem anexos e para leitura. A prévia não restaura as tabelas legadas. Os arquivos baixados ficam sob controle da pessoa e não são enviados a terceiros.

A persistência e as políticas são verificadas em banco descartável. Antes de uso com dados reais, separar homologação de produção, decidir retenção, backup criptografado, restauração completa incluindo anexos e controle de exportação. A restauração de produção deve ter verificação de integridade, restauração de ensaio e validação de titularidade de arquivos. O acesso a documentos, dados médicos, finanças e menores continua privado por padrão.

## Decisões para aprovar depois

- Plataforma e canais de notificação, uso de app iOS, horário silencioso, entrega genérica e teste de importação real em iPhone.
- Acesso, retenção e exclusão de dados de saúde e de menores, consentimento e eventual compartilhamento seletivo.
- Backups criptografados, políticas de armazenamento e restauração de registros anteriores e anexos.
- Escopos, custo e política de privacidade de um futuro modelo, reconhecimento de voz remoto ou Apps SDK. Decidir se haverá importação seletiva de trechos de conversas exportadas.
- Homologação, política de auditoria, schema tipado final e promoção futura. O projeto hospedado fica fora desta etapa.
