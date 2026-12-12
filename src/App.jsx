import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";

const valoresOrdem = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14 };

// --- SONS ---
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
  if (audioCtx.state === 'suspended') { audioCtx.resume(); }
  return audioCtx;
}
function somCarta() { try { const ctx = getAudioContext(); const b = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.1)); const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3000; s.connect(f); f.connect(ctx.destination); s.start(); } catch (e) {} }
function somAposta() { try { const ctx = getAudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(1200, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.1); g.gain.setValueAtTime(0.4, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1); o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.1); } catch (e) {} }

// --- LÓGICA DE POKER ---
function obterValoresOrdenados(cartas) {
  const contagem = {};
  cartas.forEach(c => contagem[valoresOrdem[c.valor]] = (contagem[valoresOrdem[c.valor]] || 0) + 1);
  return Object.keys(contagem).map(Number).sort((a, b) => { if (contagem[b] !== contagem[a]) return contagem[b] - contagem[a]; return b - a; });
}
function forcaDaMao(cartas) {
  const maxRepeticao = Math.max(...Object.values(cartas.reduce((acc, c) => { acc[c.valor] = (acc[c.valor] || 0) + 1; return acc; }, {})));
  if (maxRepeticao === 4) return 8; if (maxRepeticao === 3) return 5; if (maxRepeticao === 2) return 3; if (Math.max(...cartas.map(c => valoresOrdem[c.valor])) >= 10) return 2; return 1; 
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

export default function App() {
  const [carregando, setCarregando] = useState(true);
  const [usuario, setUsuario] = useState(null);
  const [telaAtual, setTelaAtual] = useState("login");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [carregandoForm, setCarregandoForm] = useState(false);

  const [jogadorId, setJogadorId] = useState(null);
  const [salaAtual, setSalaAtual] = useState(null);
  const [codigoInput, setCodigoInput] = useState("");
  const [jogadoresNaSala, setJogadoresNaSala] = useState([]);
  
  const [modoJogo, setModoJogo] = useState("lobby"); 
  const [estado, setEstado] = useState({
    saldo: 100, apostaRodada: 0, maoJogador: [], maoOponente: [], mesa: [], cartasNaMesa: 0, pote: 0, mensagem: "Pré-Flop: O que você vai fazer?", revelarOponente: false, turno: "jogador", apostaAtual: 0, fimDeJogo: true
  });
  const [botPensando, setBotPensando] = useState(false);
  const [erro, setErro] = useState(null);

  const { saldo, apostaRodada, maoJogador, maoOponente, mesa, cartasNaMesa, pote, mensagem: msgJogo, revelarOponente, turno, apostaAtual, fimDeJogo } = estado;

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) { setUsuario(session.user); buscarOuCriarJogador(session.user); }
      else { setCarregando(false); }
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) { setUsuario(session.user); buscarOuCriarJogador(session.user); }
      else { setUsuario(null); setJogadorId(null); }
    });
    return () => authListener.subscription.unsubscribe();
  }, []);

  async function buscarOuCriarJogador(authUser) {
    try {
      let { data } = await supabase.from('jogadores').select('id, nome').eq('auth_id', authUser.id).single();
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novoJogador } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 100 }]).select().single();
        if (novoJogador) setJogadorId(novoJogador.id);
      } else { setJogadorId(data.id); }
      setCarregando(false);
    } catch (e) {
      setErro("Erro ao carregar dados do jogador.");
      setCarregando(false);
    }
  }

  async function fazerCadastro(e) {
    e.preventDefault(); setCarregandoForm(true); setMensagem("");
    const { error } = await supabase.auth.signUp({ email, password: senha, options: { data: { nome: nome } } });
    if (error) setMensagem("Erro ao cadastrar: " + error.message);
    else setMensagem("Cadastro realizado! Verifique seu e-mail para confirmar.");
    setCarregandoForm(false);
  }
  async function fazerLogin(e) {
    e.preventDefault(); setCarregandoForm(true); setMensagem("");
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) setMensagem("Erro ao logar: " + error.message);
    setCarregandoForm(false);
  }
  async function sair() { await supabase.auth.signOut(); setUsuario(null); setJogadorId(null); setSalaAtual(null); setModoJogo("lobby"); setTelaAtual("login"); }

  async function criarSalaEAbrir() {
    try {
      const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data: salaData, error: salaError } = await supabase.from('salas').insert([{ codigo }]).select().single();
      if (salaError) throw salaError;

      const { error: jsError } = await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: 1 }]);
      if (jsError) throw jsError;

      // Prepara as cartas antes de trocar de tela para não travar
      const novoBaralho = criarBaralho();
      const novoEstado = {
        maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]],
        cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop: O que você vai fazer?"
      };
      setEstado(prev => ({ ...prev, ...novoEstado }));
      
      setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
      setModoJogo("bot"); 
      setTimeout(somCarta, 100);
    } catch (err) {
      setErro("Erro ao criar sala: " + err.message);
    }
  }

  async function entrarNaSala() {
    if (!codigoInput) return;
    try {
      const { data: salaData, error: salaError } = await supabase.from('salas').select('*').eq('codigo', codigoInput.toUpperCase()).single();
      if (salaError || !salaData) { setMensagem("Sala não encontrada."); return; }
      
      const { data: jogadoresAtuais } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaData.id);
      if (jogadoresAtuais.length >= 3) { setMensagem("Sala cheia."); return; }
      if (jogadoresAtuais.find(j => j.jogador_id === jogadorId)) { setMensagem("Você já está nesta sala."); return; }

      let assento = 2; 
      if (jogadoresAtuais.some(j => j.assento === 2)) assento = 3;
      await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento }]);
      
      const novoBaralho = criarBaralho();
      setEstado(prev => ({ ...prev, 
        maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]],
        cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop: O que você vai fazer?"
      }));

      setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
      setModoJogo("multiplayer"); 
      setTimeout(somCarta, 100);
    } catch (err) {
      setErro("Erro ao entrar na sala: " + err.message);
    }
  }

  useEffect(() => {
    if (!salaAtual) return;
    async function carregarJogadores() {
      const { data } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaAtual.id);
      if (data) {
        setJogadoresNaSala(data);
        if (data.length > 1 && modoJogo === "bot") setModoJogo("multiplayer");
      }
    }
    carregarJogadores();
    const sub = supabase.channel('sala_' + salaAtual.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_sala', filter: `sala_id=eq.${salaAtual.id}` }, () => carregarJogadores())
      .subscribe();
    return () => { supabase.removeChannel(sub); };
  }, [salaAtual, modoJogo]);

  async function salvarSaldoNoBanco(novoSaldo) { if (jogadorId) await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId); }
  const atualizarEstado = (novosDados) => { setEstado(prev => { const novo = { ...prev, ...novosDados }; if (novosDados.saldo !== undefined && novosDados.saldo !== prev.saldo) salvarSaldoNoBanco(novosDados.saldo); return novo; }); };

  function iniciarNovaMao() {
    const novoBaralho = criarBaralho();
    atualizarEstado({
      maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]],
      cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop: O que você vai fazer?"
    });
    setTimeout(somCarta, 100);
  }

  function finalizarRodada(jogadorGanhou, textoMotivo) {
    atualizarEstado({ fimDeJogo: true, revelarOponente: true });
    setTimeout(somCarta, 100);
    if (jogadorGanhou) atualizarEstado({ saldo: saldo + pote, mensagem: `${textoMotivo} Você ganhou $${pote}!` });
    else {
      if (saldo <= apostaAtual) atualizarEstado({ saldo: 0, mensagem: `${textoMotivo} Você perdeu tudo!` });
      else atualizarEstado({ mensagem: `${textoMotivo} Você perdeu $${apostaRodada}.` });
    }
  }

  function avancarFase() {
    if (cartasNaMesa === 0) { atualizarEstado({ cartasNaMesa: 3, mensagem: "Flop!" }); setTimeout(somCarta, 100); }
    else if (cartasNaMesa === 3) { atualizarEstado({ cartasNaMesa: 4, mensagem: "Turn!" }); setTimeout(somCarta, 100); }
    else if (cartasNaMesa === 4) { atualizarEstado({ cartasNaMesa: 5, mensagem: "River! Showdown!" }); setTimeout(somCarta, 100); }
    else if (cartasNaMesa === 5) {
      const resJ = avaliarMao([...maoJogador, ...mesa]); const resO = avaliarMao([...maoOponente, ...mesa]);
      let jGanhou = false; let oGanhou = false;
      if (resJ.forca > resO.forca) jGanhou = true; else if (resO.forca > resJ.forca) oGanhou = true;
      else { for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) { const vJ = resJ.desempate[i] || 0; const vO = resO.desempate[i] || 0; if (vJ > vO) { jGanhou = true; break; } if (vO > vJ) { oGanhou = true; break; } } }
      if (jGanhou) finalizarRodada(true, `🏆 Você ganhou com ${resJ.nome}!`);
      else if (oGanhou) finalizarRodada(false, `❌ Oponente ganhou com ${resO.nome}.`);
      else finalizarRodada(true, `🤝 Empate!`);
      return;
    }
    if (cartasNaMesa < 5) atualizarEstado({ turno: "jogador", apostaAtual: 0 });
  }

  function jogadaDoBot() {
    setBotPensando(true);
    setTimeout(() => {
      setBotPensando(false);
      const forca = forcaDaMao([...maoOponente, ...mesa.slice(0, cartasNaMesa)]);
      if (forca >= 3) { atualizarEstado({ pote: pote + 30, mensagem: "🤖 Bot: 'Aumento!'", apostaAtual: 30, turno: "jogador" }); somAposta(); }
      else if (forca === 2 || Math.random() > 0.4) { atualizarEstado({ mensagem: "🤖 Bot: 'Mesa'." }); avancarFase(); }
      else { finalizarRodada(true, "🤖 Bot desistiu."); atualizarEstado({ turno: "fim" }); }
    }, 1200);
  }

  function apostarMoeda() { if (turno !== "jogador" || saldo < 10 || fimDeJogo) return; atualizarEstado({ saldo: saldo - 10, apostaRodada: apostaRodada + 10, pote: pote + 10 }); somAposta(); }
  function raise() { if (turno !== "jogador" || saldo < 50 || fimDeJogo) return; atualizarEstado({ saldo: saldo - 50, apostaRodada: apostaRodada + 50, pote: pote + 50, apostaAtual: 50, mensagem: "Você aumentou! Vez do bot.", turno: "bot" }); somAposta(); if(modoJogo === "bot") jogadaDoBot(); }
  function allIn() { if (turno !== "jogador" || fimDeJogo) return; const v = saldo; atualizarEstado({ saldo: 0, apostaRodada: apostaRodada + v, pote: pote + v, apostaAtual: 0, mensagem: "🔥 ALL-IN!" }); somAposta(); atualizarEstado({ cartasNaMesa: 5 }); setTimeout(avancarFase, 1000); }
  function pagar() {
    if (turno !== "jogador" || fimDeJogo) return;
    if (apostaAtual > 0) { atualizarEstado({ saldo: saldo - apostaAtual, apostaRodada: apostaRodada + apostaAtual, pote: pote + apostaAtual, apostaAtual: 0, mensagem: "Você pagou." }); somAposta(); avancarFase(); }
    else { atualizarEstado({ mensagem: "Check.", turno: "bot" }); setTimeout(() => { if(modoJogo === "bot") jogadaDoBot(); }, 100); }
  }
  function fold() { if (fimDeJogo) return; finalizarRodada(false, "Você desistiu."); atualizarEstado({ turno: "fim" }); }

  if (erro) return <div style={{ minHeight: "100vh", background: "#111827", color: "#ef4444", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", textAlign: "center" }}>{erro} <br/> Tente recarregar a página.</div>;
  if (carregando) return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Carregando...</div>;

  if (!usuario) return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={120} />
      <p style={{ fontSize: "14px", opacity: 0.7, margin: "16px 0" }}>{telaAtual === "login" ? "Bem-vindo de volta!" : "Crie sua conta gratuita"}</p>
      <form onSubmit={telaAtual === "login" ? fazerLogin : fazerCadastro} style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "12px" }}>
        {telaAtual === "cadastro" && <input type="text" placeholder="Seu Nome" value={nome} onChange={e => setNome(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff" }} />}
        <input type="email" placeholder="Seu E-mail" value={email} onChange={e => setEmail(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff" }} />
        <input type="password" placeholder="Sua Senha" value={senha} onChange={e => setSenha(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff" }} />
        <button type="submit" disabled={carregandoForm} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#10b981", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>{carregandoForm ? "Aguarde..." : (telaAtual === "login" ? "Entrar" : "Cadastrar")}</button>
        {mensagem && <p style={{ fontSize: "12px", color: "#fcd34d", textAlign: "center" }}>{mensagem}</p>}
        <div style={{ textAlign: "center", marginTop: "8px" }}><button type="button" onClick={() => { setTelaAtual(telaAtual === "login" ? "cadastro" : "login"); setMensagem(""); }} style={{ background: "none", border: "none", color: "#9ca3af", fontSize: "12px", textDecoration: "underline" }}>{telaAtual === "login" ? "Não tem conta? Cadastre-se" : "Já tem conta? Faça login"}</button></div>
      </form>
    </div>
  );

  if (!salaAtual) return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={90} />
      <p style={{ fontSize: "14px", opacity: 0.8, margin: "16px 0" }}>Olá, {usuario.user_metadata.nome || usuario.email}</p>
      
      <div style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <button onClick={criarSalaEAbrir} style={{ padding: "16px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer", boxShadow: "0 4px 12px rgba(16, 185, 129, 0.4)" }}>
          🤖 Jogar contra o Poker Web
        </button>

        <div style={{ textAlign: "center", opacity: 0.5, fontSize: "12px", margin: "8px 0" }}>OU</div>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <input type="text" placeholder="Código da Sala" value={codigoInput} onChange={(e) => setCodigoInput(e.target.value.toUpperCase())} maxLength={6} style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "16px", textAlign: "center", letterSpacing: "2px" }} />
          <button onClick={entrarNaSala} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>Entrar em uma Mesa</button>
        </div>
      </div>
      <button onClick={sair} style={{ marginTop: "24px", background: "none", border: "none", color: "#ef4444", fontSize: "14px", textDecoration: "underline" }}>Sair da conta</button>
      {mensagem && <p style={{ marginTop: "16px", color: "#fcd34d", fontSize: "14px" }}>{mensagem}</p>}
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "400px", background: "#14532d", border: "6px solid #78350f", borderRadius: "50px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", boxShadow: "0 16px 40px rgba(0,0,0,0.45)", position: "relative", minHeight: "520px" }}>
        
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px", zIndex: 10 }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {salaAtual?.codigo} ({modoJogo === "bot" ? "Solo" : "Multi"})</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: saldo > 0 ? "#10b981" : "#ef4444" }}>Saldo: ${saldo}</div>
        </div>

        <div style={{ fontSize: "14px", fontWeight: "bold", color: "#fcd34d", zIndex: 10 }}>Pote: ${pote}</div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", marginTop: "10px", zIndex: 5 }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>{modoJogo === "bot" ? "🤖 Bot Central" : "👤 Oponente"} {botPensando && "🤔"}</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoOponente?.map((carta, index) => <Carta key={`${index}-${revelarOponente}`} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} inicialVirada={revelarOponente} bloqueada={true} />)}
          </div>
        </div>

        <div style={{ position: "relative", width: "100%", display: "flex", justifyContent: "center", alignItems: "center", margin: "20px 0" }}>
          <div style={{ position: "absolute", left: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {jogadoresNaSala.find(j => j.assento === 2)?.nome || "Livre"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", background: "rgba(0,0,0,0.15)", padding: "6px", borderRadius: "10px" }}>
            <div style={{ fontSize: "10px", opacity: 0.7 }}>Mesa</div>
            <div style={{ display: "flex", gap: "2px" }}>
              {mesa?.map((carta, index) => { if (index >= cartasNaMesa) return null; return <Carta key={index} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} inicialVirada={true} bloqueada={true} pequena={true} />; })}
              {cartasNaMesa === 0 && <div style={{ height: "50px", width: "100px", display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.4, fontSize: "9px" }}>Aguardando...</div>}
            </div>
          </div>

          <div style={{ position: "absolute", right: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {jogadoresNaSala.find(j => j.assento === 3)?.nome || "Livre"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "8px", color: "#93c5fd" }}>★</div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", marginTop: "10px", zIndex: 5 }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoJogador?.map((carta, index) => <Carta key={index} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} inicialVirada={true} bloqueada={true} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você ({usuario.user_metadata.nome})</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", width: "100%", marginTop: "auto" }}>
          
          <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "center", width: "100%" }}>
            <button onClick={apostarMoeda} disabled={turno !== "jogador" || fimDeJogo || saldo < 10} style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#f59e0b", border: "2px dashed #fef3c7", color: "#111827", fontSize: "9px", fontWeight: "bold", display: "flex", alignItems: "center", justifyContent: "center", cursor: (turno === "jogador" && !fimDeJogo && saldo >= 10) ? "pointer" : "default", opacity: (turno === "jogador" && !fimDeJogo && saldo >= 10) ? 1 : 0.5 }}>+$10</button>
            <div style={{ fontSize: "12px", color: "#fcd34d", height: "28px", fontWeight: "bold", textAlign: "center", lineHeight: "1.2", flex: 1, maxWidth: "280px" }}>{msgJogo}</div>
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
               <button onClick={() => { atualizarEstado({ saldo: 100 }); setMensagem("Saldo recarregado!"); }} style={{ padding: "8px 12px", borderRadius: "999px", border: "none", background: "#f59e0b", color: "#111827", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>Recarregar</button>
            ) : (
               <button onClick={iniciarNovaMao} disabled={!fimDeJogo} style={{ padding: "8px 12px", borderRadius: "999px", border: "none", background: fimDeJogo ? "#10b981" : "#4b5563", color: "#ffffff", fontWeight: "bold", fontSize: "12px", cursor: fimDeJogo ? "pointer" : "default", opacity: fimDeJogo ? 1 : 0.6 }}>Nova Mão</button>
            )}
            <button onClick={() => { setSalaAtual(null); setModoJogo("lobby"); setMensagem(""); }} style={{ padding: "8px 12px", borderRadius: "999px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>Sair</button>
          </div>
        </div>
      </div>
    </div>
  );
}
