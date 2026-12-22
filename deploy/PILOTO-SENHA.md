# Alternativa de homologação com senha

Esta configuração é exclusiva do piloto fictício em Workers Free. Usa um Worker novo, com prévias desativadas. Todas as requisições passam pelo Worker antes do acesso aos arquivos. O parâmetro run_worker_first deve permanecer true para todos os caminhos. A Cloudflare documenta que, ao exceder a franquia gratuita nessa configuração, retorna 429 sem entregar os arquivos diretamente.

A implantação ainda depende de autorização. Antes de carregar o aplicativo, confirme no painel o plano Workers Free e o nome exclusivo do recurso. Use uma pasta neutra inicialmente. Configure `PILOT_PASSWORD` como segredo do Worker, com uma senha aleatória exclusiva gerada pelo gerenciador. O Worker aceita de 20 a 128 caracteres ASCII imprimíveis sem espaços e reconhece o nome `PILOT_PASSWORD.` usado no piloto. Se os dois nomes existirem, `PILOT_PASSWORD` tem precedência. O identificador de acesso é piloto. Gere e guarde a senha em um gerenciador, fora do código, da linha de comando e do chat. Use somente HTTPS.

Antes de entregar o endereço, confira o bloqueio anônimo da raiz, manifesto, JavaScript, service worker e ícones. Confira também que as prévias estão desabilitadas e que não há outro host servindo os arquivos. Abra uma sessão HTTPS autorizada e verifique que os arquivos corretos são entregues. Teste login, reabertura pelo ícone e expiração no iPhone físico. A troca do segredo revoga a credencial compartilhada no servidor. Teste também a revogação do acesso ao banco no Supabase e o comportamento de arquivos previamente guardados no aparelho.

Cada conta fictícia ainda entra individualmente no Supabase isolado. Mantenha cadastro público desligado, RLS e buckets privados. A senha do Worker só libera os arquivos do aplicativo.

[Limites e cobrança de arquivos estáticos](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
