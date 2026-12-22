# Alternativa de homologação com senha

Esta configuração é exclusiva do piloto fictício em Workers Free. Usa um Worker novo, com prévias desativadas. Todas as requisições passam pelo Worker antes do acesso aos arquivos. O parâmetro run_worker_first deve permanecer true para todos os caminhos. A Cloudflare documenta que, ao exceder a franquia gratuita nessa configuração, retorna 429 sem entregar os arquivos diretamente.

A implantação ainda depende de autorização. Antes de carregar o aplicativo, confirme no painel o plano Workers Free e o nome exclusivo do recurso. Use uma pasta neutra inicialmente. Configure `PILOT_PASSWORD` como segredo do Worker, com uma senha aleatória exclusiva gerada pelo gerenciador. O Worker aceita de 20 a 128 caracteres ASCII imprimíveis sem espaços e reconhece o nome `PILOT_PASSWORD.` usado no piloto. Se os dois nomes existirem, `PILOT_PASSWORD` tem precedência. O identificador de acesso é piloto. Gere e guarde a senha em um gerenciador, fora do código, da linha de comando e do chat. Use somente HTTPS.

Antes de entregar o endereço, confira o bloqueio anônimo da raiz, manifesto, JavaScript, service worker e ícones. Confira também que as prévias estão desabilitadas e que não há outro host servindo os arquivos. Abra uma sessão HTTPS autorizada e verifique que os arquivos corretos são entregues. Teste login, reabertura pelo ícone e expiração no iPhone físico. A troca do segredo revoga a credencial compartilhada no servidor. Teste também a revogação do acesso ao banco no Supabase e o comportamento de arquivos previamente guardados no aparelho.

Cada conta fictícia ainda entra individualmente no Supabase isolado. Mantenha cadastro público desligado, RLS e buckets privados. A senha do Worker só libera os arquivos do aplicativo.

[Limites e cobrança de arquivos estáticos](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

## Retomada da homologação hospedada

O Supabase isolado recebeu `20261218022500_planejamento_anual` e `20261218050500_agenda_projecao`. O histórico do conector registra os nomes originais com prefixo `mvo_` e carimbos próprios. Antes de aplicar qualquer arquivo, confira o histórico por nome.

`20261214195000_reserva_acervo_backup` continua pendente. O conector retornou confirmação expirada e a função de reserva não existe no banco. Após aplicar o SQL original pelo fluxo de autorização do conector, valide a reserva, a expiração e a restauração de um anexo fictício com duas contas de Auth. O teste SQL transacional de Agenda com dois titulares confirmou bloqueio cruzado de leitura, alteração e inclusão. O teste foi revertido. Ele não substitui login real nem persistência entre sessões. Todas as tabelas públicas estavam com RLS e os três buckets eram privados.

O Worker neutro retornou 401 sem credencial em `/`, `/index.html`, `/manifest.webmanifest`, `/mvo-sw.js`, `/src/bootstrap.js` e `/icon-192.png`. Ainda é necessário autenticar a implantação na Cloudflare, rever a configuração de prévias e repetir os testes depois de carregar os arquivos reais. Nenhuma implantação do aplicativo foi executada neste checkpoint.
