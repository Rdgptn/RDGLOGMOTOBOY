# Fluxo Glympse — painel RODRIGO MOTOBOY

Esta opção permite testar o compartilhamento pelo app Glympse sem contratar uma VPS Traccar. O painel continua separado visualmente do ADM e utiliza a mesma autenticação Supabase.

## O que o painel faz

- Registra cliente, telefone/WhatsApp, endereços e observações.
- Armazena o link HTTPS individual copiado do Glympse.
- Marca a entrega como em andamento quando o administrador registra o link ativo.
- Abre o WhatsApp com nome, telefone e uma mensagem pré-preenchida contendo o link Glympse.
- Mantém histórico e estados administrativos da entrega.

O botão abre `wa.me` com o texto preparado; o administrador ainda revisa e toca em **Enviar** no WhatsApp. O número pode ser informado com DDD; se tiver 10 ou 11 dígitos, o painel acrescenta o código brasileiro `55`.

## O que não é automático

- O painel não cria nem controla o compartilhamento Glympse. É preciso iniciar o compartilhamento no app e colar seu link no formulário.
- O painel não recebe as coordenadas do Glympse, não atualiza o seu próprio mapa com elas e não consegue verificar se a posição está chegando.
- Finalizar ou cancelar a corrida no painel só muda o estado administrativo; não encerra nem invalida o link externo. Pare o compartilhamento no Glympse manualmente ao terminar.
- A mensagem contém o mapa/link do Glympse, não uma página de mapa hospedada pelo RODRIGO MOTOBOY.
- A versão básica do Glympse limita cada compartilhamento a até 12 horas.

## Passos por entrega

1. No Motorola G84, abra o Glympse e inicie um compartilhamento individual com prazo adequado à entrega.
2. Copie o link gerado pelo app.
3. Abra `/rastreamento-admin.html` e entre com as credenciais do ADM.
4. Informe nome, WhatsApp com DDD, link `https://glympse.com/...` e destino; registre a entrega.
5. Revise a mensagem preparada e envie pelo WhatsApp.
6. Use o Waze para navegar. Permita localização em segundo plano para Glympse e verifique as restrições de economia de bateria do Android/Motorola.
7. Ao chegar, encerre o compartilhamento no app Glympse e finalize a entrega no painel.

Faça um teste com uma pessoa de confiança antes de compartilhar links com clientes: deixe o Glympse em segundo plano, abra o Waze e bloqueie a tela por alguns minutos. Confirme no link de visualização que a posição continua sendo atualizada. O comportamento real depende de permissões, dados móveis, bateria e fabricante do Android.

## Banco e implantação

Antes de usar o formulário no Supabase, execute `supabase/glympse-integration.sql` no SQL Editor do projeto correto. A migração só adiciona a coluna `glympse_url` à tabela de entregas e cria um índice parcial; não apaga nem altera registros existentes.

O site local continua uma prévia. Para usar a função publicada, será necessário publicar os arquivos atualizados e executar a migração no Supabase. Nenhuma credencial deve ser colocada no frontend ou enviada junto ao link do cliente.
