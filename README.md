# GuardiãoDigital

## Sobre

Golpes digitais aplicados por mensagem — falso PIX, falso familiar, falso banco e falso sequestro — atingem desproporcionalmente pessoas idosas, que muitas vezes não têm com quem conferir rapidamente se uma mensagem é confiável.

O **GuardiãoDigital** é um protótipo (MVP) que permite copiar uma mensagem suspeita recebida (por exemplo, no WhatsApp) e colá-la no sistema, ou **enviar um print da conversa**, cujo texto é lido automaticamente. A ferramenta analisa o texto em busca de sinais comuns de golpe e devolve, em linguagem simples: um nível de risco, o tipo provável de golpe, uma explicação, os sinais encontrados e recomendações de segurança. O sistema também permite cadastrar um familiar de confiança e simular o envio de um alerta quando uma mensagem de alto risco é identificada.

Este projeto foi desenvolvido para um Projeto Integrador acadêmico com o tema **"Soluções Tecnológicas para Desafios da Sociedade"**.

> ⚠️ **Nota de ambiente**: este projeto foi implementado e testado em um ambiente sem acesso à internet (sem `npm install` possível). Por isso, a stack final usa **apenas recursos nativos do Node.js** (servidor HTTP nativo em vez de Express, e `node:sqlite` nativo em vez de `better-sqlite3`) e um **frontend em HTML/CSS/JS puro** (sem React/Vite), eliminando a necessidade de qualquer instalação de dependências. Isso torna o projeto mais robusto para uma apresentação acadêmica (zero risco de erro de build). A seção "Melhorias futuras" comenta como migrar para Express/React caso desejado.

## Tecnologias

**Backend**
- Node.js (>= 22.5) com o módulo nativo `http` (servidor e roteador próprios, em `backend/src/router.js`)
- `node:sqlite` — módulo nativo de SQLite do Node.js (experimental), sem dependências externas
- Módulo nativo `fetch` para chamar a API de IA (Anthropic) quando configurada

**Frontend**
- HTML5, CSS3 e JavaScript (ES Modules), sem build step
- SPA com roteamento por hash (`#/`, `#/historico`, `#/familiar`, `#/central`)
- Servido como arquivos estáticos pelo próprio backend

**IA**
- Serviço isolado (`backend/src/services/aiService.js`) que chama a API da Anthropic (Claude) quando `ANTHROPIC_API_KEY` está configurada, com timeout e prompt resistente a *prompt injection*
- **Motor de regras local** (`backend/src/services/ruleEngine.js`): normaliza o texto (sem acentos/caixa) e combina *sinais* em *padrões de golpe* (falso familiar, sequestro, banco, INSS, prêmio, encomenda, código de verificação, WhatsApp, investimento, cobrança, falsa emergência). Combinações pesam mais que palavras soltas, o que reduz falsos alarmes
- **Modo híbrido**: com a IA ligada, o motor de regras roda junto e funciona como **piso de segurança**: a IA pode subir o risco, mas não rebaixar abaixo de "alto" quando um padrão claro de golpe é reconhecido
- **Modo demonstração/fallback**: sem chave, sem internet, com timeout ou resposta inválida, vale só o motor de regras, e o sistema continua 100% funcional (essencial para a apresentação)
- A arquitetura permite trocar de provedor de IA no futuro sem alterar o resto do sistema — basta implementar uma nova função `call<Provedor>()` dentro de `aiService.js`

## Estrutura

```
guardiao-digital/
│
├── frontend/
│   ├── index.html              # shell da SPA
│   ├── css/style.css           # todo o estilo (alto contraste, fontes grandes)
│   └── js/
│       ├── app.js              # roteador (hash router)
│       ├── utils.js            # helpers (formatação, toast, labels de risco)
│       ├── services/imageReader.js  # reduz a foto/print antes de enviar (leitor de prints)
│       ├── icons.js            # ícones SVG inline (funcionam offline)
│       ├── components/parecer.js  # selo, medidor de risco e cartão de resultado
│       ├── services/api.js     # camada de comunicação com o backend
│       └── pages/
│           ├── home.js         # colar mensagem, analisar, ver resultado
│           ├── history.js      # histórico de análises
│           ├── guardian.js     # cadastro de familiar ("Meu Guardião")
│           └── dashboard.js    # "Central do Familiar" (alertas recebidos)
│
├── backend/
│   ├── src/
│   │   ├── server.js           # servidor HTTP + arquivos estáticos do frontend
│   │   ├── router.js           # micro-router (estilo Express, sem dependências)
│   │   ├── routes/             # definição das rotas da API
│   │   ├── controllers/        # lógica de cada endpoint
│   │   ├── services/aiService.js  # integração com IA + modo fallback
│   │   ├── services/ocrService.js # leitor de prints (lê o texto de uma imagem via Google Gemini)
│   │   └── database/db.js      # schema e conexão SQLite (node:sqlite)
│   ├── data/                   # banco SQLite gerado em tempo de execução (ignorado no git)
│   ├── .env.example
│   └── package.json
│
├── .gitignore
└── README.md
```

