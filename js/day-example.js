// Dados fictícios, usados só na prévia fora do endereço publicado, sempre com o aviso "Exemplo" na tela.
const p2 = (n) => String(n).padStart(2, '0');
export function exampleOf(id, now) {
  const day = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  const at = (h, m) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).toISOString(), t = day(0);
  const dados = {
    ponto: { dia: t, batidas: [['Entrada', '07:02'], ['Saída para intervalo', '12:00'], ['Retorno do intervalo', '13:01']], proxima: 'Saída', saida: '17:01', nota: '', saldo: 145 },
    tarefas: { dia: t, n: { antes: 1, [t]: 2, [day(3)]: 1 }, h: {}, lista: [[day(-2), '', 'Conferir rondas do turno'], [t, '', 'Enviar relatório semanal'], [t, '', 'Ligar para o fornecedor'], [day(3), '', 'Revisar checklist']] },
    trabalhos: { dia: t, n: 4, sit: 'aberto', abertos: 0, semEnvio: 1, pend: { antes: 1, [t]: 1 }, lista: [[day(-1), 'Atualizar planilha de acessos'], [t, 'Responder requisição']] },
    prosperity: { dia: t, n: { [t]: [1, 18990], [day(4)]: [2, 64000] }, lista: [[t, 18990, 'Internet'], [day(4), 42000, 'Cartão'], [day(4), 22000, 'Luz']] },
    garagem: { dia: t, vencidas: 0, proximas: 1, agenda: [['Troca de óleo', 'Civic', day(12), 640]], nCorridas: 2, corridas: [[at(17, 20), 'Trabalho → Casa', 1934000, 18.4], [at(6, 25), 'Casa → Trabalho', 1712000, 18.2]], viagens: [] },
    dobras: { dia: t, agenda: { [t]: ['Ouvir antes de responder', 'Tiago 1:19'] }, leu: false, par: ['Cônjuge', true] },
    scanner: { total: 12, lista: [['Recibo do mecânico', now.getTime() - 36e5, 2], ['Comprovante de residência', now.getTime() - 2 * 864e5, 1]] },
  }[id];
  return { v: 1, em: now.getTime() - 6e5, dados };
}
