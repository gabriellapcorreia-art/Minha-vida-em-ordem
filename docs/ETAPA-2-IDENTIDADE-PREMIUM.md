# Etapa 2 — Início, Aurora e Menu

Base da implementação: 5f397c4 na branch desenvolvimento-2027. A avaliação visual definitiva permanece com a proprietária.

## Alterações

- Início reúne a saudação, a data e a foto privada quando cadastrada. A intenção da manhã registrada pode aparecer no cartão editorial. Agenda e prioridades compartilham Meu dia. Os indicadores usam a constância e a hidratação registradas, e os checklists e a captura rápida continuam acessíveis.
- Aurora preserva interpretação local, confirmação, histórico e reversão. As mensagens, sugestões e confirmações usam os componentes de conversa. O botão de microfone só aparece quando o navegador oferece a opção de reconhecimento local. A gravação começa apenas por toque e pode ser recusada pelo aparelho quando o idioma local não está disponível. No Safari, use o ditado do teclado quando essa API local não estiver disponível.
- Meu Universo agrupa áreas por finalidade, destaca favoritos, mantém busca e oferece acesso separado a Configurações. Os cinco destinos da barra inferior permanecem disponíveis. As paletas individuais e as fontes locais licenciadas continuam em uso.
- Na Agenda reaproveitamos a leitura da janela quando a abertura não produz gravações. Quando há gravação de recorrência, a agenda é relida depois da operação para mostrar o estado confirmado. Evolução inicia as leituras independentes juntas. O carregamento inicial tem skeleton e sinais acessíveis, e a atualização da mesma área reaproveita o conteúdo enquanto aguarda.

## Validação e limites

A captura automatizada usa um cenário fictício em Chromium a 390 × 844 pixels CSS. O ensaio cobre Início preenchido, vazio, carregando e com erro, Aurora com sugestões e confirmação, e Menu com favoritos, configurações e busca sem resultados. O roteiro também verifica a barra inferior e a posição do compositor em tela estreita. O Worker deve continuar exigindo credencial para todos os arquivos emitidos, inclusive ícones, fontes e scripts.

O teste da Agenda verifica uma leitura de regras e uma de compromissos na janela já atualizada. As durações observadas no iPhone físico e as áreas seguras com o teclado real devem ser verificadas durante a inspeção. Sugestões e confirmações da Aurora se limitam às capacidades locais existentes.

Os demais módulos aguardam as especificações individuais da próxima etapa. Não houve mudança de esquema, dados de usuária, serviços pagos ou configuração de produção nesta etapa.
