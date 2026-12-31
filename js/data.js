// Catálogo de partida. O repositório é aberto: só entra o que o dono aceitou tornar público (nome e endereço).
export const OWNER = 'AzureWolf84';
export const SNAPSHOT = '2026-12-26T15:15:00Z';
export const BASE = [
 {
  "id": "gh:Registro-de-Ponto-",
  "slug": "ponto",
  "repo": "Registro-de-Ponto-",
  "name": "Registro de Ponto",
  "short": "Ponto",
  "category": "Trabalho",
  "about": "Batidas, banco de horas e fechamento",
  "use": [
   "Toque em Bater Ponto na entrada, no intervalo e na saída.",
   "Acompanhe horas e saldo no Painel e o mês no Calendário.",
   "O fechamento mensal sai em Excel, CSV ou PDF."
  ],
  "version": "2.15.0",
  "updated": "2026-12-26T14:14:04Z",
  "changelog": true,
  "history": [
   {
    "title": "Versão 2.15.0",
    "date": "2026-12-26",
    "notes": [
     "Banco de horas calculado pela mesma regra do cartão de ponto da empresa: até 10 min por marcação não conta, no máximo 60 min por dia vão para o banco e o restante é hora extra. Intervalo menor que o previsto vira...",
     "Fechamento mensal: opção Acertos pelo cartão da empresa, que lê um arquivo de acertos, mostra cada mudança antes de gravar e cria uma cópia de segurança."
    ]
   },
   {
    "title": "Versão 2.14.0",
    "date": "2026-12-26",
    "notes": [
     "Fechamento e relatório anual em Excel com painel, cartões, gráficos nativos, logotipo e impressão em A4. Dias úteis sem registro aparecem na tabela.",
     "CSV mais claro: datas brasileiras, dia da semana e uma observação por linha."
    ]
   },
   {
    "title": "Versão 2.13.0",
    "date": "2026-12-26",
    "notes": [
     "Análise: resumo escrito do ciclo com comparação ao anterior, painel do ano e viagens (tempo médio e km)."
    ]
   },
   {
    "title": "Versão 2.12.0",
    "date": "2026-12-25",
    "notes": [
     "Selo semanal: código enviado ao próprio e-mail, com data confirmada por terceiro, e tela para conferir selos e cartões.",
     "Agenda e férias: períodos sem jornada, importação de .ics e envio de vencimentos do banco para a Google Agenda.",
     "Celular e PC: envio parcial entre aparelhos, com mesclagem.",
     "Avisos por voz, relatório com capa e gráficos, demonstração com dados fictícios e versão para computador."
    ]
   },
   {
    "title": "Versão 2.11.0",
    "date": "2026-12-25",
    "notes": [
     "Fechamento mensal: botão \"Enviar fechamento\" gera um arquivo leve do ciclo (horários, totais, justificativas e alertas, sem fotos, anexos, relatos nem viagens) para enviar ao Drive."
    ]
   }
  ],
  "icon": "icons/apps/ponto.webp",
  "image": "shots/ponto.webp",
  "source": "GitHub"
 },
 {
  "id": "gh:Registro-de-Trabalhos",
  "slug": "trabalhos",
  "repo": "Registro-de-Trabalhos",
  "name": "Registro de Trabalhos",
  "short": "Trabalhos",
  "category": "Trabalho",
  "about": "Atividades do dia, evidências e e-mail",
  "use": [
   "Registre cada atividade na tela Hoje e anexe as evidências.",
   "No fim do expediente, sele o dia depois de conferir o resumo.",
   "Em E-mail do dia, copie o corpo e cole no Outlook."
  ],
  "version": "1.6.0",
  "updated": "2026-12-28T23:06:00Z",
  "changelog": true,
  "history": [
   {
    "title": "Versão 1.6.0",
    "date": "2026-12-28",
    "notes": [
     "Instalável como aplicativo e funciona sem internet.",
     "Nome do remetente em Configurações; jornada aceita minutos."
    ]
   },
   {
    "title": "Versão 1.5.0",
    "date": "2026-12-28",
    "notes": [
     "Auditoria e correções: backup, gravação simultânea, selagem e rascunho."
    ]
   }
  ],
  "icon": "icons/apps/trabalhos.webp",
  "image": "shots/trabalhos.webp",
  "source": "GitHub"
 },
 {
  "id": "gh:Tarefas-App",
  "slug": "tarefas",
  "repo": "Tarefas-App",
  "name": "Tarefas",
  "short": "Tarefas",
  "category": "Pessoal",
  "about": "Notas, tarefas e prazos",
  "use": [
   "Escreva na tela inicial; uma nota pode virar tarefa com prazo.",
   "Confira vencidas e de hoje em Pendências.",
   "No tablet, use a caneta para escrever nas notas."
  ],
  "version": "4.3.0",
  "updated": "2026-12-25T19:35:42Z",
  "changelog": false,
  "history": [
   {
    "title": "Tarefas v4.3: lote 1 da caneta (traço, laço, marca-texto, favoritas, miniaturas) e correções de backup",
    "date": "2026-12-25",
    "notes": []
   },
   {
    "title": "Tarefas v4.2: enviar tarefa para a agenda (Google Agenda e arquivo .ics)",
    "date": "2026-12-25",
    "notes": []
   },
   {
    "title": "Tarefas v4.1: novo visual, textos nas molduras, menu do celular e voltar",
    "date": "2026-12-25",
    "notes": []
   },
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-02",
    "notes": []
   },
   {
    "title": "Arquivos atualizados",
    "date": "2026-11-29",
    "notes": []
   },
   {
    "title": "Arquivos atualizados",
    "date": "2026-11-28",
    "notes": []
   }
  ],
  "icon": "icons/apps/tarefas.webp",
  "image": "shots/tarefas.webp",
  "source": "GitHub",
  "wide": true
 },
 {
  "id": "gh:Prosperity",
  "slug": "prosperity",
  "repo": "Prosperity",
  "name": "Prosperity",
  "short": "Prosperity",
  "category": "Família",
  "about": "Contas a pagar da família",
  "use": [
   "Registre cada conta no botão +.",
   "Veja vencidas e a vencer em Contas, e o mês em Fluxo.",
   "Ao pagar, anexe o comprovante em imagem ou PDF."
  ],
  "version": "3.0",
  "updated": "2026-12-26T04:29:03Z",
  "changelog": false,
  "history": [
   {
    "title": "Prosperity 3.0: redesign visual (tema escuro, novo logo, telas Fluxo, Contas e Nova conta)",
    "date": "2026-12-26",
    "notes": []
   },
   {
    "title": "Prosperity 2.0: contas a pagar, grupos de contas e comprovantes (substitui E1 a E8)",
    "date": "2026-12-25",
    "notes": []
   },
   {
    "title": "E8b: sincronização bidirecional (envio, leitura por seq, tempo real, quarentena, indicador)",
    "date": "2026-12-25",
    "notes": []
   },
   {
    "title": "Opção de instalar o app (PWA): cartão em Mais, faixa no Início, instruções iOS",
    "date": "2026-12-19",
    "notes": []
   },
   {
    "title": "Prosperity: etapas 1 a 8a (app local completo, conta e família em teste)",
    "date": "2026-12-19",
    "notes": []
   },
   {
    "title": "Primeira versão publicada",
    "date": "2026-12-19",
    "notes": []
   }
  ],
  "icon": "icons/apps/prosperity.webp",
  "image": "shots/prosperity.webp",
  "source": "GitHub",
  "guarded": true
 },
 {
  "id": "gh:Garagem-Familia-Delgado-Rocha",
  "slug": "garagem",
  "repo": "Garagem-Familia-Delgado-Rocha",
  "name": "Garagem da Família",
  "short": "Garagem",
  "category": "Família",
  "about": "Veículos, revisões e viagens",
  "use": [
   "Cadastre o veículo e mantenha a quilometragem em dia.",
   "Registre abastecimentos e manutenções.",
   "Use o cronômetro de trajeto para gravar uma viagem."
  ],
  "version": "4.18.0",
  "updated": "2026-12-26T14:51:33Z",
  "changelog": false,
  "history": [
   {
    "title": "4.18.0: cidade em alta definição no 3D, água animada, moedas e linha de cura novas",
    "date": "2026-12-26",
    "notes": []
   },
   {
    "title": "4.17.0: 10 carros exóticos, um velocímetro por carro e carros em alta definição",
    "date": "2026-12-26",
    "notes": []
   },
   {
    "title": "Projeto: meios de transporte e Meus veículos",
    "date": "2026-12-26",
    "notes": []
   },
   {
    "title": "4.16.8: retira a trava de carro parado",
    "date": "2026-12-26",
    "notes": []
   },
   {
    "title": "4.16.7: solta a trava mais cedo com GPS bom e mostra a velocidade sem atraso",
    "date": "2026-12-26",
    "notes": []
   },
   {
    "title": "4.16.7: carro parado não anda no mapa com a deriva do GPS",
    "date": "2026-12-26",
    "notes": []
   }
  ],
  "icon": "icons/apps/garagem.webp",
  "image": "shots/garagem.webp",
  "source": "GitHub",
  "wide": true
 },
 {
  "id": "gh:Garagem-Familia-Delgado-Rocha-safe",
  "slug": "garagem-safe",
  "path": "Garagem-Familia-Delgado-Rocha/safe/",
  "name": "Garagem · Safe Mode",
  "short": "Safe Mode",
  "category": "Família",
  "about": "SAFE MODE: trajeto por regularidade, dentro do limite",
  "use": [
   "Versão segura da Garagem: pontua regularidade e direção suave, não o menor tempo.",
   "Deixe o cronômetro aberto antes de sair: a largada e a parada são automáticas, sem tocar no celular.",
   "Os dados são próprios: ela só lê os da Garagem principal, nunca grava neles."
  ],
  "version": "SAFE-4.62.0",
  "updated": "2026-12-31T12:00:00Z",
  "changelog": false,
  "history": [
   {
    "title": "SAFE-4.62.0: loja de enfeites com prévia, replay completo, horizontal e ligação mais alta",
    "date": "2026-12-31",
    "notes": []
   },
   {
    "title": "SAFE-4.58.1: efeitos dos carros no ritmo normal",
    "date": "2026-12-30",
    "notes": []
   },
   {
    "title": "SAFE-4.58.0: menos aquecimento do celular",
    "date": "2026-12-29",
    "notes": []
   },
   {
    "title": "SAFE-4.57.0: Natal e Ano Novo com músicas e enfeites",
    "date": "2026-12-29",
    "notes": []
   },
   {
    "title": "SAFE-4.56.0: chefes anuais que acumulam; tempo da corrida mantido na viagem",
    "date": "2026-12-29",
    "notes": []
   },
   {
    "title": "SAFE-4.55.0: limites do DER-SP, radares por sentido, relógio e virada de ano",
    "date": "2026-12-29",
    "notes": []
   }
  ],
  "icon": "icons/apps/garagem-safe.webp",
  "image": "shots/garagem-safe.webp",
  "source": "GitHub",
  "wide": true
 },
 {
  "id": "gh:Azure-Scanner",
  "slug": "scanner",
  "repo": "Azure-Scanner",
  "name": "Azure Scanner",
  "short": "Scanner",
  "category": "Pessoal",
  "about": "Digitalização de documentos",
  "use": [
   "Toque em Nova digitalização e fotografe a folha.",
   "Ajuste os cantos e escolha o filtro.",
   "Salve em PDF, com senha se precisar."
  ],
  "version": "1.58.0",
  "updated": "2026-12-25T19:21:23Z",
  "changelog": true,
  "history": [
   {
    "title": "Versão 1.58.0",
    "date": "",
    "notes": [
     "Boleto lido pelo código: a linha digitável (47 dígitos, bancário; 48 dígitos, conta de luz/água/telefone/tributo), o código de barras (44) e o QR Pix são lidos e só valem se os dígitos verificadores (módulos 10 e 11)...",
     "Do boleto bancário saem valor e vencimento (fator de vencimento, incluindo o reinício do ciclo em 22/02/2025, com o fator 1000). Da conta de concessionária sai o valor (identificador 6 ou 8); o vencimento só entra...",
     "No botão \"Conta no Prosperity\", valor e vencimento vêm preenchidos com a indicação \"confirmado pelo código\"; você ainda confere e pode corrigir. Valor confirmado e mantido entra como exato; o resto continua \"estimado\".",
     "Parcelas: se o texto traz \"Parcela 3/12\" (ou \"3 de 12\", \"Prestação 3/12\"), o app pergunta se gera também as parcelas seguintes (mesmo valor e dia, marcadas como estimadas) como uma série de parcelas do Prosperity,..."
    ]
   },
   {
    "title": "Versão 1.57.0",
    "date": "",
    "notes": [
     "Conta no Prosperity: em documentos com texto reconhecido, o botão \"Conta no Prosperity\" sugere valor (linha com \"total\") e vencimento, deixa você corrigir os dois e o nome, e gera um arquivo .json que o \"Restaurar...",
     "O arquivo leva só nome, valor, vencimento e uma nota; nada de PDF nem de texto reconhecido. O valor entra como \"estimado\" (o Prosperity pede para confirmar ao pagar). Não usa rede, login nem servidor, e não exige...",
     "Cuidado: o identificador da conta é fixo para o mesmo documento e vencimento. Restaurar o mesmo arquivo de novo depois de marcar a conta como paga no Prosperity desfaz o pagamento; por isso o app avisa quando você..."
    ]
   },
   {
    "title": "Versão 1.56.0",
    "date": "",
    "notes": [
     "Vencimento para o calendário: em documentos com texto reconhecido, o botão \"Vencimento (.ics)\" procura datas após \"Vencimento\", \"Pagar até\", \"Data limite\" ou \"Validade\", mostra a lista para você conferir e gera um...",
     "O arquivo só contém o nome do documento e o tipo de data; nada do texto reconhecido sai do aparelho. Não há login, token nem servidor. Documentos com senha são recusados.",
     "Limite: depende do OCR e de uma heurística de palavras-chave (data na mesma linha ou na primeira linha não vazia seguinte); por isso a confirmação antes de gerar. Datas inexistentes (31/02) são descartadas."
    ]
   },
   {
    "title": "Versão 1.55.0",
    "date": "",
    "notes": [
     "Pasta de sincronização (Chrome ou Edge no computador): em Configurações, escolha uma pasta que o Google Drive, Dropbox ou OneDrive do computador já sincroniza. Cada documento ganha o botão \"Salvar na pasta\", e há a...",
     "Não usa login, token nem servidor: o app só escreve o arquivo e o cliente de sincronização do computador faz o resto. Nunca sobrescreve (se já existir, grava \"Nome (2).pdf\") e limpa nomes inválidos no Windows.",
     "Limites: não existe no Android (o navegador não oferece pasta); depois de reiniciar o navegador ele pode pedir a permissão de novo; \"Apagar meus dados\" não apaga o que já foi gravado na pasta."
    ]
   },
   {
    "title": "Versão 1.54.0",
    "date": "",
    "notes": [
     "Política de segurança de conteúdo (CSP): o app só executa scripts da própria origem (sem eval e sem script embutido) e só se conecta às origens que já usava (Hugging Face e jsDelivr para modelos, GitHub para o modelo...",
     "No HTML único, cada script embutido é autorizado pelo hash SHA-256 na própria política, gerado pelo build.",
     "Nada muda no uso. Se alguma função falhar depois desta versão, o console do navegador mostra \"Refused to ...\" com a origem bloqueada."
    ]
   }
  ],
  "icon": "icons/apps/scanner.webp",
  "image": "shots/scanner.webp",
  "source": "GitHub"
 },
 {
  "id": "gh:Tres-Dobras",
  "slug": "dobras",
  "repo": "Tres-Dobras",
  "name": "Três Dobras",
  "short": "Três Dobras",
  "category": "Família",
  "about": "Tarefas, devocionais e memórias a dois",
  "use": [
   "Comece um espaço novo ou entre com o código do casal.",
   "Façam juntos o devocional do dia.",
   "Guardem fotos e datas nas memórias."
  ],
  "version": "0.31.0",
  "updated": "2026-12-15T01:44:12Z",
  "changelog": false,
  "history": [
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-14",
    "notes": []
   },
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-13",
    "notes": []
   },
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-12",
    "notes": []
   },
   {
    "title": "Primeira versão publicada",
    "date": "2026-12-12",
    "notes": []
   }
  ],
  "icon": "icons/apps/dobras.webp",
  "image": "shots/dobras.webp",
  "source": "GitHub"
 },
 {
  "id": "gh:DCGenerator",
  "slug": "dcisps",
  "repo": "GeradorDC",
  "name": "DC ISPS",
  "short": "DC ISPS",
  "category": "Trabalho",
  "about": "Declaração de Ciência em PDF",
  "use": [
   "Preencha os dados da embarcação e do responsável a bordo.",
   "Toque em Gerar PDF e confira a prévia.",
   "Baixe, imprima em A4 no tamanho real e assine."
  ],
  "version": "1",
  "updated": "2026-12-15T01:22:16Z",
  "changelog": false,
  "history": [
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-14",
    "notes": []
   },
   {
    "title": "Primeira versão publicada",
    "date": "2026-12-14",
    "notes": []
   }
  ],
  "icon": "icons/apps/dcisps.webp",
  "image": "shots/dcisps.webp",
  "source": "GitHub"
 },
 {
  "id": "gh:Gesta-o---Bbzis",
  "slug": "gestacao",
  "repo": "Gesta-o---Bbzis",
  "name": "GestaçãoCare",
  "short": "Gestação",
  "category": "Família",
  "about": "Monitoramento pré-natal",
  "use": [
   "Preencha pressão, glicemia e peso ao longo do dia.",
   "Acompanhe os gráficos no Dashboard.",
   "Gere o relatório em PDF para levar à consulta."
  ],
  "version": "3.0.0",
  "updated": "2026-12-02T03:00:07Z",
  "changelog": false,
  "history": [
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-02",
    "notes": []
   },
   {
    "title": "Primeira versão publicada",
    "date": "2026-12-01",
    "notes": []
   }
  ],
  "icon": "",
  "image": "shots/gestacao.webp",
  "source": "GitHub",
  "guarded": true
 },
 {
  "id": "gh:Racing-2D",
  "slug": "racing",
  "repo": "Racing-2D",
  "name": "Racing 2D",
  "short": "Racing 2D",
  "category": "Jogos",
  "about": "Corrida arcade",
  "use": [
   "Escolha a pista e o câmbio e toque em Iniciar corrida.",
   "No teclado: setas dirigem e Shift aciona o nitro.",
   "Use os créditos em carros e motor na Garagem."
  ],
  "version": "0.2.10",
  "updated": "2026-12-05T13:35:55Z",
  "changelog": true,
  "history": [
   {
    "title": "Versão 0.2.10",
    "date": "",
    "notes": [
     "Removidos os triângulos de montanha que o código desenhava no fundo. Os painéis de pixel art agora são o único horizonte. As árvores laterais continuam.",
     "Cache racing2d-v20."
    ]
   },
   {
    "title": "Versão 0.2.9",
    "date": "",
    "notes": [
     "CIRCUITO GP usa a faixa de rodovia (pontes, palmeiras, roda-gigante, placas e prédios) como horizonte. O asfalto da faixa foi cortado.",
     "Cache racing2d-v19."
    ]
   },
   {
    "title": "Versão 0.2.8",
    "date": "",
    "notes": [
     "Fundos das pistas: painéis de pixel art (COSTA AZUL: montanhas azuis; SERRA NOTURNA: montanhas roxas; DESERTO VELOZ: pôr do sol; CIRCUITO GP: cidade noturna).",
     "CIRCUITO GP: traçado do mapa (70 segmentos de 20 m, 1400 m por volta, sentido horário). Curvas e grampos extraídos do mapa, pista plana.",
     "Cache racing2d-v18."
    ]
   },
   {
    "title": "Versão 0.2.7",
    "date": "",
    "notes": [
     "Cenários de fundo em pixel art por pista: COSTA AZUL (montanhas diurnas com campo), SERRA NOTURNA (serra noturna com lua e pinheiros), DESERTO VELOZ (dunas com cactos) e CIRCUITO GP (cidade diurna). Gerados no...",
     "Cache racing2d-v17."
    ]
   },
   {
    "title": "Versão 0.2.6",
    "date": "",
    "notes": [
     "Estratégia de segmentos (pseudo-3D): a pista é composta por segmentos de 20 m, cada um com curva (ddx) e altura (Y). A curvatura se acumula segmento a segmento, então as curvas aparecem mesmo quando cada segmento é...",
     "Ondulações: a altura de cada segmento desloca a linha da pista na tela. Carros, placas e marcações seguem a mesma projeção.",
     "Cache racing2d-v16."
    ]
   }
  ],
  "icon": "icons/apps/racing.webp",
  "image": "shots/racing.webp",
  "source": "GitHub",
  "wide": true
 },
 {
  "id": "gh:World-Warrior",
  "slug": "warrior",
  "repo": "World-Warrior",
  "name": "World Warrior",
  "short": "Warrior",
  "category": "Jogos",
  "about": "Jogo de luta",
  "use": [
   "Escolha o modo e a dificuldade no menu.",
   "Lute com os botões da tela."
  ],
  "version": "1",
  "updated": "2026-12-05T05:43:45Z",
  "changelog": false,
  "history": [
   {
    "title": "Arquivos atualizados",
    "date": "2026-12-05",
    "notes": []
   },
   {
    "title": "Primeira versão publicada",
    "date": "2026-12-05",
    "notes": []
   }
  ],
  "icon": "icons/apps/warrior.webp",
  "image": "shots/warrior.webp",
  "source": "GitHub"
 },
 {
   "id": "gh:salao-de-jogos",
   "slug": "salao",
   "name": "Salão de Jogos",
   "short": "Salão",
   "category": "Jogos",
   "about": "Seu acervo pronto para jogar; a inclusão é no Jogos Fechados",
   "use": [
     "Abre o Salão em modo somente jogar.",
     "Escolha o jogo, toque em Iniciar Jogatina e selecione o arquivo no aparelho.",
     "Para incluir, editar ou remover jogos, use o app Jogos Fechados."
   ],
   "url": "https://antelmojogosfechados.lovable.app/disponiveis?modo=jogar",
   "icon": "icons/apps/salao.webp",
   "source": "Lovable"
 },
{
 "id": "gh:lovable-jogos-fechados",
 "slug": "jogos-fechados",
 "name": "Jogos Fechados",
 "short": "Jogos Fechados",
 "category": "Jogos",
 "about": "Diário de jogos concluídos e salão para jogar",
 "url": "https://antelmojogosfechados.lovable.app/",
 "source": "Lovable"
},
{
 "id": "gh:lovable-comprinhas-mims",
 "slug": "comprinhas-mims",
 "name": "Comprinhas Mims",
 "short": "Comprinhas",
 "category": "Família",
 "about": "Lista de mercado e farmácia",
 "url": "https://comprinhas-mims.lovable.app/",
 "source": "Lovable"
},
{
 "id": "gh:lovable-financas-delgado-rocha",
 "slug": "financas-delgado-rocha",
 "name": "Finanças Delgado Rocha",
 "short": "Finanças",
 "category": "Família",
 "about": "Contas, cartões e dívidas da casa",
 "url": "https://financas-delgado-rocha.lovable.app/",
 "source": "Lovable"
},
{
 "id": "gh:lovable-mercado-milhinhos",
 "slug": "mercado-milhinhos",
 "name": "Mercado Milhinhos",
 "short": "Milhinhos",
 "category": "Família",
 "about": "Planejamento de compras com comparação de lojas",
 "url": "https://mercado-milhinhos.lovable.app/",
 "source": "Lovable"
},
{
 "id": "gh:lovable-gestao-bbzis",
 "slug": "gestao-bbzis",
 "name": "Gestão BBzis",
 "short": "BBzis",
 "category": "Família",
 "about": "Gestação e cuidados do bebê",
 "url": "https://gestao-mae-bebe.lovable.app/",
 "source": "Lovable"
}
];
