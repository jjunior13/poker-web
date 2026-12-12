import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import Carta from "./Carta";
import { criarBaralho, forcaDaMao, avaliarMao } from "./poker";

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [jogadorId, setJogadorId] = useState(null);
  const [telaLogin, setTelaLogin] = useState("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [msgAuth, setMsgAuth] = useState("");
  const [tela, setTela] = useState("loading");
  const [sala, setSala] = useState(null);
  const [codigoInput, setCodigoInput] = useState("");

  const [jogo, setJogo] = useState({
    saldo: 100, maoJogador: [], maoOponente: [], mesa: [], cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", fimDeJogo: true, revelarOponente: false, msg: ""
  });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setTela("auth"); }
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setUsuario(null); setTela("auth"); }
    });
    return () => authListener.subscription.unsubscribe();
  }, []);

  async function buscarJogador(authUser) {
    try {
      let { data, error } = await supabase.from('jogadores').select('id, saldo').eq('auth_id', authUser.id).single();
      if (error && error.code !== 'PGRST116') throw error; 

      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo, error: errInsert } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 100 }]).select().single();
        if (errInsert) throw errInsert;
        if (novo) { setJogadorId(novo.id); setJogo(prev => ({ ...prev, saldo: 100 })); }
      } else {
        setJogadorId(data.id);
        setJogo(prev => ({ ...prev, saldo: data.saldo }));
      }
      setTela("lobby");
    } catch (e) {
      setJogo(prev => ({ ...prev, saldo: 100 }));
      setTela("lobby");
    }
  }

  async function logar(e) {
    e.preventDefault(); setMsgAuth("");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) setMsgAuth("Erro: " + error.message);
    } catch (err) { setMsgAuth("Erro de conexão."); }
  }

  async function cadastrar(e) {
    e.preventDefault(); setMsgAuth("");
    try {
      const { error } = await supabase.auth.signUp({ email, password: senha, options: { data: { nome } } });
      if (error) setMsgAuth("Erro: " + error.message);
      else setMsgAuth("Sucesso! Verifique seu e-mail.");
    } catch (err) { setMsgAuth("Erro de conexão."); }
  }

  async function deslogar() {
    await supabase.auth.signOut();
    setUsuario(null); setJogadorId(null); setTela("auth"); setSala(null);
  }

  function iniciarRodada() {
    const novoBaralho = criarBaralho();
    setJogo(prev => ({
      ...prev,
      maoJogador: [novoBaralho[0], novoBaralho[1]], maoOponente: [novoBaralho[2], novoBaralho[3]], mesa: [novoBaralho[4], novoBaralho[5], novoBaralho[6], novoBaralho[7], novoBaralho[8]],
      cartasNaMesa: 0, pote: 0, apostaRodada: 0, apostaAtual: 0, turno: "jogador", revelarOponente: false, fimDeJogo: false, msg: "Pré-Flop: O que você vai fazer?"
    }));
  }

  function jogarContraBot() {
    setSala({ codigo: "MODO SOLO", modo: "bot" });
    setTela("mesa");
    iniciarRodada();
  }

  function avancarFase() {
    if (jogo.cartasNaMesa === 0) { setJogo(prev => ({ ...prev, cartasNaMesa: 3, msg: "Flop!" })); }
    else if (jogo.cartasNaMesa === 3) { setJogo(prev => ({ ...prev, cartasNaMesa: 4, msg: "Turn!" })); }
    else if (jogo.cartasNaMesa === 4) { setJogo(prev => ({ ...prev, cartasNaMesa: 5, msg: "River! Showdown!" })); }
    else if (jogo.cartasNaMesa === 5) {
      const resJ = avaliarMao([...jogo.maoJogador, ...jogo.mesa]);
      const resO = avaliarMao([...jogo.maoOponente, ...jogo.mesa]);
      let jGanhou = false; let oGanhou = false;
      if (resJ.forca > resO.forca) jGanhou = true; else if (resO.forca > resJ.forca) oGanhou = true;
      else { for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) { const vJ = resJ.desempate[i] || 0; const vO = resO.desempate[i] || 0; if (vJ > vO) { jGanhou = true; break; } if (vO > vJ) { oGanhou = true; break; } } }
      
      let novaMsg = "";
      let novoSaldo = jogo.saldo;
      if (jGanhou) { novaMsg = `🏆 Você ganhou com ${resJ.nome}! (+$${jogo.pote})`; novoSaldo += jogo.pote; }
      else if (oGanhou) { novaMsg = `❌ Oponente ganhou com ${resO.nome}. (-$${jogo.apostaRodada})`; }
      else { novaMsg = `🤝 Empate!`; }
      
      setJogo(prev => ({ ...prev, fimDeJogo: true, revelarOponente: true, saldo: novoSaldo, msg: novaMsg }));
      if (jogadorId) supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId);
      return;
    }
    if (jogo.cartasNaMesa < 5) setJogo(prev => ({ ...prev, turno: "jogador", apostaAtual: 0 }));
  }

  function botJogar() {
    setTimeout(() => {
      try {
        const forca = forcaDaMao([...jogo.maoOponente, ...jogo.mesa.slice(0, jogo.cartasNaMesa)]);
        if (forca >= 3) { setJogo(prev => ({ ...prev, pote: prev.pote + 30, msg: "🤖 Bot: 'Aumento!'", apostaAtual: 30, turno: "jogador" })); }
        else if (forca === 2 || Math.random() > 0.4) { avancarFase(); }
        else { setJogo(prev => ({ ...prev, fimDeJogo: true, revelarOponente: true, saldo: prev.saldo + prev.pote, msg: "🤖 Bot desistiu! Você ganhou o pote." })); }
      } catch(e) { console.error(e); }
    }, 1200);
  }

  function pagarOuCheck() {
    if (jogo.apostaAtual > 0) {
      setJogo(prev => ({ ...prev, saldo: prev.saldo - prev.apostaAtual, apostaRodada: prev.apostaRodada + prev.apostaAtual, pote: prev.pote + prev.apostaAtual, apostaAtual: 0, msg: "Você pagou." }));
      avancarFase();
    } else {
      setJogo(prev => ({ ...prev, msg: "Check.", turno: "bot" }));
      if (sala?.modo === "bot") botJogar();
    }
  }

  function desistir() {
    setJogo(prev => ({ ...prev, fimDeJogo: true, revelarOponente: true, msg: "Você desistiu (Fold)." }));
  }

  if (tela === "loading") return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Carregando...</div>;

  if (tela === "auth" || !usuario) return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={100} />
      <form onSubmit={telaLogin === "login" ? logar : cadastrar} style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "300px", display: "flex", flexDirection: "column", gap: "12px", marginTop: "20px" }}>
        {telaLogin === "cadastro" && <input type="text" placeholder="Seu Nome" value={nome} onChange={e => setNome(e.target.value)} required style={{ padding: "10px", borderRadius: "8px", border: "none" }} />}
        <input type="email" placeholder="E-mail" value={email} onChange={e => setEmail(e.target.value)} required style={{ padding: "10px", borderRadius: "8px", border: "none" }} />
        <input type="password" placeholder="Senha" value={senha} onChange={e => setSenha(e.target.value)} required style={{ padding: "10px", borderRadius: "8px", border: "none" }} />
        <button type="submit" style={{ padding: "12px", borderRadius: "8px", background: "#10b981", color: "#fff", fontWeight: "bold", border: "none" }}>{telaLogin === "login" ? "Entrar" : "Cadastrar"}</button>
        {msgAuth && <p style={{ fontSize: "12px", color: "#fcd34d", textAlign: "center" }}>{msgAuth}</p>}
        <button type="button" onClick={() => setTelaLogin(telaLogin === "login" ? "cadastro" : "login")} style={{ background: "none", border: "none", color: "#9ca3af", fontSize: "12px", textDecoration: "underline", cursor: "pointer" }}>{telaLogin === "login" ? "Não tem conta? Cadastre-se" : "Já tem conta? Faça login"}</button>
      </form>
    </div>
  );

  if (tela === "lobby") return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={80} />
      <p style={{ margin: "16px 0", fontSize: "14px", opacity: 0.8 }}>Olá, {usuario.user_metadata?.nome || usuario.email}</p>
      
      <div style={{ background: "#1f2937", padding: "20px", borderRadius: "12px", width: "100%", maxWidth: "300px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <button onClick={jogarContraBot} style={{ padding: "14px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>🤖 Jogar contra o Poker Web</button>
        <div style={{ textAlign: "center", fontSize: "12px", opacity: 0.5 }}>OU</div>
        <input type="text" placeholder="Código da Sala" value={codigoInput} onChange={e => setCodigoInput(e.target.value.toUpperCase())} maxLength={6} style={{ padding: "10px", borderRadius: "8px", border: "none", textAlign: "center", letterSpacing: "2px", textTransform: "uppercase" }} />
        <button onClick={async () => {
          if(!codigoInput) return;
          const { data } = await supabase.from('salas').select('*').eq('codigo', codigoInput.toUpperCase()).single();
          if(!data) { alert("Sala não encontrada."); return; }
          setSala({ codigo: data.codigo, modo: "multiplayer" });
          setTela("mesa");
          iniciarRodada();
        }} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold" }}>Entrar em Mesa</button>
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline", cursor: "pointer" }}>Sair da conta</button>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
        
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {sala?.codigo}</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: jogo.saldo > 0 ? "#10b981" : "#ef4444" }}>Saldo: ${jogo.saldo}</div>
        </div>
        <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${jogo.pote}</div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>{sala?.modo === "bot" ? "🤖 Bot" : "👤 Oponente"}</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {jogo.maoOponente?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={jogo.revelarOponente} />)}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
          <div style={{ fontSize: "10px", opacity: 0.7 }}>MESA</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {jogo.mesa?.map((c, i) => { if (i >= jogo.cartasNaMesa) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena={true} virada={true} />; })}
            {jogo.cartasNaMesa === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {jogo.maoJogador?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
          <div style={{ fontSize: "13px", color: "#fcd34d", fontWeight: "bold", textAlign: "center", minHeight: "36px" }}>{jogo.msg}</div>
          
          {/* BOTOES DE AÇÃO MAIORES */}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
            <button onClick={desistir} disabled={jogo.fimDeJogo} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontSize: "13px", fontWeight: "bold", opacity: jogo.fimDeJogo ? 0.5 : 1 }}>Fold</button>
            <button onClick={pagarOuCheck} disabled={jogo.fimDeJogo} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontSize: "13px", fontWeight: "bold", opacity: jogo.fimDeJogo ? 0.5 : 1 }}>{jogo.apostaAtual > 0 ? `Pagar $${jogo.apostaAtual}` : "Check"}</button>
            <button onClick={() => { setJogo(prev => ({ ...prev, saldo: prev.saldo - 10, pote: prev.pote + 10 })); }} disabled={jogo.fimDeJogo || jogo.saldo < 10} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontSize: "13px", fontWeight: "bold", opacity: jogo.fimDeJogo ? 0.5 : 1 }}>+$10</button>
          </div>

          {/* BOTAO DE NOVA MÃO (Aparece quando a rodada termina) */}
          <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
            {jogo.fimDeJogo ? (
              <button onClick={iniciarRodada} style={{ padding: "12px 24px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold", fontSize: "14px", cursor: "pointer" }}>Nova Mão</button>
            ) : null}
            <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "12px 24px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "14px", cursor: "pointer" }}>Sair da Mesa</button>
          </div>
        </div>
      </div>
    </div>
  );
}
