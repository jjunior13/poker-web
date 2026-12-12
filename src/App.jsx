import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";

// --- LOGO NATIVA (Dentro do próprio arquivo) ---
function LogoNativa({ size = 120 }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "8px" }}>
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#10b981" /><stop offset="100%" stopColor="#047857" /></linearGradient>
          <linearGradient id="grad2" x1="100%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stopColor="#fcd34d" /><stop offset="100%" stopColor="#f59e0b" /></linearGradient>
        </defs>
        <circle cx="50" cy="50" r="46" stroke="url(#grad1)" strokeWidth="4" fill="#111827" />
        <path d="M50 15 C50 15, 25 40, 25 55 C25 65, 32 75, 50 85 C68 75, 75 65, 75 55 C75 40, 50 15, 50 15 Z" fill="url(#grad1)" />
        <path d="M50 20 L50 80" stroke="#111827" strokeWidth="2" strokeDasharray="4 4" />
        <rect x="45" y="65" width="10" height="12" rx="2" fill="#111827" />
        <circle cx="28" cy="30" r="3" fill="url(#grad2)" />
        <circle cx="72" cy="30" r="3" fill="url(#grad2)" />
      </svg>
      <div style={{ textAlign: "center", lineHeight: "1" }}>
        <h1 style={{ margin: 0, fontSize: size * 0.22 + "px", fontWeight: "900", letterSpacing: "2px", background: "linear-gradient(to right, #10b981, #fcd34d)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", fontFamily: "'Arial Black', sans-serif" }}>POKER WEB</h1>
        <p style={{ margin: "2px 0 0 0", fontSize: size * 0.08 + "px", color: "#9ca3af", letterSpacing: "4px", textTransform: "uppercase" }}>Texas Hold'em</p>
      </div>
    </div>
  );
}

// --- CARTA NATIVA (À Prova de Falhas) ---
function CartaNativa({ valor, naipe, cor, pequena = false }) {
  if (!valor || !naipe) return null;
  const corFinal = cor === "vermelho" ? "#dc2626" : "#111827";
  const largura = pequena ? "46px" : "60px";
  const altura = pequena ? "66px" : "84px";
  return (
    <div style={{ width: largura, height: altura, background: "#fff", borderRadius: "8px", border: "2px solid #e5e7eb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: corFinal, fontWeight: "bold", boxShadow: "0 4px 8px rgba(0,0,0,0.3)" }}>
      <span style={{ fontSize: pequena ? "16px" : "20px" }}>{valor}</span>
      <span style={{ fontSize: pequena ? "18px" : "24px" }}>{naipe}</span>
    </div>
  );
}

const valoresOrdem = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14 };

// --- SONS ---
let audioCtx = null;
function getAudioContext() { if (!audioCtx) { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } if (audioCtx.state === 'suspended') { audioCtx.resume(); } return audioCtx; }
function somCarta() { try { const ctx = getAudioContext(); const b = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.1)); const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3000; s.connect(f); f.connect(ctx.destination); s.start(); } catch (e) {} }
function somAposta() { try { const ctx = getAudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(1200, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.1); g.gain.setValueAtTime(0.4, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1); o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.1); } catch (e) {} }

