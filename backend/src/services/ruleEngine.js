// services/ruleEngine.js
//
// Motor de regras local (sem rede, sem dependências). Funciona como:
//   1) modo demonstração/fallback quando não há IA disponível; e
//   2) "piso de segurança" quando a IA está ativa: se um padrão de golpe claro
//      for reconhecido aqui, a IA não consegue rebaixar o resultado abaixo de "alto"
//      (protege contra respostas erradas e contra prompt injection dentro da mensagem).
//
// Como funciona:
//   - O texto é normalizado (minúsculas, sem acentos) e testado contra SINAIS.
//   - Cada sinal vale pontos (para o nível de risco geral) e tem um rótulo legível.
//   - PADRÕES DE GOLPE combinam sinais ("trocou de número" + "pede PIX"). Combinações
//     elevam o risco muito mais do que palavras soltas, o que reduz falsos alarmes
//     (ex: "fui no banco hoje" não é golpe; "banco + link + urgência" é).

const RANK = { baixo: 0, atencao: 1, alto: 2 };

/** Minúsculas, sem acentos, sem caracteres invisíveis, espaços colapsados. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function mostlyUppercase(raw) {
  const letters = raw.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letters.length < 20) return false;
  const upper = letters.replace(/[^A-ZÀ-Þ]/g, '');
  return upper.length / letters.length > 0.6;
}

const URGENCY_VERBS = 'pix|pague|pagar|transfer\\w*|acesse|clique|ligue|informe|confirme|regulariz\\w*|responda|atualize';

// Cada sinal: key, peso, rótulo (mostrado ao usuário) e teste sobre o texto normalizado.
const SIGNALS = [
  {
    key: 'sequestroDireto', weight: 6,
    label: 'Diz que está com um familiar seu e fala em resgate',
    test: (t) => /\bestamos com (o |a |seu |sua |teu |tua )(filh|net|marid|espos|pai|mae|irma|irmao)/.test(t)
      || /\bresgate\b/.test(t)
      || /\b(seu|sua) (filh|net)\w* (esta|ta) (conosco|com a gente|com nos)\b/.test(t),
  },
  {
    key: 'sequestroPalavra', weight: 2,
    label: 'Fala em sequestro',
    test: (t) => /\bsequestr/.test(t),
  },
  {
    key: 'pix', weight: 2,
    label: 'Pede PIX ou transferência',
    test: (t) => /\bpix\b|\btransferenc|\bdeposit(e|ar|o)\b|chave aleatoria/.test(t),
  },
  {
    key: 'dinheiro', weight: 2,
    label: 'Pede ou menciona dinheiro, pagamento ou taxa',
    test: (t) => /\b(dinheiro|grana|pagamento|pagar|pague|emprest\w*|boleto|reais)\b|r\$ ?\d|\d ?reais/.test(t),
  },
  {
    key: 'urgencia', weight: 2,
    label: 'Cria pressa para você agir sem pensar',
    test: (t) => /\burgente\b|\burgencia\b|imediatamente|de imediato|agora mesmo|o quanto antes|ainda hoje|hoje ainda|ultimo (aviso|dia|prazo)|nao (perca|deixe)|so hoje|nas proximas horas|com urgencia/.test(t)
      || new RegExp(`\\bagora\\b.{0,20}\\b(${URGENCY_VERBS})\\b|\\b(${URGENCY_VERBS})\\b.{0,20}\\bagora\\b`).test(t)
      || /\bhoje\b.{0,20}(bloquead|cancelad|vence|ultimo)/.test(t)
      || /\bem (ate )?\d+ ?(h|hs|horas|min|minutos)\b/.test(t),
  },
  {
    key: 'novoNumero', weight: 3,
    label: 'Diz que trocou de número',
    test: (t) => /troquei de (numero|celular|telefone)|(esse|este) (e|eh) (o )?meu novo (numero|contato)|novo (numero|contato)|salva (esse|este|o) (novo )?numero|mudei de (numero|celular)/.test(t),
  },
  {
    key: 'celularQuebrou', weight: 3,
    label: 'Justifica estar usando outro celular ou número',
    test: (t) => /(celular|telefone|whatsapp|chip) (quebrou|estragou|caiu|foi roubado|foi clonado|travou|bloqueou)|perdi (o|meu) (celular|telefone)|(usando|uso) (o )?(celular|telefone|numero) (de|do|da) (um|uma|amig|colega|outr)/.test(t),
  },
  {
    key: 'identidadeFamiliar', weight: 2,
    label: 'Se apresenta como parente de um número que você não conhece',
    test: (t) => /\b(oi|ola) (vo|vovo|vovó|mae|mamae|pai|papai|tio|tia|avo)\b.{0,25}\b(e o|e a|sou o|sou a|eh o|eh a)\b/.test(t),
  },
  {
    key: 'pedeAjuda', weight: 1,
    label: 'Pede um favor ou ajuda financeira',
    test: (t) => /preciso (de )?(um favor|de ajuda|urgente)|me (ajuda|ajude)\b|\bfavor\b|estou (precisando|sem dinheiro|apertad)|to (precisando|sem dinheiro|apertad)|me empresta/.test(t),
  },
  {
    key: 'emergencia', weight: 2,
    label: 'Fala de acidente, hospital ou prisão de alguém da família',
    test: (t) => /\bacidente\b|\bhospital\b|\bcirurgia\b|\binternad[oa]\b|\bdelegacia\b|\bpreso\b|\bpresa\b|\buti\b/.test(t),
  },
  {
    key: 'isolamento', weight: 3,
    label: 'Tenta isolar você: pede segredo ou que não avise ninguém',
    test: (t) => /\bnao (conte|conta|fale|fala|diga|avise|comente)\b|\bsegredo\b|nao desligue|nao ligue (pra|para)/.test(t),
  },
  {
    key: 'ameaca', weight: 3,
    label: 'Ameaça ou avisa de punição se você não agir',
    test: (t) => /consequencia|vai (sofrer|se arrepender|pagar caro)|\bperigo\b|se nao (pagar|fizer|depositar|transferir|enviar|responder|atender|regularizar|confirmar)|\bpenhora\b|\bmandado\b|\bprisao\b/.test(t),
  },
  {
    key: 'link', weight: 2,
    label: 'Pede para clicar em um link',
    test: (t) => /https?:\/\/|\bwww\./.test(t)
      || /\b[a-z0-9-]+\.(com|net|org|top|xyz|click|online|site|shop|club|info|link|ly|me|app|vip|live|cc|icu)(\.br)?\//.test(t)
      || /clique (aqui|no link|abaixo)|acesse (o|este|esse|aqui|imediatamente|agora|abaixo)|\bo link\b|link abaixo/.test(t),
  },
  {
    key: 'linkSuspeito', weight: 2,
    label: 'Link encurtado ou com endereço estranho',
    test: (t) => /\b(bit\.ly|tinyurl|cutt\.ly|is\.gd|t\.co|rb\.gy|goo\.gl|shorturl)\b/.test(t)
      || /\b[a-z0-9-]+\.(top|xyz|click|online|site|shop|club|icu|vip|cc)\b/.test(t)
      || /\b[a-z0-9]+-[a-z0-9-]+\.(com|net)\b/.test(t),
  },
  {
    key: 'credenciais', weight: 4,
    label: 'Pede senha ou dados do cartão',
    test: (t) => /\bsenha\b|\btoken\b|\bcvv\b|numero do cartao|dados do cartao|dados bancarios|chave de seguranca|dados pessoais/.test(t),
  },
  {
    key: 'pedeCodigo', weight: 4,
    label: 'Pede que você informe um código recebido',
    test: (t) => /\bcodigo\b/.test(t)
      && /(me passa|passa (pra|para) mim|me (mande|envie|informe|diga|fale|repasse|manda|envia|informa|passe)|pode (me )?(passar|enviar|mandar|informar)|por engano|(mande|envie|informe|diga|passe|repasse) o codigo|confirmar o codigo|preciso (dele|do codigo))/.test(t),
  },
  {
    key: 'banco', weight: 2,
    label: 'Fala em nome de banco ou cartão',
    test: (t) => /\b(banco|bradesco|itau|santander|nubank|picpay|sicoob|sicredi|mercado pago|caixa economica|cartao)\b|conta (corrente|bancaria|poupanca)|compra (suspeita|nao reconhecida)|transacao (suspeita|nao reconhecida)|atividade suspeita/.test(t),
  },
  {
    key: 'bloqueio', weight: 3,
    label: 'Avisa de bloqueio, suspensão ou pendência',
    test: (t) => /\b(conta|cartao|cadastro|beneficio|aposentadoria|whatsapp|chip|linha|cpf|pagamento|acesso|encomenda|pacote|pedido|mercadoria)\b(?: \w+){0,2}? (?:(?:foi|esta|sera|ficara|vai ser|foram) )?(?:bloquead|suspens|cancelad|desativad|irregular|retid|apreendid|negativad|expirad)/.test(t)
      || /\b(bloqueio|suspensao|cancelamento|regularize|regularizar|regularizacao|desativacao)\b/.test(t),
  },
  {
    key: 'beneficioInss', weight: 1,
    label: 'Fala em nome do INSS, governo ou benefício',
    test: (t) => /\binss\b|aposentad|\bbeneficio\b|prova de vida|bolsa familia|\bauxilio\b|\bfgts\b|restituicao|imposto de renda|receita federal|\bgov\.br/.test(t),
  },
  {
    key: 'premio', weight: 2,
    label: 'Promete prêmio, herança ou dinheiro a receber',
    test: (t) => /\bvoce (foi )?(ganhou|sortead|contemplad|selecionad|premiad)|\bganhou (um|uma|o|a) (premio|carro|celular|iphone|vale|valor)|\bpremio\b|\bsorteio\b|\bheranca\b|dinheiro esquecido|valores? (a receber|esquecidos?)|parabens.{0,30}(ganhou|premio|sorteado|contemplad)/.test(t),
  },
  {
    key: 'taxa', weight: 3,
    label: 'Cobra uma taxa para liberar algo',
    test: (t) => /\b(taxa|tarifa)\b/.test(t) && /(pague|pagar|pagamento|deposit|pix|liberar|liberacao|receber|desbloque|boleto|link)/.test(t),
  },
  {
    key: 'encomenda', weight: 1,
    label: 'Fala de encomenda ou entrega',
    test: (t) => /\b(correios|encomenda|transportadora|pacote|mercado livre|shopee|rastreio|mercadoria)\b|\bentrega\b/.test(t),
  },
  {
    key: 'ligar', weight: 1,
    label: 'Pede que você ligue para um número da mensagem',
    test: (t) => /\b0800[ \d-]{3,}|ligue (agora|ja|urgente|para)|central de (atendimento|seguranca|cancelamento)/.test(t),
  },
  {
    key: 'investimento', weight: 4,
    label: 'Promete lucro fácil ou renda extra garantida',
    test: (t) => /renda extra|ganhe (ate )?r\$|ganhe (ate )?\d|lucro (garantido|diario|certo)|investimento garantido|rendimento (diario|garantido)|trabalhe (de|em) casa|ganhar dinheiro (facil|rapido|online)|multiplique|dobrar (seu )?(dinheiro|investimento)|retorno garantido|\bbitcoin\b|\bforex\b/.test(t),
  },
  {
    key: 'cobranca', weight: 2,
    label: 'Fala de dívida, cobrança ou nome sujo',
    test: (t) => /\bserasa\b|\bspc\b|\bdivida\b|negativad|nome sujo|limpa nome|cobranca/.test(t),
  },
  {
    key: 'caps', weight: 1,
    label: 'Muitas letras maiúsculas ou pontos de exclamação',
    test: (t, raw) => mostlyUppercase(raw) || /!{3,}/.test(raw),
  },
];

const PAID_ALREADY = 'Se você já enviou dinheiro ou informou dados, ligue para o seu banco agora mesmo e registre um boletim de ocorrência.';

// Padrões de golpe, em ordem de prioridade. "alto" e "atencao" recebem o conjunto de sinais
// encontrados (s) e o texto normalizado (t).
const SCAMS = [
  {
    type: 'Possível falso sequestro',
    alto: (s) => s.sequestroDireto || (s.sequestroPalavra && (s.pix || s.dinheiro || s.ameaca || s.urgencia || s.isolamento)),
    atencao: () => false, // a palavra "sequestro" sozinha costuma ser notícia ou conversa normal
    summaryAlto: 'Esta mensagem apresenta alto risco e características comuns do golpe do falso sequestro: ameaça, urgência e pedido de dinheiro para causar pânico.',
    recommendations: [
      'Não faça nenhum pagamento agora.',
      'Desligue e ligue você mesmo(a) para a pessoa citada, em um número que você já conhece.',
      'Ligue para a polícia (190) se desconfiar de uma ameaça real.',
      'Mantenha a calma: golpistas contam com o desespero da vítima.',
    ],
  },
  {
    type: 'Possível golpe de falsa emergência (acidente, hospital ou prisão)',
    alto: (s) => s.emergencia && (s.pix || s.dinheiro) && (s.urgencia || s.isolamento || s.pedeAjuda),
    atencao: (s) => s.emergencia && (s.urgencia || s.isolamento) && (s.pix || s.dinheiro || s.pedeAjuda),
    summaryAlto: 'A mensagem fala de uma emergência com alguém da família e pede dinheiro com pressa. Golpistas usam o susto para você não pensar. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem fala de uma emergência e cria pressa. Antes de qualquer pagamento, confirme com a própria pessoa ou com outro familiar.',
    recommendations: [
      'Não faça pagamentos agora, por mais assustadora que seja a situação.',
      'Ligue você mesmo(a) para a pessoa citada ou para outro familiar para confirmar.',
      'Hospitais e delegacias não pedem PIX de familiares por mensagem.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível pedido de código de verificação (risco de clonarem seu WhatsApp)',
    alto: (s) => s.pedeCodigo,
    atencao: () => false,
    summaryAlto: 'Esta mensagem apresenta alto risco: alguém pede um código que chegou para você. Esse código dá acesso à sua conta de WhatsApp ou de banco, e golpistas usam esse truque para clonar contas.',
    recommendations: [
      'Nunca passe códigos recebidos por SMS ou WhatsApp para ninguém, nem para conhecidos.',
      'Não responda esta mensagem.',
      'Se já passou o código, ative a "verificação em duas etapas" no WhatsApp e avise seus contatos.',
    ],
  },
  {
    type: 'Possível falso familiar',
    alto: (s) => (s.novoNumero || s.celularQuebrou || s.identidadeFamiliar) && (s.pix || s.dinheiro),
    atencao: (s) => s.novoNumero || s.celularQuebrou || s.identidadeFamiliar,
    summaryAlto: 'A mensagem diz ser de um familiar com número ou celular novo e pede dinheiro. Isso é muito comum no golpe do falso familiar. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem alega troca de número ou de celular. Esse costuma ser o primeiro passo do golpe do falso familiar: o pedido de dinheiro vem depois. Confirme a identidade antes de continuar a conversa.',
    recommendations: [
      'Não envie dinheiro neste momento.',
      'Ligue por voz para o número antigo ou para outro familiar e confirme a identidade.',
      'Faça uma pergunta que só a pessoa verdadeira saberia responder.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível falso aviso do WhatsApp',
    alto: (s, t) => /whats ?app|\bzap\b/.test(t) && s.bloqueio && (s.link || s.credenciais),
    atencao: (s, t) => /whats ?app|\bzap\b/.test(t) && s.bloqueio,
    summaryAlto: 'A mensagem diz que seu WhatsApp será desativado e pede que você clique em um link. O WhatsApp não avisa assim. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem avisa de um problema com o WhatsApp. Avisos oficiais aparecem dentro do próprio aplicativo, não em mensagens com links.',
    recommendations: [
      'Não clique em links desta mensagem.',
      'Abra o WhatsApp pelo ícone do seu celular e veja se há algum aviso lá dentro.',
      'Nunca informe códigos ou senhas.',
    ],
  },
  {
    type: 'Possível falso banco',
    alto: (s) => s.banco && (s.link || s.ligar || s.credenciais) && (s.bloqueio || s.urgencia || s.ameaca || s.credenciais || s.linkSuspeito),
    atencao: (s) => s.banco && (s.link || s.ligar || s.bloqueio || s.credenciais),
    summaryAlto: 'Esta mensagem se passa por um banco, pede que você acesse um link, ligue ou informe dados, e cria urgência. É um jeito muito comum de golpe. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem fala em nome de um banco ou cartão. Bancos não pedem dados por mensagem. Confirme direto com o banco antes de agir.',
    recommendations: [
      'Não clique em links recebidos por mensagem.',
      'Ligue para o número oficial do seu banco (no verso do cartão).',
      'Nunca informe senhas ou códigos por telefone ou mensagem.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível falso benefício do INSS ou do governo',
    alto: (s) => s.beneficioInss && s.bloqueio && (s.link || s.ligar || s.credenciais || s.pix || s.dinheiro || s.taxa),
    atencao: (s) => s.beneficioInss && (s.bloqueio || s.link || s.ameaca || s.taxa || s.credenciais),
    summaryAlto: 'A mensagem diz que seu benefício tem problema e pede que você clique em um link ou pague algo. O INSS não cobra nem pede dados assim. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem fala em nome do INSS ou do governo. Confira sempre pelo aplicativo Meu INSS ou pelo telefone 135, nunca por links recebidos.',
    recommendations: [
      'Não clique no link e não informe CPF, senha ou dados bancários.',
      'Para conferir seu benefício, use o aplicativo Meu INSS ou ligue 135.',
      'Mostre a mensagem a um familiar de confiança.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível falso prêmio ou dinheiro a receber',
    alto: (s) => s.premio && (s.taxa || s.pix || s.dinheiro || s.link || s.credenciais),
    atencao: (s) => s.premio,
    summaryAlto: 'A mensagem promete um prêmio ou dinheiro, mas pede que você pague uma taxa, faça PIX ou clique em um link. Prêmio de verdade não cobra para ser entregue. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem fala em prêmio, sorteio ou dinheiro a receber. Desconfie de ofertas que você não pediu.',
    recommendations: [
      'Não pague nenhuma taxa para "liberar" um prêmio.',
      'Não clique em links nem informe dados pessoais.',
      'Lembre: ninguém ganha sorteio de que não participou.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível golpe de encomenda ou taxa de entrega',
    alto: (s) => s.encomenda && (s.taxa || s.dinheiro || s.pix || s.bloqueio) && (s.link || s.linkSuspeito),
    atencao: (s) => s.encomenda && (s.taxa || s.bloqueio || s.link || s.dinheiro),
    summaryAlto: 'A mensagem diz que há um problema com uma encomenda e pede pagamento ou um clique em link. Esse é um golpe muito comum. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem fala de uma encomenda com algum problema. Se você não está esperando nada, desconfie.',
    recommendations: [
      'Não pague taxas por links recebidos.',
      'Acompanhe suas compras só pelo aplicativo ou site oficial da loja, digitando o endereço você mesmo(a).',
      'Os Correios não cobram taxa por mensagem de WhatsApp.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível golpe de investimento ou renda extra fácil',
    alto: (s) => s.investimento && (s.pix || s.dinheiro || s.link || s.taxa),
    atencao: (s) => s.investimento,
    summaryAlto: 'A mensagem promete ganho fácil e pede dinheiro ou um clique. Promessa de lucro garantido é sinal clássico de golpe. Esta mensagem apresenta alto risco.',
    summaryAtencao: 'A mensagem promete ganho fácil. Nenhum investimento sério garante lucro rápido.',
    recommendations: [
      'Não envie dinheiro para quem promete lucro garantido.',
      'Converse com um familiar de confiança antes de investir.',
      'Pesquise o nome da empresa junto com a palavra "golpe".',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível falsa cobrança de dívida',
    alto: (s) => s.cobranca && (s.link || s.pix) && (s.urgencia || s.ameaca),
    atencao: (s) => s.cobranca && (s.link || s.pix || s.ameaca || s.urgencia),
    summaryAlto: 'A mensagem cobra uma dívida com pressa e pede PIX ou clique em link. Esta mensagem apresenta alto risco e características comuns de golpes.',
    summaryAtencao: 'A mensagem fala em dívida ou nome sujo. Confira sempre pelos canais oficiais antes de pagar qualquer coisa.',
    recommendations: [
      'Não pague nem clique em links desta mensagem.',
      'Consulte sua situação direto no site ou telefone oficial da empresa.',
      'Peça ajuda a um familiar de confiança.',
    ],
    alreadyPaid: true,
  },
  {
    type: 'Possível falso aviso de bloqueio de conta',
    alto: (s) => s.bloqueio && (s.link || s.ligar || s.credenciais || s.pedeCodigo) && (s.urgencia || s.ameaca || s.credenciais),
    atencao: () => false,
    summaryAlto: 'A mensagem avisa de um bloqueio e pressiona você a clicar, ligar ou informar dados. Esta mensagem apresenta alto risco e características comuns de golpes.',
    recommendations: [
      'Não clique em links nem ligue para números enviados na mensagem.',
      'Procure a empresa pelos canais oficiais que você já conhece.',
      'Nunca informe senhas ou códigos.',
    ],
    alreadyPaid: true,
  },
];

const GENERIC_ALTO = {
  type: 'Possível golpe (tipo não identificado com certeza)',
  summary: 'Esta mensagem apresenta alto risco: reúne vários sinais comuns de golpe, como pedido de dinheiro, urgência e pressão.',
  recommendations: [
    'Não envie dinheiro nem informações pessoais.',
    'Confirme a identidade de quem escreveu usando outro canal, como uma ligação.',
    'Em caso de dúvida, converse com um familiar de confiança.',
  ],
};

const GENERIC_ATENCAO = {
  summary: 'Foram encontrados alguns sinais que merecem cuidado nesta mensagem. Não dá para afirmar que é golpe, mas vale redobrar a atenção.',
  recommendations: [
    'Confirme quem é o remetente antes de responder pedidos de dinheiro ou de dados.',
    'Não sinta pressa em decidir; golpistas usam a urgência a seu favor.',
  ],
};

const LOW = {
  summary: 'Não encontramos sinais relevantes de golpe nesta mensagem. Mesmo assim, se alguém pedir dinheiro, senha ou código, confirme por ligação antes.',
  recommendations: [
    'Continue atento(a) a mensagens que peçam dinheiro, códigos ou dados pessoais.',
    'Na dúvida, ligue para a pessoa em um número que você já conhece.',
  ],
};

const ALTO_SCORE = 8;
const ATENCAO_SCORE = 3;

/**
 * Analisa o texto e devolve { riskLevel, scamType, summary, indicators, recommendations, score, matched }.
 * `matched` indica que um padrão específico de golpe foi reconhecido com nível "alto"
 * (usado pelo aiService como piso de segurança).
 */
