// Ações rápidas: abrem o app já no ponto certo. "say" vale quando o app já está aberto, para não recarregar e perder nada.
export const ACTIONS = [
  { id: 'rota', title: 'Rota', icon: 'rota', screen: 'rota', words: 'destino viagem corrida cronometro garagem mapa' },
  { id: 'ponto', title: 'Bater ponto', icon: 'ponto', slug: 'ponto', query: { atalho: 'bater' }, words: 'batida entrada saida jornada' },
  { id: 'tarefa', title: 'Nova tarefa', icon: 'tarefa', slug: 'tarefas', query: { acao: 'tarefa' }, say: 'tarefa', words: 'criar adicionar' },
  { id: 'nota', title: 'Nova nota', icon: 'nota', slug: 'tarefas', query: { acao: 'nota' }, say: 'nota', words: 'anotar escrever' },
  { id: 'digitalizar', title: 'Digitalizar', icon: 'digitalizar', slug: 'scanner', query: { action: 'scan' }, words: 'scanner documento foto' },
  { id: 'enviar', title: 'Enviar arquivo', icon: 'arquivos', screen: 'arquivos', tab: 'envios', words: 'transferir mandar' },
  { id: 'agenda', title: 'Agenda', icon: 'agenda', screen: 'agenda', words: 'calendario compromisso lembrete tarefas data' },
  { id: 'calculadora', title: 'Calculadora', icon: 'calculadora', screen: 'calculadora', words: 'conta somar porcentagem' },
  { id: 'player', title: 'Player', icon: 'player', screen: 'player', words: 'musica video tocar mp3' },
  { id: 'camera', title: 'Câmera', icon: 'camera', screen: 'camera', words: 'foto filmar gravar voz audio microfone' },
  { id: 'jogar', title: 'Jogar', icon: 'jogar', screen: 'apps', category: 'Jogos', words: 'jogo racing warrior' },
];
