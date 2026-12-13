# Roteiro físico de notificações no iPhone

Executar após autorização e em homologação privada, com conta fictícia, HTTPS confiável, dispositivo identificado, emissor isolado e assinatura habilitada. O ambiente de desenvolvimento atual usa transporte simulado e não é prova de entrega pela Apple.

| Passo | Execução | Aprovação |
| --- | --- | --- |
| Instalação | Abrir no Safari, escolher Adicionar à Tela de Início e abrir pelo ícone. | Abre em modo app, com o nome e ícone previstos. |
| Permissões | Recusar na primeira tentativa. Depois conceder por ação explícita da pessoa em uma segunda instalação ou dispositivo de teste. | A recusa mantém a fila sem inscrição ativa. A concessão mostra o estado do dispositivo. |
| App fechado | Agendar um aviso fictício, fechar o app, aguardar a janela do servidor. | Um único aviso chega. Registre hora agendada e hora de recepção. |
| Tela bloqueada | Bloquear o aparelho e repetir com uma ocorrência diferente. | O texto é genérico. Título, hábito e dados da conta não aparecem na tela bloqueada. |
| Reagendamento | Adiar um lembrete pendente e fazer o mesmo com um compromisso vinculado. | Nenhum aviso chega no horário anterior e há uma única entrega na nova hora. |
| Cancelamento | Cancelar uma ocorrência futura e desativar o dispositivo. | Nenhuma mensagem da ocorrência cancelada. Nenhum novo envio após a revogação. |
| Destino correto | Tocar no aviso genérico. Repetir com sessão ativa e expirada. | Abre a área de alertas prevista e respeita a recuperação de sessão, sem revelar dados antes do login. |

Registrar modelo do aparelho, versão do iOS, rede, relógio, estado de permissão e identificação anônima da ocorrência. Casos falhos devem ser repetidos em Wi‑Fi e rede móvel. Homologação termina quando os registros de fila, envio e aparelho concordarem. Liberação real exige aprovação separada.
