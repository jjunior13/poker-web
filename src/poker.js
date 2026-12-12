export const valoresOrdem = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14 };

// --- GERADOR DE SONS NATIVO ---
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

export function somCarta() {
  try {
    const ctx = getAudioCtx();
    const bufferSize = ctx.sampleRate * 0.1;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.1));
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass"; filter.frequency.value = 3000;
    source.connect(filter); filter.connect(ctx.destination); source.start();
  } catch (e) {}
}

export function somFicha() {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.type = "triangle"; osc.frequency.setValueAtTime(1500, ctx.currentTime); osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.3, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05);
    osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.05);
  } catch (e) {}
}

export function somVitoria() {
  try {
    const ctx = getAudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C, E, G, C
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, ctx.currentTime + i * 0.1);
      gain.gain.linearRampToValueAtTime(0.2, ctx.currentTime + i * 0.1 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + i * 0.1 + 0.3);
      osc.connect(gain); gain.connect(ctx.destination); osc.start(ctx.currentTime + i * 0.1); osc.stop(ctx.currentTime + i * 0.1 + 0.3);
    });
  } catch (e) {}
}

export function criarBaralho() {
  const naipes = [{ simbolo: "♠", cor: "preto" }, { simbolo: "♥", cor: "vermelho" }, { simbolo: "♦", cor: "vermelho" }, { simbolo: "♣", cor: "preto" }];
  const valores = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  let baralho = [];
  for (let naipe of naipes) { for (let valor of valores) { baralho.push({ valor, naipe: naipe.simbolo, cor: naipe.cor }); } }
  return baralho.sort(() => Math.random() - 0.5);
}

export function forcaDaMao(cartas) {
  const maxRepeticao = Math.max(...Object.values(cartas.reduce((acc, c) => { acc[c.valor] = (acc[c.valor] || 0) + 1; return acc; }, {})));
  if (maxRepeticao === 4) return 8;
  if (maxRepeticao === 3) return 5;
  if (maxRepeticao === 2) return 3;
  if (Math.max(...cartas.map(c => valoresOrdem[c.valor])) >= 10) return 2;
  return 1;
}

function obterValoresOrdenados(cartas) {
  const contagem = {};
  cartas.forEach(c => contagem[valoresOrdem[c.valor]] = (contagem[valoresOrdem[c.valor]] || 0) + 1);
  return Object.keys(contagem).map(Number).sort((a, b) => { if (contagem[b] !== contagem[a]) return contagem[b] - contagem[a]; return b - a; });
}

export function avaliarMao(cartas) {
  const valores = cartas.map(c => valoresOrdem[c.valor]).sort((a, b) => b - a);
  const contagem = {};
  valores.forEach(v => contagem[v] = (contagem[v] || 0) + 1);
  const isFlush = cartas.every(c => c.naipe === cartas[0].naipe);
  const valoresUnicos = [...new Set(valores)];
  let isStraight = false;
  if (valoresUnicos.length >= 5) {
    for (let i = 0; i <= valoresUnicos.length - 5; i++) { if (valoresUnicos[i] - valoresUnicos[i + 4] === 4) { isStraight = true; break; } }
    if (!isStraight && valoresUnicos.includes(14) && valoresUnicos.includes(2) && valoresUnicos.includes(3) && valoresUnicos.includes(4) && valoresUnicos.includes(5)) isStraight = true;
  }
  const qtdMax = Math.max(...Object.values(contagem));
  if (isFlush && isStraight) return { forca: 8, nome: "Straight Flush", desempate: obterValoresOrdenados(cartas) };
  if (qtdMax === 4) return { forca: 7, nome: "Quadra", desempate: obterValoresOrdenados(cartas) };
  if (qtdMax === 3 && Object.values(contagem).includes(2)) return { forca: 6, nome: "Full House", desempate: obterValoresOrdenados(cartas) };
  if (isFlush) return { forca: 5, nome: "Flush", desempate: obterValoresOrdenados(cartas) };
  if (isStraight) return { forca: 4, nome: "Sequência", desempate: obterValoresOrdenados(cartas) };
  if (qtdMax === 3) return { forca: 3, nome: "Trinca", desempate: obterValoresOrdenados(cartas) };
  if (Object.values(contagem).filter(c => c === 2).length === 2) return { forca: 2, nome: "Dois Pares", desempate: obterValoresOrdenados(cartas) };
  if (qtdMax === 2) return { forca: 1, nome: "Par", desempate: obterValoresOrdenados(cartas) };
  return { forca: 0, nome: "Carta Alta", desempate: obterValoresOrdenados(cartas) };
}