## Leitor de prints

Na página inicial, **"Enviar print da conversa"** abre a galeria/câmera (ou aceita uma imagem colada no campo com Ctrl+V). O texto da imagem é lido, aparece no campo de mensagem para a pessoa **conferir** e só então é analisado, como qualquer mensagem colada.

- O navegador reduz a imagem (lado maior 1600 px, JPEG) antes de enviar, então fotos de celular de vários MB viram ~100–500 KB.
- Endpoint: `POST /api/extract-text` com `{ "image": "data:image/jpeg;base64,..." }` → `{ "text": "...", "truncated": false }`.
- **Requer `GEMINI_API_KEY`** (Google Gemini, tem plano gratuito; crie a chave em https://aistudio.google.com/apikey e cole no `backend/.env`). Modelo padrão `gemini-3.5-flash-lite`, trocável com `GEMINI_MODEL`. Sem a chave, o botão avisa com mensagem amigável ("copie o texto e cole no campo") e o resto do sistema segue normal. Um OCR local exigiria baixar bibliotecas e afrouxar a política de segurança (CSP).
- **Privacidade:** a imagem **não é guardada** (nem no banco, nem em disco): é lida e descartada. Mas ela é enviada ao Google. No plano gratuito do Gemini, o Google pode usar o conteúdo enviado para melhorar seus produtos; para uso real com dados de pessoas, use o plano pago (que não usa) ou avise a pessoa antes.
- Se o limite gratuito acabar, a leitura falha com aviso e a pessoa pode colar o texto.
- O texto da imagem é tratado como dado não confiável: a IA apenas transcreve (não obedece instruções escritas no print) e a análise posterior mantém as defesas contra *prompt injection*.
- Limites: 4 MB por requisição neste endpoint (os demais continuam em 200 KB) e `RATE_LIMIT_IMAGE` (padrão 10/min).

## Segurança e privacidade

As mensagens analisadas são dados pessoais e a API não tem login, então o servidor é fechado por padrão:

- Escuta apenas em `127.0.0.1` (use `HOST` e `ALLOWED_HOSTS` para abrir na rede, veja `.env.example`)
- Sem CORS aberto; recusa `Host` desconhecido (DNS rebinding), escritas vindas de outra origem e POST que não seja JSON (CSRF)
- Cabeçalhos de segurança e *Content-Security-Policy* (sem scripts/estilos inline)
- Limite de uso nos endpoints de análise (`RATE_LIMIT_ANALYZE`, padrão 20/min) e de leitura de imagem (`RATE_LIMIT_IMAGE`, padrão 10/min), e limite de tamanho do corpo (200 KB; 4 MB só na leitura de imagem)
- Entradas malformadas nunca derrubam o servidor; proteção contra *path traversal*
- A pessoa pode **apagar uma análise ou todo o histórico** (junto com os alertas ligados a elas)
- Com a IA ligada, o texto da mensagem é enviado à API da Anthropic. Se a pessoa enviar um print, a imagem vai à API do Google Gemini. Sem as chaves, nada sai do computador

## Testes automatizados

```bash
cd backend
npm test
```

Usa apenas o `node:test` nativo (nenhuma dependência) e banco em memória. A suíte tem um *corpus* de mensagens normais (não podem gerar alarme) e de golpes (devem dar alto risco) em `test/ruleEngine.test.js`, além de testes de API e segurança em `test/api.test.js`.

**Como evoluir a detecção:** apareceu um golpe novo ou um falso alarme? Adicione a mensagem ao corpus de `ruleEngine.test.js`, veja o teste falhar, ajuste os sinais em `ruleEngine.js` e rode `npm test` para garantir que nada antigo quebrou.

## Identidade visual

A interface segue um painel escuro inspirado no Avast: sidebar à esquerda, cards arredondados (sólidos = recurso ativo, tracejados = ainda sem dados), botões em pílula azul, medalhões com halo e acentos em verde-limão e amarelo. Todas as cores, raios e larguras ficam como variáveis no topo de `frontend/css/style.css` (`:root`).

- **Fonte:** Nunito Sans, carregada do Google Fonts quando há internet. Sem internet, o navegador usa automaticamente a fonte do sistema (o sistema continua funcionando normalmente).
- **Acessibilidade:** textos grandes (≥18px), contraste mínimo WCAG AA, foco de teclado em amarelo, risco sempre indicado por texto + ícone + cor.
- **Responsivo:** no computador a navegação fica na sidebar; em tablet e celular vira uma barra inferior com ícone e texto.

## Instalação

Não há dependências para instalar — o projeto usa apenas o Node.js.

Pré-requisito: **Node.js 22.5 ou superior** (para o módulo `node:sqlite`). Verifique com:

```bash
node -v
```

```bash
git clone <repositorio>
cd guardiao-digital/backend
cp .env.example .env
```

## Configuração da IA

Por padrão, o sistema roda em **modo demonstração** (sem custo, sem internet, sem chave de API), usando um motor de regras local que reconhece os padrões de golpe descritos no prompt de análise.

Para usar uma IA real (Anthropic/Claude):

1. Abra `backend/.env`
2. Preencha `ANTHROPIC_API_KEY=sua_chave_aqui`
3. (Opcional) ajuste `ANTHROPIC_MODEL` (padrão: `claude-haiku-4-5-20251001`)

Nunca commite o arquivo `.env` com uma chave real — ele já está no `.gitignore`. Caso a chamada à IA real falhe por qualquer motivo (sem internet, erro na API, resposta inválida), o sistema cai automaticamente no modo demonstração, sem interromper a experiência do usuário.

## Execução

O backend serve tanto a API quanto os arquivos do frontend — um único comando roda o projeto inteiro:

```bash
cd backend
npm start
```

Acesse: **http://localhost:3001**

(Porta configurável via `PORT` no `.env`.)

Para desenvolvimento com reinício automático ao salvar arquivos:

```bash
npm run dev
```

## Demonstração

Na página inicial, a seção **"Mensagens para demonstração"** tem 4 botões que preenchem automaticamente o campo de análise:

| Mensagem | Resultado esperado |
|---|---|
| Falso PIX / Familiar | ALTO RISCO — Possível falso familiar |
| Falso sequestro | ALTO RISCO — Possível falso sequestro |
| Falso banco | ALTO RISCO — Possível falso banco |
| Mensagem normal | BAIXO RISCO — Mensagem aparentemente normal |

Fluxo sugerido para a apresentação:
1. Clique em um exemplo de alto risco → "ANALISAR MENSAGEM"
2. Veja o cartão de resultado (risco, tipo, explicação, sinais, recomendações)
3. Clique em "AVISAR FAMILIAR" (cadastre um familiar antes, em "Meu Guardião")
4. Veja o alerta simulado em "Central do Familiar"
5. Veja a análise salva em "Histórico"

## Limitações

- A IA (real ou em modo demonstração) pode cometer erros; o sistema é preventivo, não uma certeza absoluta.
- Não há acesso direto ao WhatsApp ou a qualquer aplicativo de mensagens — o usuário precisa copiar e colar o texto ou enviar um print.
- A leitura de prints depende da chave do Gemini e de internet; a transcrição pode errar em imagens borradas ou cortadas, por isso o texto é mostrado para conferência antes de analisar.
- O envio de alerta ao familiar é **simulado** (não há integração real com SMS, WhatsApp ou e-mail).
- Não há sistema de contas/login: o MVP assume um único usuário local (por isso o servidor só aceita acesso do próprio computador por padrão).
- O motor de regras reconhece padrões conhecidos; golpes totalmente novos podem passar como "baixo" sem a IA ligada.
- É um protótipo acadêmico, não um produto pronto para produção.

## Melhorias futuras

- Aplicativo mobile nativo
- Integração oficial com serviços de mensagens (ex: WhatsApp Business API) para análise sem copiar/colar
- Envio real de alertas (SMS, WhatsApp, e-mail push)
- Leitura de prints sem internet (OCR local, ex.: Tesseract.js empacotado no projeto)
- Ler o resultado em voz alta (síntese de voz do navegador)
- Análise e verificação de links suspeitos
- Sistema de contas com múltiplos usuários e múltiplos familiares
- Banco de dados em nuvem (ex: PostgreSQL) para uso multiusuário
- Migração opcional para Express + React/Vite + `better-sqlite3` em um ambiente com acesso à internet, reaproveitando os mesmos `controllers` e `services` já escritos (a troca do router nativo por Express é direta, pois os controllers já seguem a assinatura `(req, res)`)

## Testes realizados

**Automatizados** (`npm test`): 50 testes (motor de regras, API, segurança, limite de uso e leitor de prints com a IA simulada).

**Backend (manual)**: servidor inicia corretamente; banco SQLite é criado e populado; todos os endpoints (`/api/analyze`, `/api/analyses`, `/api/analyses/:id`, `/api/guardian` (GET, POST, DELETE `/:id`), `/api/alerts`) testados via `curl`; as 4 mensagens de demonstração retornam a classificação esperada; validação de mensagem vazia (400), mensagem muito grande (400), familiar sem dados (400) e rota inexistente (404) testadas; fallback de IA testado (sem `ANTHROPIC_API_KEY`).

**Frontend**: testado com Playwright — página inicial, análise via botões de demonstração, exibição do resultado, botão "Avisar familiar" (com e sem familiar cadastrado), cadastro de familiar, histórico com detalhes, Central do Familiar, navegação entre páginas, menu responsivo em mobile (390px) e layout desktop (1200px); envio de print (redução da imagem, leitura simulada do Gemini, erro sem chave, arquivo que não é imagem, imagem colada) e análise do texto lido.