export function analyzeWithRules(rawMessage) {
  const raw = String(rawMessage ?? '');
  const t = normalize(raw);

  const found = [];
  const s = {};
  let score = 0;
  for (const sig of SIGNALS) {
    if (sig.test(t, raw)) {
      s[sig.key] = true;
      found.push(sig);
      score += sig.weight;
    }
  }

  // Maior nível entre: pontuação geral e padrões de golpe específicos.
  let risk = score >= ALTO_SCORE ? 'alto' : score >= ATENCAO_SCORE ? 'atencao' : 'baixo';
  let scam = null;
  let scamRisk = 'baixo';

  for (const candidate of SCAMS) {
    if (candidate.alto(s, t)) { scam = candidate; scamRisk = 'alto'; break; }
  }
  if (!scam) {
    for (const candidate of SCAMS) {
      if (candidate.atencao(s, t)) { scam = candidate; scamRisk = 'atencao'; break; }
    }
  }
  if (RANK[scamRisk] > RANK[risk]) risk = scamRisk;

  let result;
  if (scam && RANK[risk] >= RANK.atencao) {
    const recs = [...scam.recommendations];
    if (risk === 'alto' && scam.alreadyPaid) recs.push(PAID_ALREADY);
    result = {
      scamType: scam.type,
      summary: risk === 'alto' ? scam.summaryAlto : (scam.summaryAtencao || scam.summaryAlto),
      recommendations: recs,
    };
  } else if (risk === 'alto') {
    result = { scamType: GENERIC_ALTO.type, summary: GENERIC_ALTO.summary, recommendations: GENERIC_ALTO.recommendations };
  } else if (risk === 'atencao') {
    result = { scamType: 'Não identificado', summary: GENERIC_ATENCAO.summary, recommendations: GENERIC_ATENCAO.recommendations };
  } else {
    result = { scamType: 'Não identificado', summary: LOW.summary, recommendations: LOW.recommendations };
  }

  const indicators = found
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .map((sig) => sig.label)
    .slice(0, 6);

  return {
    riskLevel: risk,
    ...result,
    indicators: indicators.length ? indicators : ['Nenhum sinal relevante encontrado'],
    score,
    matched: scamRisk === 'alto',
  };
}