// --- LÓGICA DE POKER ---
function obterValoresOrdenados(cartas) { const contagem = {}; cartas.forEach(c => contagem[valoresOrdem[c.valor]] = (contagem[valoresOrdem[c.valor]] || 0) + 1); return Object.keys(contagem).map(Number).sort((a, b) => { if (contagem[b] !== contagem[a]) return contagem[b] - contagem[a]; return b - a; }); }
function forcaDaMao(cartas) { const maxRepeticao = Math.max(...Object.values(cartas.reduce((acc, c) => { acc[c.valor] = (acc[c.valor] || 0) + 1; return acc; }, {}))); if (maxRepeticao === 4) return 8; if (maxRepeticao === 3) return 5; if (maxRepeticao === 2) return 3; if (Math.max(...cartas.map(c => valoresOrdem[c.valor])) >= 10) return 2; return 1; }
function criarBaralho() { const naipes = [{ simbolo: "♠", cor: "preto" }, { simbolo: "♥", cor: "vermelho" }, { simbolo: "♦", cor: "vermelho" }, { simbolo: "♣", cor: "preto" }]; const valores = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]; let baralho = []; for (let naipe of naipes) { for (let valor of valores) { baralho.push({ valor, naipe: naipe.simbolo, cor: naipe.cor }); } } return baralho.sort(() => Math.random() - 0.5); }
function avaliarMao(cartas) {
  const valores = cartas.map(c => valoresOrdem[c.valor]).sort((a, b) => b - a);
  const contagem = {}; valores.forEach(v => contagem[v] = (contagem[v] || 0) + 1);
  const isFlush = cartas.every(c => c.naipe === cartas[0].naipe);
  const valoresUnicos = [...new Set(valores)]; let isStraight = false;
  if (valoresUnicos.length >= 5) { for (let i = 0; i <= valoresUnicos.length - 5; i++) { if (valoresUnicos[i] - valoresUnicos[i + 4] === 4) { isStraight = true; break; } } if (!isStraight && valoresUnicos.includes(14) && valoresUnicos.includes(2) && valoresUnicos.includes(3) && valoresUnicos.includes(4) && valoresUnicos.includes(5)) isStraight = true; }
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
  const [erro, setErro] = useState(null);

  const [jogadorId, setJogadorId] = useState(null);
  const [salaAtual, setSalaAtual] = useState(null);
  const [jogadoresNaSala, setJogadoresNaSala] = useState([]);
  const [modoJogo, setModoJogo] = useState("lobby"); 

  const [jogo, setJogo] = useState({
    saldo: 100, apostaRodada: 0, maoJogador: [], maoOponente: [], mesa: [], cartasNaMesa: 0, pote: 0, mensagem: "Carregando...", revelarOponente: false, turno: "jogador", apostaAtual: 0, fimDeJogo: true
  });
  const [botPensando, setBotPensando] = useState(false);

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
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 100 }]).select().single();
        if (novo) { setJogadorId(novo.id); setJogo(prev => ({...prev, saldo: 100})); }
      } else { setJogadorId(data.id); }
      setCarregando(false);
    } catch (e) { setErro("Erro ao conectar com o banco de dados."); setCarregando(false); }
  }

  async function fazerLogin(e) {
    e.preventDefault(); setMensagem("");
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) setMensagem("Erro: " + error.message);
  }
  async function fazerCadastro(e) {
    e.preventDefault(); setMensagem("");
    const { error } = await supabase.auth.signUp({ email, password: senha, options: { data: { nome: nome } } });
    if (error) setMensagem("Erro: " + error.message);
    else setMensagem("Sucesso! Verifique seu e-mail.");
  }
  async function sair() { await supabase.auth.signOut(); setUsuario(null); setJogadorId(null); setSalaAtual(null); setModoJogo("lobby"); }

  async function criarSalaEAbrir() {
    setMensagem("Abrindo mesa...");
    try {
      const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
      
      // 1. Tenta criar a sala no banco (se falhar, ignora e joga local)
      const { data: salaData } = await supabase.from('salas').insert([{ codigo }]).select().single();
      
      const idSala = salaData ? salaData.id : "local";
      const codigoSala = salaData ? salaData.codigo : "LOCAL";

      // 2. Coloca o jogador na sala
      if (salaData) {
        await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: 1 }]);
      }

      // 3. Distribui as cartas IMEDIATAMENTE (independente do banco)
      const novoBaralho = criarBaralho();
      setJogo(prev => ({
        ...prev,
        saldo: prev.saldo > 0 ? prev.saldo : 100,
        maoJogador: [novoBaralho[0], novoBaralho[1]], 
        maoOponente: [novoBaralho[2], novoBaralho[3]], 
        mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]],
        cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop: O que você vai fazer?"
      }));
      
      // 4. Muda para a tela da mesa
      setSalaAtual({ id: idSala, codigo: codigoSala });
      setModoJogo("bot");
      setMensagem("");
      setTimeout(somCarta, 100);
    } catch (err) {
      setErro("Erro ao abrir mesa: " + err.message);
    }
  }

  async function entrarNaSala() {
    if (!jogadorId) { setMensagem("Aguarde um instante, sincronizando conta..."); return; }
    setMensagem("Entrando...");
    const { data: salaData } = await supabase.from('salas').select('*').eq('codigo', codigoInput.toUpperCase()).single();
    if (!salaData) { setMensagem("Sala não encontrada."); return; }
    
    const { data: jogadoresAtuais } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaData.id);
    if (jogadoresAtuais.length >= 3) { setMensagem("Sala cheia."); return; }
    
    let assento = 2; if (jogadoresAtuais.some(j => j.assento === 2)) assento = 3;
    await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento }]);
    
    const novoBaralho = criarBaralho();
    setJogo(prev => ({ ...prev, maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]], cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop!" }));
    
    setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
    setModoJogo("multiplayer"); 
    setMensagem("");
    setTimeout(somCarta, 100);
  }

  useEffect(() => {
    if (!salaAtual || salaAtual.id === "local") return;
    async function carregarJogadores() {
      const { data } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaAtual.id);
      if (data) { setJogadoresNaSala(data); if (data.length > 1 && modoJogo === "bot") setModoJogo("multiplayer"); }
    }
    carregarJogadores();
    const sub = supabase.channel('sala_' + salaAtual.id).on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_sala', filter: `sala_id=eq.${salaAtual.id}` }, () => carregarJogadores()).subscribe();
    return () => { supabase.removeChannel(sub); };
  }, [salaAtual, modoJogo]);

  async function salvarSaldoNoBanco(novoSaldo) { if (jogadorId) await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId); }
  const atualizarJogo = (novosDados) => { setJogo(prev => { const novo = { ...prev, ...novosDados }; if (novosDados.saldo !== undefined && novosDados.saldo !== prev.saldo) salvarSaldoNoBanco(novosDados.saldo); return novo; }); };

  function iniciarNovaMao() {
    const novoBaralho = criarBaralho();
    atualizarJogo({ maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]], cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, mensagem: "Pré-Flop: O que você vai fazer?" });
    setTimeout(somCarta, 100);
  }

  function finalizarRodada(jogadorGanhou, textoMotivo) {
    atualizarJogo({ fimDeJogo: true, revelarOponente: true });
    setTimeout(somCarta, 100);
    if (jogadorGanhou) atualizarJogo({ saldo: jogo.saldo + jogo.pote, mensagem: `${textoMotivo} Você ganhou $${jogo.pote}!` });
    else {
      if (jogo.saldo <= jogo.apostaAtual) atualizarJogo({ saldo: 0, mensagem: `${textoMotivo} Você perdeu tudo!` });
      else atualizarJogo({ mensagem: `${textoMotivo} Você perdeu $${jogo.apostaRodada}.` });
    }
  }

  function avancarFase() {
    if (jogo.cartasNaMesa === 0) { atualizarJogo({ cartasNaMesa: 3, mensagem: "Flop!" }); setTimeout(somCarta, 100); }
    else if (jogo.cartasNaMesa === 3) { atualizarJogo({ cartasNaMesa: 4, mensagem: "Turn!" }); setTimeout(somCarta, 100); }
    else if (jogo.cartasNaMesa === 4) { atualizarJogo({ cartasNaMesa: 5, mensagem: "River! Showdown!" }); setTimeout(somCarta, 100); }
    else if (jogo.cartasNaMesa === 5) {
      const resJ = avaliarMao([...jogo.maoJogador, ...jogo.mesa]); const resO = avaliarMao([...jogo.maoOponente, ...jogo.mesa]);
      let jGanhou = false; let oGanhou = false;
      if (resJ.forca > resO.forca) jGanhou = true; else if (resO.forca > resJ.forca) oGanhou = true;
      else { for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) { const vJ = resJ.desempate[i] || 0; const vO = resO.desempate[i] || 0; if (vJ > vO) { jGanhou = true; break; } if (vO > vJ) { oGanhou = true; break; } } }
      if (jGanhou) finalizarRodada(true, `🏆 Você ganhou com ${resJ.nome}!`);
      else if (oGanhou) finalizarRodada(false, `❌ Oponente ganhou com ${resO.nome}.`);
      else finalizarRodada(true, `🤝 Empate!`);
      return;
    }
    if (jogo.cartasNaMesa < 5) atualizarJogo({ turno: "jogador", apostaAtual: 0 });
  }

  function jogadaDoBot() {
    setBotPensando(true);
    setTimeout(() => {
      setBotPensando(false);
      const forca = forcaDaMao([...jogo.maoOponente, ...jogo.mesa.slice(0, jogo.cartasNaMesa)]);
      if (forca >= 3) { atualizarJogo({ pote: jogo.pote + 30, mensagem: "🤖 Bot: 'Aumento!'", apostaAtual: 30, turno: "jogador" }); somAposta(); }
      else if (forca === 2 || Math.random() > 0.4) { atualizarJogo({ mensagem: "🤖 Bot: 'Mesa'." }); avancarFase(); }
      else { finalizarRodada(true, "🤖 Bot desistiu."); atualizarJogo({ turno: "fim" }); }
    }, 1200);
  }

  function apostarMoeda() { if (jogo.turno !== "jogador" || jogo.saldo < 10 || jogo.fimDeJogo) return; atualizarJogo({ saldo: jogo.saldo - 10, apostaRodada: jogo.apostaRodada + 10, pote: jogo.pote + 10 }); somAposta(); }
  function raise() { if (jogo.turno !== "jogador" || jogo.saldo < 50 || jogo.fimDeJogo) return; atualizarJogo({ saldo: jogo.saldo - 50, apostaRodada: jogo.apostaRodada + 50, pote: jogo.pote + 50, apostaAtual: 50, mensagem: "Você aumentou! Vez do bot.", turno: "bot" }); somAposta(); if(modoJogo === "bot") jogadaDoBot(); }
  function allIn() { if (jogo.turno !== "jogador" || jogo.fimDeJogo) return; const v = jogo.saldo; atualizarJogo({ saldo: 0, apostaRodada: jogo.apostaRodada + v, pote: jogo.pote + v, apostaAtual: 0, mensagem: "🔥 ALL-IN!" }); somAposta(); atualizarJogo({ cartasNaMesa: 5 }); setTimeout(avancarFase, 1000); }
  function pagar() {
    if (jogo.turno !== "jogador" || jogo.fimDeJogo) return;
    if (jogo.apostaAtual > 0) { atualizarJogo({ saldo: jogo.saldo - jogo.apostaAtual, apostaRodada: jogo.apostaRodada + jogo.apostaAtual, pote: jogo.pote + jogo.apostaAtual, apostaAtual: 0, mensagem: "Você pagou." }); somAposta(); avancarFase(); }
    else { atualizarJogo({ mensagem: "Check.", turno: "bot" }); setTimeout(() => { if(modoJogo === "bot") jogadaDoBot(); }, 100); }
  }
  function fold() { if (jogo.fimDeJogo) return; finalizarRodada(false, "Você desistiu."); atualizarJogo({ turno: "fim" }); }

  if (erro) return <div style={{ minHeight: "100vh", background: "#111827", color: "#ef4444", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "20px", textAlign: "center", gap: "16px" }}><h2>Ocorreu um erro</h2><p>{erro}</p><button onClick={() => window.location.reload()} style={{ padding: "10px 20px", background: "#ef4444", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer" }}>Recarregar</button></div>;
  if (carregando) return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Carregando...</div>;

  if (!usuario) return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <LogoNativa size={120} />
      <p style={{ fontSize: "14px", opacity: 0.7, margin: "16px 0" }}>{telaAtual === "login" ? "Bem-vindo de volta!" : "Crie sua conta gratuita"}</p>
      <form onSubmit={telaAtual === "login" ? fazerLogin : fazerCadastro} style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "12px" }}>
        {telaAtual === "cadastro" && <input type="text" placeholder="Seu Nome" value={nome} onChange={e => setNome(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff" }} />}
        <input type="email" placeholder="Seu E-mail" value={email} onChange={e => setEmail(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff" }} />
        <input type="password" placeholder="Sua Senha" value={senha} onChange={e => setSenha(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff" }} />
        <button type="submit" style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#10b981", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>{telaAtual === "login" ? "Entrar" : "Cadastrar"}</button>
        {mensagem && <p style={{ fontSize: "12px", color: "#fcd34d", textAlign: "center" }}>{mensagem}</p>}
        <button type="button" onClick={() => { setTelaAtual(telaAtual === "login" ? "cadastro" : "login"); setMensagem(""); }} style={{ background: "none", border: "none", color: "#9ca3af", fontSize: "12px", textDecoration: "underline", marginTop: "8px" }}>{telaAtual === "login" ? "Cadastre-se" : "Fazer login"}</button>
      </form>
    </div>
  );

  if (!salaAtual) return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <LogoNativa size={90} />
      <p style={{ fontSize: "14px", opacity: 0.8, margin: "16px 0" }}>Olá, {usuario.user_metadata?.nome || usuario.email}</p>
      <div style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <button onClick={criarSalaEAbrir} style={{ padding: "16px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>🤖 Jogar contra o Poker Web</button>
        <div style={{ textAlign: "center", opacity: 0.5, fontSize: "12px" }}>OU</div>
        <input type="text" placeholder="Código da Sala" value={codigoInput} onChange={(e) => setCodigoInput(e.target.value.toUpperCase())} maxLength={6} style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", textAlign: "center", letterSpacing: "2px" }} />
        <button onClick={entrarNaSala} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>Entrar em uma Mesa</button>
      </div>
      <button onClick={sair} style={{ marginTop: "24px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
      {mensagem && <p style={{ marginTop: "16px", color: "#fcd34d", fontSize: "14px" }}>{mensagem}</p>}
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "400px", background: "#14532d", border: "6px solid #78350f", borderRadius: "50px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "520px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px", zIndex: 10 }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {salaAtual?.codigo} ({modoJogo === "bot" ? "Solo" : "Multi"})</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: jogo.saldo > 0 ? "#10b981" : "#ef4444" }}>Saldo: ${jogo.saldo}</div>
        </div>
        <div style={{ fontSize: "14px", fontWeight: "bold", color: "#fcd34d", zIndex: 10 }}>Pote: ${jogo.pote}</div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", marginTop: "10px" }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>{modoJogo === "bot" ? "🤖 Bot Central" : "👤 Oponente"} {botPensando && "🤔"}</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {jogo.maoOponente?.map((carta, index) => <CartaNativa key={`${index}-${jogo.revelarOponente}`} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} />)}
          </div>
        </div>

        <div style={{ position: "relative", width: "100%", display: "flex", justifyContent: "center", alignItems: "center", margin: "20px 0" }}>
          <div style={{ position: "absolute", left: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {jogadoresNaSala.find(j => j.assento === 2)?.nome || "Livre"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd" }}></div>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd" }}></div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", background: "rgba(0,0,0,0.15)", padding: "6px", borderRadius: "10px" }}>
            <div style={{ fontSize: "10px", opacity: 0.7 }}>Mesa</div>
            <div style={{ display: "flex", gap: "2px" }}>
              {jogo.mesa?.map((carta, index) => { if (index >= jogo.cartasNaMesa) return null; return <CartaNativa key={index} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} pequena={true} />; })}
              {jogo.cartasNaMesa === 0 && <div style={{ height: "50px", width: "100px", display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.4, fontSize: "9px" }}>Aguardando...</div>}
            </div>
          </div>
          <div style={{ position: "absolute", right: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {jogadoresNaSala.find(j => j.assento === 3)?.nome || "Livre"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd" }}></div>
              <div style={{ width: "20px", height: "28px", background: "#1e3a8a", borderRadius: "3px", border: "1px solid #93c5fd" }}></div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {jogo.maoJogador?.map((carta, index) => <CartaNativa key={index} valor={carta.valor} naipe={carta.naipe} cor={carta.cor} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você ({usuario.user_metadata?.nome})</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", width: "100%", marginTop: "auto" }}>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "center", width: "100%" }}>
            <button onClick={apostarMoeda} disabled={jogo.turno !== "jogador" || jogo.fimDeJogo || jogo.saldo < 10} style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#f59e0b", border: "2px dashed #fef3c7", color: "#111827", fontSize: "9px", fontWeight: "bold" }}>+$10</button>
            <div style={{ fontSize: "12px", color: "#fcd34d", height: "28px", fontWeight: "bold", textAlign: "center", lineHeight: "1.2", flex: 1, maxWidth: "280px" }}>{jogo.mensagem}</div>
          </div>

          <div style={{ display: "flex", gap: "4px", justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={fold} disabled={jogo.turno !== "jogador" || jogo.fimDeJogo} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #ef4444", background: "transparent", color: jogo.turno === "jogador" ? "#ef4444" : "#555", fontWeight: "bold", fontSize: "10px" }}>Fold</button>
            {jogo.saldo >= jogo.apostaAtual ? (
              <button onClick={pagar} disabled={jogo.turno !== "jogador" || jogo.fimDeJogo} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #9ca3af", background: jogo.apostaAtual > 0 ? "#9ca3af" : "transparent", color: jogo.apostaAtual > 0 ? "#111827" : (jogo.turno === "jogador" ? "#9ca3af" : "#555"), fontWeight: "bold", fontSize: "10px" }}>{jogo.apostaAtual > 0 ? `Pagar $${jogo.apostaAtual}` : "Check"}</button>
            ) : (
              <button onClick={allIn} disabled={jogo.turno !== "jogador" || jogo.fimDeJogo} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #f97316", background: "#f97316", color: "#111827", fontWeight: "bold", fontSize: "10px" }}>🔥 All-In (${jogo.saldo})</button>
            )}
            <button onClick={raise} disabled={jogo.turno !== "jogador" || jogo.fimDeJogo || jogo.saldo < 50} style={{ padding: "6px 10px", borderRadius: "999px", border: "1px solid #3b82f6", background: "transparent", color: jogo.turno === "jogador" && jogo.saldo >= 50 ? "#3b82f6" : "#555", fontWeight: "bold", fontSize: "10px" }}>Raise $50</button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "2px" }}>
            {jogo.saldo <= 0 ? (
               <button onClick={() => { atualizarJogo({ saldo: 100 }); setMensagem("Saldo recarregado!"); }} style={{ padding: "8px 12px", borderRadius: "999px", border: "none", background: "#f59e0b", color: "#111827", fontWeight: "bold", fontSize: "12px" }}>Recarregar</button>
            ) : (
               <button onClick={iniciarNovaMao} disabled={!jogo.fimDeJogo} style={{ padding: "8px 12px", borderRadius: "999px", border: "none", background: jogo.fimDeJogo ? "#10b981" : "#4b5563", color: "#ffffff", fontWeight: "bold", fontSize: "12px", opacity: jogo.fimDeJogo ? 1 : 0.6 }}>Nova Mão</button>
            )}
            <button onClick={() => { setSalaAtual(null); setModoJogo("lobby"); }} style={{ padding: "8px 12px", borderRadius: "999px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", fontSize: "12px" }}>Sair</button>
          </div>
        </div>
      </div>
    </div>
  );
}
