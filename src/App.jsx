import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import Carta from "./Carta";
import { criarBaralho, avaliarMao, somCarta, somFicha, somVitoria } from "./poker";

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [jogadorId, setJogadorId] = useState(null);
  const [telaLogin, setTelaLogin] = useState("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [msgAuth, setMsgAuth] = useState("");
  
  const [tela, setTela] = useState("loading");
  const [saldoAtual, setSaldoAtual] = useState(0);

  // Estados do Jogo
  const [sala, setSala] = useState(null);
  const [maoJogador, setMaoJogador] = useState([]);
  const [maoBot, setMaoBot] = useState([]);
  const [mesa, setMesa] = useState([]);
  const [fase, setFase] = useState(0);
  const [pote, setPote] = useState(0);
  const [msgJogo, setMsgJogo] = useState("");
  const [fim, setFim] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setTela("auth"); }
    });
    
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setUsuario(null); setTela("auth"); setSala(null); }
    });

    return () => { authListener.subscription.unsubscribe(); };
  }, []);

  async function buscarJogador(authUser) {
    try {
      let { data } = await supabase.from('jogadores').select('id, saldo').eq('auth_id', authUser.id).single();
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 100 }]).select().single();
        if (novo) { setJogadorId(novo.id); setSaldoAtual(novo.saldo); }
      } else { setJogadorId(data.id); setSaldoAtual(data.saldo); }
      setTela("lobby");
    } catch (e) { setTela("lobby"); }
  }

  async function logar(e) {
    e.preventDefault(); setMsgAuth("");
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) setMsgAuth("Erro: " + error.message);
  }
  async function cadastrar(e) {
    e.preventDefault(); setMsgAuth("");
    const { error } = await supabase.auth.signUp({ email, password: senha, options: { data: { nome } } });
    if (error) setMsgAuth("Erro: " + error.message);
    else setMsgAuth("Sucesso! Verifique seu e-mail.");
  }
  async function deslogar() {
    await supabase.auth.signOut();
    setUsuario(null); setJogadorId(null); setTela("auth"); setSala(null);
  }

  async function atualizarSaldo(novoSaldo) {
    if (jogadorId) {
       setSaldoAtual(novoSaldo);
       await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId);
    }
  }

  function iniciarJogo() {
    if (saldoAtual < 30) return alert("Saldo insuficiente (Mínimo $30).");
    atualizarSaldo(saldoAtual - 30);

    const baralho = criarBaralho();
    setMaoJogador([baralho[0], baralho[1]]);
    setMaoBot([baralho[2], baralho[3]]);
    setMesa([baralho[4], baralho[5], baralho[6], baralho[7], baralho[8]]);
    setFase(0);
    setPote(30);
    setFim(false);
    setMsgJogo("Blinds pagos. Sua vez!");
    setSala({ id: "local", codigo: "MODO SOLO" });
    setTela("mesa");
    somCarta();
  }

  async function acao(tipo) {
    somFicha();
    if (tipo === "fold") { setMsgJogo("Você desistiu."); setFim(true); return; }
    
    let novaFase = fase === 0 ? 3 : (fase === 3 ? 4 : (fase === 4 ? 5 : 5));
    let novoPote = pote;
    let custo = 0;

    if (tipo === "pagar") { custo = 20; novoPote += 20; }
    else if (tipo === "raise") { custo = 50; novoPote += 50; }
    else if (tipo === "moeda5") { custo = 5; novoPote += 5; }

    if (saldoAtual < custo) return alert("Saldo insuficiente!");

    atualizarSaldo(saldoAtual - custo);
    setFase(novaFase);
    setPote(novoPote);
    
    if (novaFase === 5) {
       somCarta();
       const resJ = avaliarMao([...maoJogador, ...mesa]);
       const resO = avaliarMao([...maoBot, ...mesa]);
       let ganhou = false;
       if (resJ.forca > resO.forca) ganhou = true;
       else if (resO.forca > resJ.forca) ganhou = false;
       else {
         for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) {
           if ((resJ.desempate[i] || 0) > (resO.desempate[i] || 0)) { ganhou = true; break; }
           if ((resO.desempate[i] || 0) > (resJ.desempate[i] || 0)) { ganhou = false; break; }
         }
       }
       if (ganhou) { setMsgJogo(`🏆 Você ganhou com ${resJ.nome}!`); atualizarSaldo(saldoAtual + novoPote); somVitoria(); }
       else setMsgJogo(`❌ Bot ganhou com ${resO.nome}.`);
       setFim(true);
    } else { setMsgJogo("Sua vez novamente..."); }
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
        <button type="button" onClick={() => setTelaLogin(telaLogin === "login" ? "cadastro" : "login")} style={{ background: "none", border: "none", color: "#9ca3af", fontSize: "12px", textDecoration: "underline" }}>{telaLogin === "login" ? "Cadastre-se" : "Fazer login"}</button>
      </form>
    </div>
  );

  if (tela === "lobby") return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={80} />
      <p style={{ margin: "16px 0", fontSize: "14px", opacity: 0.8 }}>Olá, {usuario.user_metadata?.nome || usuario.email}</p>
      <div style={{ background: "#1f2937", padding: "20px", borderRadius: "12px", width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" }}>
        <div style={{ fontSize: "20px", fontWeight: "bold", color: "#10b981" }}>🪙 Saldo: ${saldoAtual.toFixed(2)}</div>
        <button onClick={iniciarJogo} disabled={saldoAtual < 30} style={{ width: "100%", padding: "16px", borderRadius: "8px", border: "none", background: saldoAtual >= 30 ? "linear-gradient(135deg, #10b981, #047857)" : "#4b5563", color: saldoAtual >= 30 ? "#fff" : "#9ca3af", fontWeight: "bold", fontSize: "18px" }}>🃏 Jogar contra o Poker Web</button>
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  // TELA MODO SOLO
  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>MODO SOLO</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: ${saldoAtual.toFixed(2)}</div>
        </div>
        <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${pote}</div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>🤖 Bot</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoBot.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={fase === 5} />)}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {mesa.map((c, i) => { if (i >= fase) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
            {fase === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoJogador.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
          <div style={{ fontSize: "13px", color: "#fcd34d", fontWeight: "bold" }}>{msgJogo}</div>
          
          {fim ? (
             <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                <button onClick={iniciarJogo} style={{ padding: "12px 20px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold" }}>Nova Mão</button>
                <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "12px 20px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold" }}>Sair</button>
             </div>
          ) : (
             <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                <button onClick={() => acao("fold")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold" }}>Fold</button>
                <button onClick={() => acao("pagar")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold" }}>Check/Pagar</button>
                <button onClick={() => acao("raise")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>Raise $50</button>
                <button onClick={() => acao("moeda5")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontWeight: "bold" }}>🪙 +$5</button>
             </div>
          )}
          
          {fim && <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>}
        </div>
      </div>
    </div>
  );
}
