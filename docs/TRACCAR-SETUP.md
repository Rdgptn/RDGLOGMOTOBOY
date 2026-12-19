# Configuração do Traccar — RODRIGO MOTOBOY

Esta implementação prepara a aplicação para receber posições reais do Traccar. **Não simula GPS e não estará operacional em produção até configurar e testar um servidor Traccar acessível pela internet.** O GitHub Pages serve arquivos estáticos; ele não hospeda a função de recebimento.

## Componentes

1. **Painel**: `rastreamento-admin.html`, com a mesma autenticação Supabase usada pelo administrador.
2. **App Android**: Traccar Client no Motorola G84, configurado com o endereço do servidor e o identificador do dispositivo.
3. **Servidor Traccar**: recebe posições do app e encaminha posições JSON por HTTPS.
4. **Backend Supabase**: a Edge Function `traccar-position` autentica o encaminhamento, associa o identificador à corrida ativa e grava a localização.
5. **Página pública**: o cliente usa o link da entrega; a função `get_public_tracking` fornece somente os dados necessários daquela corrida. Posições com mais de 3 minutos são ocultadas.

## 1. Aplicar a migração SQL

No Supabase do projeto correto, abra **SQL Editor** e execute `supabase/traccar-integration.sql`. A migração é incremental e não remove tabelas ou registros. Faça backup antes de aplicar mudanças em produção.

## 2. Publicar a função Supabase

Instale/configure o Supabase CLI e faça login no projeto correto. No diretório do projeto:

```bash
supabase link --project-ref SEU_PROJECT_REF
supabase secrets set TRACCAR_FORWARD_SECRET='gere-um-segredo-longo-e-aleatorio'
supabase functions deploy traccar-position --no-verify-jwt
```

A URL do webhook será:

```text
https://SEU_PROJECT_REF.supabase.co/functions/v1/traccar-position
```

A Edge Function também precisa das variáveis `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente seguro das Edge Functions. Configure-as pelos mecanismos de secrets do Supabase; nunca as coloque em `assets/js/config.js`, HTML ou no repositório público. Se o Supabase já injeta essas variáveis por padrão, confirme na configuração do projeto.

## 3. Configurar encaminhamento no Traccar

No servidor Traccar, habilite o encaminhamento de posições para a URL HTTPS acima, formato JSON, com o cabeçalho `x-traccar-secret` contendo o mesmo segredo `TRACCAR_FORWARD_SECRET`. A forma exata de declarar a propriedade de cabeçalho depende da versão e do método de hospedagem do servidor; valide com a documentação da sua instância. Não envie segredos em URL/query string.

O payload deve incluir o `uniqueId` do dispositivo e a posição com latitude, longitude, precisão e horário. A função aceita o formato JSON usual `{ "device": { "uniqueId": "..." }, "position": { "latitude": ..., "longitude": ..., "accuracy": ..., "fixTime": "..." } }` e forma plana equivalente.

## 4. Configurar o Motorola G84

- Instale o Traccar Client oficial.
- Configure URL do servidor e um identificador único (device identifier); cadastre o mesmo identificador no servidor Traccar.
- Conceda localização precisa e em segundo plano, atividade física e notificações quando solicitadas.
- Permita execução em segundo plano e remova o app da otimização de bateria/autoinicialização restritiva da Motorola, se disponível.
- Inicie o serviço no app Traccar Client antes da entrega. O painel web não finge ligar o GPS; ele apenas abre/fecha a associação da corrida à posição recebida.
- Teste com tela bloqueada e Waze em uso. Verifique logs/status do Traccar Client e confirme que as posições chegam ao servidor.

## 5. Fluxo operacional

No painel `/rastreamento-admin.html`, informe cliente, destino e exatamente o identificador cadastrado no Traccar. O botão **Criar corrida** gera link. **Iniciar entrega** muda o status para ativo e as posições recebidas passam a ser associadas à entrega. Ao finalizar ou cancelar, o link deixa de expor a localização. Compartilhe o link pelo WhatsApp.

## 6. Verificações antes de produção

- Confirmar que a chamada autorizada à Edge Function registra uma posição em `tracking_locations`.
- Confirmar que requests sem segredo válido são recusados.
- Confirmar que dispositivos sem entrega ativa não criam registros.
- Confirmar que o link público mostra somente a entrega vinculada ao token.
- Confirmar que posição com mais de 3 minutos aparece como GPS sem atualização e não move o marcador.
- Confirmar finalização/cancelamento e mensagem ao cliente.
- Confirmar a política de retenção e remoção periódica de coordenadas antigas; não foi configurada exclusão automática nesta entrega.

## Mapa e uso comercial

O mapa público existente usa Leaflet com os tiles padrão do OpenStreetMap. Leaflet é a biblioteca de apresentação; os tiles padrão da comunidade não oferecem SLA para operação comercial e estão sujeitos à [política de uso dos tiles](https://operations.osmfoundation.org/policies/tiles/). Antes de produção ou aumento de volume, escolha um provedor de tiles compatível com uso comercial, revise os limites/termos e configure a URL/API key desse provedor sem publicar chaves privadas.

## Pendências externas

- URL, hospedagem e versão do Traccar Server.
- Identificador configurado no app e cadastrado no servidor.
- Segredo forte compartilhado entre Traccar e Edge Function.
- Execução da migração no Supabase correto e publicação da Edge Function.
- Teste de ponta a ponta em Android real com Waze e tela bloqueada.
- Confirmar custos/limites do servidor Traccar, Supabase e provedor de mapas antes de operação comercial.
