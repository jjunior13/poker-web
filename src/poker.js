export const valoresOrdem = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14 };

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
    const notes = [523.25, 659.25, 783.99, 1046.50];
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

// --- FUNÇÃO DE AVALIAÇÃO DE MÃO CORRIGIDA E COMPLETA ---
export function avaliarMao(cartas) {
  const valores = cartas.map(c => valoresOrdem[c.valor]).sort((a, b) => b - a);
  const contagem = {};
  valores.forEach(v => contagem[v] = (contagem[v] || 0) + 1);
  
  // Conta quantas vezes cada naipe aparece
  const naipes = {};
  cartas.forEach(c => naipes[c.naipe] = (naipes[c.naipe] || 0) + 1);
  const isFlush = Object.values(naipes).some(qtd => qtd >= 5);

  const valoresUnicos = [...new Set(valores)];
  let isStraight = false;
  let sequenciaAlta = 0;
  if (valoresUnicos.length >= 5) {
    for (let i = 0; i <= valoresUnicos.length - 5; i++) {
      if (valoresUnicos[i] - valoresUnicos[i + 4] === 4) {
        isStraight = true;
        sequenciaAlta = valoresUnicos[i];
        break;
      }
    }
    // Caso especial: A-2-3-4-5
    if (!isStraight && valoresUnicos.includes(14) && valoresUnicos.includes(2) && valoresUnicos.includes(3) && valoresUnicos.includes(4) && valoresUnicos.includes(5)) {
      isStraight = true;
      sequenciaAlta = 5;
    }
  }

  const qtdMax = Math.max(...Object.values(contagem));
  const quantidadePares = Object.values(contagem).filter(c => c === 2).length;

  if (isFlush && isStraight) return { forca: 8, nome: "Straight Flush", desempate: valores };
  if (qtdMax === 4) return { forca: 7, nome: "Quadra", desempate: valores };
  if (qtdMax === 3 && quantidadePares >= 1) return { forca: 6, nome: "Full House", desempate: valores };
  if (isFlush) return { forca: 5, nome: "Flush", desempate: valores };
  if (isStraight) return { forca: 4, nome: "Sequência", desempate: valores };
  if (qtdMax === 3) return { forca: 3, nome: "Trinca", desempate: valores };
  if (quantidadePares === 2) return { forca: 2, nome: "Dois Pares", desempate: valores };
  if (qtdMax === 2) return { forca: 1, nome: "Par", desempate: valores };
  return { forca: 0, nome: "Carta Alta", desempate: valores };
}
