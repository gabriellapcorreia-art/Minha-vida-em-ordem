# Diagnóstico do Docker e opções de teste

## Resultado medido

O ambiente usa Docker rootless com driver `vfs`. O driver copia camadas para criar o sistema de arquivos gravável do contêiner. `/workspace` e `/tmp` estão no mesmo sistema de arquivos, então mover arquivos do projeto entre esses diretórios não oferece mais capacidade. Antes da tentativa, o sistema de arquivos do workspace indicava 2,2 GiB disponíveis e o inventário do Docker mostrava cerca de 224 MB em três imagens, sem contêineres, volumes ou cache de build registrados.

| Alternativa | Resultado neste ambiente |
| --- | --- |
| Supabase CLI com serviços auxiliares excluídos | O download não completou. O driver ficou sem espaço ao registrar camadas do PostgreSQL e do Storage. |
| PostgreSQL 17 Alpine, com GoTrue e PostgREST já em cache | A imagem compacta foi baixada e mede cerca de 310 MB. O PostgreSQL ficou sem espaço durante `initdb`; a pilha não chegou a executar Auth ou PostgREST. |
| PostgreSQL compacto com dados em `tmpfs` de 128 MiB | A criação do contêiner ainda falhou ao copiar a camada inicial do `vfs`, antes de o PostgreSQL usar o volume em memória. |
| Chromium e PGlite | Funciona no ambiente atual. Cobre o fluxo simulado do aplicativo e executa SQL real em PostgreSQL embutido para CRUD, restrições e políticas. Não substitui chamadas aos serviços reais de Auth e Storage. |

Não foram feitas limpezas globais de imagens, volumes ou cache. O teste compacto usou contêineres e redes descartáveis com nomes próprios. O script experimental não faz parte da suíte versionada.

## Opções para o próximo ambiente

- **Continuar o desenvolvimento neste ambiente.** Usar `npm ci` e `npm test` para a suíte local. Manter a integração de serviços completos como validação separada.
- **Pilha completa em um ambiente dedicado.** Usar um executor local ou CI com Docker, espaço suficiente para baixar e extrair as imagens e diretório de dados separado do workspace. Preferir um driver em camadas suportado pelo provedor. Medir `df -h`, `df -i` e `docker system df` antes de iniciar. Usar um diretório descartável, sem vínculo ao projeto hospedado, com portas expostas apenas em loopback.
- **Pilha compacta em ambiente dedicado.** Auth, PostgREST e PostgreSQL compacto podem ser úteis para testes intermediários, desde que tenham configuração equivalente de autenticação e grants. Para validar upload, URL assinada e remoção de objetos, incluir o serviço Storage, além das políticas de objeto já testadas no PGlite.
- **Evitar ações destrutivas como solução de rotina.** Não executar `docker system prune --volumes` em um daemon compartilhado. Em ambiente próprio, identificar e remover apenas artefatos descartáveis da execução. Evitar trocar o driver ou o diretório de dados da instância compartilhada.

A opção recomendada é manter a suíte leve agora e usar um executor separado para a pilha completa. A escolha do executor e qualquer custo, bem como testes com escrita hospedada, requerem aprovação.
