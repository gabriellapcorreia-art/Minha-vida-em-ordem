# Preparação para comercialização e personalização

## O que já está disponível

O registro modular permite selecionar áreas e configurar nome e título por implantação. O tema Rosé & Amora oferece tokens CSS, três modos de cor e preferência por movimento reduzido. As contas pessoais têm isolamento pelas políticas do Supabase existentes. A configuração de visibilidade dos módulos limita a interface e não concede permissões de dados.

## Etapas propostas

| Prioridade | Trabalho | Critério antes de avançar |
| --- | --- | --- |
| Antes de uso com clientes | Definir público inicial e operação de conta. Implementar recuperação de acesso, confirmação, revogação e suporte. | Fluxos testados com duas contas, dispositivos distintos, sessão encerrada e perda de acesso. |
| Antes de uso com clientes | Separar desenvolvimento, homologação e produção. Versionar migrações, verificar políticas e executar testes de integração a cada release. | Testes de CRUD, isolamento de registros e objetos, migração e retorno a uma versão anterior. |
| Antes de uso com clientes | Revisar privacidade, acessibilidade e continuidade. Definir exportação, encerramento de conta, retenção, backups e plano de restauração. | Critérios de privacidade aprovados, restauração exercitada em homologação e revisão por teclado, contraste e leitor de tela. |
| Antes de uso com clientes | Controlar SDK e dependências por versão, testar atualizações e definir CSP e cabeçalhos no servidor escolhido. | O pacote de publicação tem dependências reprodutíveis, um teste de atualização e rastreio de incidentes sem conteúdo pessoal. |
| Personalização | Separar configuração de marca, logotipo, tokens com contraste validado, domínio e módulos. Definir provisionamento e ambiente por cliente. | Duas implantações demonstram marcas e configurações independentes mantendo os mesmos testes de isolamento. |
| Operação comercial | Definir planos, limites de armazenamento e suporte. Medir consumo por cliente sem registrar notas, fotos ou credenciais em logs. | Modelo de custo e política de privacidade aprovados, com alertas e recuperação de falhas testados. |

## Decisões para aprovação

1. Público principal, canais e formato do primeiro piloto.
2. Modelo de isolamento. A opção inicial mais simples é uma implantação e um projeto Supabase por cliente. Uma base compartilhada exige organizações e membros, papéis, chaves de titularidade e revisão de RLS entre clientes.
3. Limites da personalização. Definir se marca, domínio, temas e módulos são configurados pela equipe ou administrados pelo cliente.
4. Política de retenção e exclusão, exportação, recuperação, backups e níveis de suporte.
5. Escopo de planos e cobrança, teto de custos e autorização antes de qualquer contratação, teste hospedado que grave dados ou publicação.
