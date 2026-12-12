import { useState, useEffect } from "react";
import Carta from "./Carta";
import { supabase } from "./supabaseClient";

const valoresOrdem = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14 };

// --- SONS ---
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
  if (audioCtx.state === 'suspended') { audioCtx.resume(); }
  return audioCtx;
}
function somCarta() {
  try {
    const ctx = getAudioContext();
    const bufferSize = ctx.sampleRate * 0.15;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) { data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.1)); }
    const source = ctx.createBufferSource(); source.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = 3000;
    source.connect(filter); filter.connect(ctx.destination); source.start();
  } catch (e) {}
}
function somAposta() {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.type = "triangle"; osc.frequency.setValueAtTime(1200, ctx.currentTime); osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.4, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.1);
  } catch (e) {}
}

// --- LÓGICA DE POKER ---
function obterValoresOrdenados(cartas) {
  const contagem = {};
  cartas.forEach(c => contagem[valoresOrdem[c.valor]] = (contagem[valoresOrdem[c.valor]] || 0) + 1);
  return Object.keys(contagem).map(Number).sort((a, b) => {
      if (contagem[b] !== contagem[a]) return contagem[b] - contagem[a];
      return b - a;
  });
}
function forcaDaMao(cartas) {
  const maxRepeticao = Math.max(...Object.values(cartas.reduce((acc, c) => {
    acc[c.valor] = (acc[c.valor] || 0) + 1; return acc;
  }, {})));
  if (maxRepeticao === 4) return 8;
  if (maxRepeticao === 3) return 5; 
  if (maxRepeticao === 2) return 3; 
  if (Math.max(...cartas.map(c => valoresOrdem[c.valor])) >= 10) return 2; 
  return 1; 
}
function criarBaralho() {
  const naipes = [{ simbolo: "♠", cor: "preto" }, { simbolo: "♥", cor: "vermelho" }, { simbolo: "♦", cor: "vermelho" }, { simbolo: "♣", cor: "preto" }];
  const valores = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  let baralho = [];
  for (let naipe of naipes) { for (let valor of valores) { baralho.push({ valor, naipe: naipe.simbolo, cor: naipe.cor }); } }
  return baralho.sort(() => Math.random() - 0.5);
}
function avaliarMao(cartas) {
  const valores = cartas.map(c => valoresOrdem[c.valor]).sort((a, b) => b - a);
  const contagem = {};
  valores.forEach(v => contagem[v] = (contagem[v] || 0) + 1);
  const isFlush = cartas.every(c => c.naipe === cartas[0].naipe);
  const valoresUnicos = [...new Set(valores)];
  let isStraight = false;
  if (valoresUnicos.length >= 5) {
    for (let i = 0; i <= valoresUnicos.length - 5; i++) {
      if (valoresUnicos[i] - valoresUnicos[i + 4] === 4) { isStraight = true; break; }
    }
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

export default function App() {
  const [carregando, setCarregando] = useState(true);
  const [jogadorId, setJogadorId] = useState(null);
  const [estado, setEstado] = useState({
    saldo: 100, apostaRodada: 0, maoJogador: [], maoOponente: [], mesa: [], cartasNaMesa: 0, pote: 0, mensagem: "Carregando...", revelarOponente: false, turno: "jogador", apostaAtual: 0, fimDeJogo: true
  });
  const [botPensando, setBotPensando] = useState(false);

  const { saldo, apostaRodada, maoJogador, maoOponente, mesa, cartasNaMesa, pote, mensagem, revelarOponente, turno, apostaAtual, fimDeJogo } = estado;

  useEffect(() => {
    async function carregarJogador() {
      let id = localStorage.getItem("poker_jogador_id");
      if (!id) {
        const { data } = await supabase.from('jogadores').insert([{ nome: 'Jogador ' + Math.floor(Math.random() * 1000), saldo: 100 }]).select().single();
        if (data) { id = data.id; localStorage.setItem("poker_jogador_id", id); }
      }
      if (id) {
        setJogadorId(id);
        const { data } = await supabase.from('jogadores').select('saldo').eq('id', id).single();
        if (data) { setEstado(prev => ({ ...prev, saldo: data.saldo, mensagem: "Clique em 'Nova Mão' para começar!" })); }
      }
      setCarregando(false);
    }
    carregarJogador();
  }, []);

  async function salvarSaldoNoBanco(novoSaldo) {
    if (jogadorId) { await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId); }
  }

  const atualizarEstado = (novosDados) => {
    setEstado(prev => {
      const novoEstado = { ...prev, ...novosDados };
      if (novosDados.saldo !== undefined && novosDados.saldo !== prev.saldo) { salvarSaldoNoBanco(novosDados.saldo); }
      return novoEstado;
    });
  };

  function iniciarNovaMao() {
    const novoBaralho = criarBaralho();
    atualizarEstado({
      maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]],
      cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop: O que você vai fazer?"
    });
    setTimeout(somCarta, 100);
  }

  function novaMao() {
    if (!fimDeJogo) return;
    if (saldo <= 0) { atualizarEstado({ mensagem: "Você faliu! Clique em Recarregar." }); return; }
    iniciarNovaMao();
  }

  function recarregarSaldo() { atualizarEstado({ saldo: 100, mensagem: "Saldo recarregado para $100!" }); }

  function finalizarRodada(jogadorGanhou, textoMotivo) {
    atualizarEstado({ fimDeJogo: true, revelarOponente: true });
    setTimeout(somCarta, 100);
    if (jogadorGanhou) { atualizarEstado({ saldo: saldo + pote, mensagem: `${textoMotivo} Você ganhou $${pote}!` }); }
    else {
      if (saldo <= apostaAtual) { atualizarEstado({ saldo: 0, mensagem: `${textoMotivo} Você perdeu tudo! Saldo: $0` }); }
      else { atualizarEstado({ mensagem: `${textoMotivo} Você perdeu $${apostaRodada}.` }); }
    }
  }

  function avancarFase() {
    if (cartasNaMesa === 0) { atualizarEstado({ cartasNaMesa: 3, mensagem: "Flop! O que você faz?" }); setTimeout(somCarta, 100); }
    else if (cartasNaMesa === 3) { atualizarEstado({ cartasNaMesa: 4, mensagem: "Turn! O que você faz?" }); setTimeout(somCarta, 100); }
    else if (cartasNaMesa === 4) { atualizarEstado({ cartasNaMesa: 5, mensagem: "River! Hora do Showdown!" }); setTimeout(somCarta, 100); }
    else if (cartasNaMesa === 5) {
      const cartasJ = [...maoJogador, ...mesa]; const cartasO = [...maoOponente, ...mesa];
      const resJ = avaliarMao(cartasJ); const resO = avaliarMao(cartasO);
      let jogadorGanhou = false; let oponenteGanhou = false;
      if (resJ.forca > resO.forca) jogadorGanhou = true;
      else if (resO.forca > resJ.forca) oponenteGanhou = true;
      else {
        for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) {
          const vJ = resJ.desempate[i] || 0; const vO = resO.desempate[i] || 0;
          if (vJ > vO) { jogadorGanhou = true; break; }
          if (vO > vJ) { oponenteGanhou = true; break; }
        }
      }
      if (jogadorGanhou) finalizarRodada(true, `🏆 Você ganhou com ${resJ.nome}!`);
      else if (oponenteGanhou) finalizarRodada(false, `❌ Oponente ganhou com ${resO.nome}.`);
      else finalizarRodada(true, `🤝 Empate! O pote foi devolvido.`);
      return;
    }
    if (cartasNaMesa < 5) { atualizarEstado({ turno: "jogador", apostaAtual: 0 }); }
  }

  function jogadaDoBot() {
    setBotPensando(true);
    setTimeout(() => {
      setBotPensando(false);
      const cartasBot = [...maoOponente, ...mesa.slice(0, cartasNaMesa)];
      const forca = forcaDaMao(cartasBot);
      if (forca >= 3) { atualizarEstado({ pote: pote + 30, mensagem: "🤖 Bot: 'Aumento para $30!'", apostaAtual: 30, turno: "jogador" }); somAposta(); }
      else if (forca === 2 || Math.random() > 0.4) { atualizarEstado({ mensagem: "🤖 Bot: 'Mesa' (Aposta igualada)." }); avancarFase(); }
      else { finalizarRodada(true, "🤖 Bot desistiu (Fold)."); atualizarEstado({ turno: "fim" }); }
    }, 1200);
  }

  function apostarMoeda() { if (turno !== "jogador" || saldo < 10 || fimDeJogo) return; atualizarEstado({ saldo: saldo - 10, apostaRodada: apostaRodada + 10, pote: pote + 10 }); somAposta(); }
  function raise() { if (turno !== "jogador" || saldo < 50 || fimDeJogo) return; atualizarEstado({ saldo: saldo - 50, apostaRodada: apostaRodada + 50, pote: pote + 50, apostaAtual: 50, mensagem: "Você aumentou em $50! Vez do bot.", turno: "bot" }); somAposta(); jogadaDoBot(); }
  function allIn() {
    if (turno !== "jogador" || fimDeJogo) return;
    const valorAllIn = saldo;
    atualizarEstado({ saldo: 0, apostaRodada: apostaRodada + valorAllIn, pote: pote + valorAllIn, apostaAtual: 0, mensagem: `🔥 Você deu ALL-IN de $${valorAllIn}! O bot aceitou.` }); somAposta(); atualizarEstado({ cartasNaMesa: 5 }); 
    setTimeout(() => {
       const cartasJ = [...maoJogador, ...mesa]; const cartasO = [...maoOponente, ...mesa];
       const resJ = avaliarMao(cartasJ); const resO = avaliarMao(cartasO);
       let jogadorGanhou = false; let oponenteGanhou = false;
       if (resJ.forca > resO.forca) jogadorGanhou = true;
       else if (resO.forca > resJ.forca) oponenteGanhou = true;
       else {
         for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) {
           const vJ = resJ.desempate[i] || 0; const vO = resO.desempate[i] || 0;
           if (vJ > vO) { jogadorGanhou = true; break; }
           if (vO > vJ) { oponenteGanhou = true; break; }
         }
       }
       if (jogadorGanhou) finalizarRodada(true, `🔥 ALL-IN! Você ganhou com ${resJ.nome}!`);
       else if (oponenteGanhou) finalizarRodada(false, `❌ ALL-IN perdido! Oponente ganhou com ${resO.nome}.`);
       else finalizarRodada(true, `🤝 Empate no ALL-IN! O pote foi devolvido.`);
    }, 1000);
  }
  function pagar() {
    if (turno !== "jogador" || fimDeJogo) return;
    if (apostaAtual > 0) {
      if (saldo < apostaAtual) { atualizarEstado({ mensagem: "Saldo insuficiente! Você pode dar All-In." }); return; }
      atualizarEstado({ saldo: saldo - apostaAtual, apostaRodada: apostaRodada + apostaAtual, pote: pote + apostaAtual, apostaAtual: 0, mensagem: "Você pagou a aposta do bot." }); somAposta(); avancarFase();
    } else { atualizarEstado({ mensagem: "Você deu Check. Vez do bot.", turno: "bot" }); setTimeout(() => { jogadaDoBot(); }, 100); }
  }
  function fold() { if (fimDeJogo) return; finalizarRodada(false, "Você desistiu (Fold)."); atualizarEstado({ turno: "fim" }); }

  if (carregando) {
     return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Conectando ao Banco de Dados...</div>;
  }

  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      
      <div style={{ 
        width: "100%", maxWidth: "400px", background: "#14532d", border: "6px solid #78350f", borderRadius: "50px", 
        padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", 
        boxShadow: "0 16px 40px rgba(0,0,0,0.45)", position: "relative", minHeight: "520px"
      }}>
        
        {/* Pote e Saldo no Topo */}
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px", zIndex: 10 }}>
          <div style={{ fontSize: "14px", fontWeight: "bold", color: "#fcd34d" }}>Pote: ${pote}</div>
          <div style={{ fontSize: "14px", fontWeight: "bold", color: saldo > 0 ? "#10b981" : "#ef4444" }}>Saldo: ${saldo}</div>
        </div>

        {/* BOT CENTRAL (TOPO) */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", marginTop: "10px", zIndex: 5 }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>🤖 Bot Central {botPensando && "🤔"}</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoOponente.map((carta, index) => (
              <Carta key={`${index}-${revelarOponente}`} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} inicialVirada={revelarOponente} bloqueada={true} />
            ))}
          </div>
        </div>

        {/* ÁREA CENTRAL DA MESA (COM JOGADORES NAS LATERAIS) */}
        <div style={{ position: "relative", width: "100%", display: "flex", justifyContent: "center", alignItems: "center", margin: "20px 0" }}>
          
          {/* JOGADOR 2 (ESQUERDA) - Posição Absoluta */}
          <div style={{ position: "absolute", left: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 Jogador 2</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
            </div>
          </div>

          {/* CARTAS DA MESA (CENTRO) */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", background: "rgba(0,0,0,0.15)", padding: "6px", borderRadius: "10px" }}>
            <div style={{ fontSize: "10px", opacity: 0.7, textTransform: "uppercase", letterSpacing: "1px" }}>Mesa</div>
            <div style={{ display: "flex", gap: "2px" }}>
              {mesa.map((carta, index) => {
                if (index >= cartasNaMesa) return null; 
                return <Carta key={index} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} inicialVirada={true} bloqueada={true} pequena={true} />;
              })}
              {cartasNaMesa === 0 && <div style={{ height: "50px", width: "100px", display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.4, fontSize: "9px", textAlign: "center" }}>Aguardando Flop...</div>}
            </div>
          </div>

          {/* JOGADOR 3 (DIREITA) - Posição Absoluta */}
          <div style={{ position: "absolute", right: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 Jogador 3</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
            </div>
          </div>

        </div>

        {/* SUAS CARTAS (JOGADOR 1 - EMBAIXO) */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", marginTop: "10px", zIndex: 5 }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoJogador.map((carta, index) => (
              <Carta key={index} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} inicialVirada={true} bloqueada={true} />
            ))}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7, textTransform: "uppercase", letterSpacing: "1px" }}>👤 Você (Jogador 1)</div>
        </div>

        {/* CONTROLES E MENSAGENS */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", width: "100%", marginTop: "auto" }}>
          
          <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "center", width: "100%" }}>
            <button onClick={apostarMoeda} disabled={turno !== "jogador" || fimDeJogo || saldo < 10} style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#f59e0b", border: "2px dashed #fef3c7", color: "#111827", fontSize: "9px", fontWeight: "bold", display: "flex", alignItems: "center", justifyContent: "center", cursor: (turno === "jogador" && !fimDeJogo && saldo >= 10) ? "pointer" : "default", opacity: (turno === "jogador" && !fimDeJogo && saldo >= 10) ? 1 : 0.5 }}>+$10</button>
            <div style={{ fontSize: "12px", color: "#fcd34d", height: "28px", fontWeight: "bold", textAlign: "center", lineHeight: "1.2", flex: 1, maxWidth: "280px" }}>{mensagem}</div>
          </div>

          <div style={{ display: "flex", gap: "4px", justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={fold} disabled={turno !== "jogador" || fimDeJogo} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #ef4444", background: "transparent", color: (turno === "jogador" && !fimDeJogo) ? "#ef4444" : "#555", fontWeight: "bold", fontSize: "10px", cursor: (turno === "jogador" && !fimDeJogo) ? "pointer" : "default", borderColor: (turno === "jogador" && !fimDeJogo) ? "#ef4444" : "#555" }}>Fold</button>
            
            {saldo >= apostaAtual ? (
              <button onClick={pagar} disabled={turno !== "jogador" || fimDeJogo} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #9ca3af", background: apostaAtual > 0 ? "#9ca3af" : "transparent", color: apostaAtual > 0 ? "#111827" : ((turno === "jogador" && !fimDeJogo) ? "#9ca3af" : "#555"), fontWeight: "bold", fontSize: "10px", cursor: (turno === "jogador" && !fimDeJogo) ? "pointer" : "default", borderColor: (turno === "jogador" && !fimDeJogo) ? "#9ca3af" : "#555" }}>{apostaAtual > 0 ? `Pagar $${apostaAtual}` : "Check"}</button>
            ) : (
              <button onClick={allIn} disabled={turno !== "jogador" || fimDeJogo} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #f97316", background: "#f97316", color: "#111827", fontWeight: "bold", fontSize: "10px", cursor: (turno === "jogador" && !fimDeJogo) ? "pointer" : "default" }}>🔥 All-In (${saldo})</button>
            )}

            <button onClick={raise} disabled={turno !== "jogador" || fimDeJogo || saldo < 50} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #3b82f6", background: "transparent", color: (turno === "jogador" && !fimDeJogo && saldo >= 50) ? "#3b82f6" : "#555", fontWeight: "bold", fontSize: "10px", cursor: (turno === "jogador" && !fimDeJogo && saldo >= 50) ? "pointer" : "default", borderColor: (turno === "jogador" && !fimDeJogo && saldo >= 50) ? "#3b82f6" : "#555" }}>Raise $50</button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "2px" }}>
            {saldo <= 0 ? (
               <button onClick={recarregarSaldo} style={{ padding: "8px 12px", borderRadius: "999px", border: "none", background: "#f59e0b", color: "#111827", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>Recarregar</button>
            ) : (
               <button onClick={novaMao} disabled={!fimDeJogo} style={{ padding: "8px 12px", borderRadius: "999px", border: "none", background: fimDeJogo ? "#10b981" : "#4b5563", color: "#ffffff", fontWeight: "bold", fontSize: "12px", cursor: fimDeJogo ? "pointer" : "default", opacity: fimDeJogo ? 1 : 0.6 }}>Nova Mão</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
