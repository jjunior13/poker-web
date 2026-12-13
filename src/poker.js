export const valoresOrdem = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14 };

let audioCtx = null;
function getAudioCtx() { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); return audioCtx; }
export function somCarta() { try { const ctx = getAudioCtx(); const b = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.1)); const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3000; s.connect(f); f.connect(ctx.destination); s.start(); } catch (e) {} }
export function somFicha() { try { const ctx = getAudioCtx(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(1500, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.05); g.gain.setValueAtTime(0.3, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05); o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.05); } catch (e) {} }
export function somVitoria() { try { const ctx = getAudioCtx(); const n = [523.25, 659.25, 783.99, 1046.50]; n.forEach((freq, i) => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = "sine"; o.frequency.value = freq; g.gain.setValueAtTime(0, ctx.currentTime + i * 0.1); g.gain.linearRampToValueAtTime(0.2, ctx.currentTime + i * 0.1 + 0.05); g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + i * 0.1 + 0.3); o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + i * 0.1); o.stop(ctx.currentTime + i * 0.1 + 0.3); }); } catch (e) {} }
export function criarBaralho() { const n = [{ simbolo: "♠", cor: "preto" }, { simbolo: "♥", cor: "vermelho" }, { simbolo: "♦", cor: "vermelho" }, { simbolo: "♣", cor: "preto" }]; const v = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]; let b = []; for (let x of n) { for (let y of v) { b.push({ valor: y, naipe: x.simbolo, cor: x.cor }); } } return b.sort(() => Math.random() - 0.5); }

export function forcaDaMao(cartas) {
  const maxRepeticao = Math.max(...Object.values(cartas.reduce((acc, c) => { acc[c.valor] = (acc[c.valor] || 0) + 1; return acc; }, {})));
  if (maxRepeticao === 4) return 8; if (maxRepeticao === 3) return 5; if (maxRepeticao === 2) return 3;
  if (Math.max(...cartas.map(c => valoresOrdem[c.valor])) >= 10) return 2;
  return 1;
}

export function avaliarMao(cartas) {
  const valores = cartas.map(c => valoresOrdem[c.valor]).sort((a, b) => b - a);
  const contagem = {};
  valores.forEach(v => contagem[v] = (contagem[v] || 0) + 1);
  
  const naipes = {};
  cartas.forEach(c => naipes[c.naipe] = (naipes[c.naipe] || 0) + 1);
  const isFlush = Object.values(naipes).some(qtd => qtd >= 5);

  const valoresUnicos = [...new Set(valores)];
  let isStraight = false;
  let sequenciaAlta = 0;
  if (valoresUnicos.length >= 5) {
    for (let i = 0; i <= valoresUnicos.length - 5; i++) {
      if (valoresUnicos[i] - valoresUnicos[i + 4] === 4) { isStraight = true; sequenciaAlta = valoresUnicos[i]; break; }
    }
    if (!isStraight && valoresUnicos.includes(14) && valoresUnicos.includes(2) && valoresUnicos.includes(3) && valoresUnicos.includes(4) && valoresUnicos.includes(5)) { isStraight = true; sequenciaAlta = 5; }
  }

  const qtdMax = Math.max(...Object.values(contagem));
  const pares = Object.keys(contagem).filter(v => contagem[v] === 2).map(Number).sort((a, b) => b - a);
  const trincas = Object.keys(contagem).filter(v => contagem[v] === 3).map(Number).sort((a, b) => b - a);

  let pontuacao = [];
  if (isFlush && isStraight) { pontuacao = [8, sequenciaAlta]; return { forca: 8, nome: "Straight Flush", desempate: pontuacao }; }
  if (qtdMax === 4) { const quadra = Object.keys(contagem).find(v => contagem[v] === 4); const restante = valores.filter(v => v !== Number(quadra)); pontuacao = [7, Number(quadra), restante[0]]; return { forca: 7, nome: "Quadra", desempate: pontuacao }; }
  if (trincas.length > 0 && pares.length > 0) { pontuacao = [6, trincas[0], pares[0]]; return { forca: 6, nome: "Full House", desempate: pontuacao }; }
  if (isFlush) { pontuacao = [5, ...valores.slice(0, 5)]; return { forca: 5, nome: "Flush", desempate: pontuacao }; }
  if (isStraight) { pontuacao = [4, sequenciaAlta]; return { forca: 4, nome: "Sequência", desempate: pontuacao }; }
  if (trincas.length > 0) { const restantes = valores.filter(v => v !== trincas[0]).slice(0, 2); pontuacao = [3, trincas[0], ...restantes]; return { forca: 3, nome: "Trinca", desempate: pontuacao }; }
  if (pares.length >= 2) { const restante = valores.filter(v => v !== pares[0] && v !== pares[1])[0]; pontuacao = [2, pares[0], pares[1], restante]; return { forca: 2, nome: "Dois Pares", desempate: pontuacao }; }
  if (pares.length === 1) { const restantes = valores.filter(v => v !== pares[0]).slice(0, 3); pontuacao = [1, pares[0], ...restantes]; return { forca: 1, nome: "Par", desempate: pontuacao }; }
  
  pontuacao = [0, ...valores.slice(0, 5)];
  return { forca: 0, nome: "Carta Alta", desempate: pontuacao };
}
