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
  const [sala, setSala] = useState(null);
  
  // Jogo Solo
  const [soloMaoJogador, setSoloMaoJogador] = useState([]);
  const [soloMaoBot, setSoloMaoBot] = useState([]);
  const [soloMesa, setSoloMesa] = useState([]);
  const [soloFase, setSoloFase] = useState(0);
  const [soloPote, setSoloPote] = useState(0);
  const [soloAposta, setSoloAposta] = useState(0); // Controla a aposta atual
  const [soloMsg, setSoloMsg] = useState("");
  const [soloFim, setSoloFim] = useState(false);
  
  // Saldo
  const [saldo, setSaldo] = useState(0);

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
      let { data, error } = await supabase.from('jogadores').select('id, saldo').eq('auth_id', authUser.id).single();
      if (error && error.code !== 'PGRST116') throw error;
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 300 }]).select().single();
        if (novo) { setJogadorId(novo.id); setSaldo(novo.saldo); }
      } else { 
        setJogadorId(data.id); 
        setSaldo(data.saldo);
      }
      setTela("lobby");
    } catch (e) { setTela("lobby"); }
  }

  async function atualizarSaldoBanco(novoSaldo) {
    if (jogadorId) {
       setSaldo(novoSaldo);
       await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId);
    }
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

  // --- MODO SOLO ---
  function jogarPokerWeb() {
    if (saldo < 30) return alert("Você precisa de pelo menos $30 para jogar.");

    atualizarSaldoBanco(saldo - 30); // Paga os blinds

    const baralho = criarBaralho();
    setSoloMaoJogador([baralho[0], baralho[1]]);
    setSoloMaoBot([baralho[2], baralho[3]]);
    setSoloMesa([baralho[4], baralho[5], baralho[6], baralho[7], baralho[8]]);
    setSoloFase(0);
    setSoloPote(30);
    setSoloAposta(20); // Big Blind inicial
    setSoloFim(false);
    setSoloMsg("Blinds pagos. Sua vez!");
    setSala({ id: "local", codigo: "MODO SOLO", isBot: true });
    setTela("mesa");
    somCarta();
  }

  function acaoBot(tipo) {
    somFicha();
    if (tipo === "fold") { setSoloMsg("Você desistiu."); setSoloFim(true); return; }
    
    let novaFase = soloFase === 0 ? 3 : (soloFase === 3 ? 4 : (soloFase === 4 ? 5 : 5));
    let novoPote = soloPote;
    let custoAcao = 0;

    // Lógica de custo das ações
    if (tipo === "pagar") {
      custoAcao = soloAposta; // Paga o que deve
      novoPote += custoAcao;
      setSoloAposta(0);
    } else if (tipo === "raise") {
      custoAcao = soloAposta + 50; // Paga o que deve + 50 de raise
      novoPote += custoAcao;
      setSoloAposta(50);
    } else if (tipo === "moeda10") {
      custoAcao = soloAposta + 10; // Paga o que deve + 10
      novoPote += custoAcao;
      setSoloAposta(10);
    }

    if (saldo < custoAcao) return alert("Saldo insuficiente para essa ação!");

    atualizarSaldoBanco(saldo - custoAcao);
    setSoloFase(novaFase);
    setSoloPote(novoPote);
    
    if (novaFase === 5) {
       somCarta();
       const resJ = avaliarMao([...soloMaoJogador, ...soloMesa]);
       const resO = avaliarMao([...soloMaoBot, ...soloMesa]);
       let ganhou = false;
       if (resJ.forca > resO.forca) ganhou = true;
       else if (resO.forca > resJ.forca) ganhou = false;
       else {
         for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) {
           if ((resJ.desempate[i] || 0) > (resO.desempate[i] || 0)) { ganhou = true; break; }
           if ((resO.desempate[i] || 0) > (resJ.desempate[i] || 0)) { ganhou = false; break; }
         }
       }
       if (ganhou) { 
         setSoloMsg(`🏆 Você ganhou com ${resJ.nome}!`); 
         atualizarSaldoBanco(saldo + novoPote); 
         somVitoria(); 
       } else {
         setSoloMsg(`❌ Bot ganhou com ${resO.nome}.`);
       }
       setSoloFim(true);
    } else { setSoloMsg("Sua vez novamente..."); }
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
        
        <div style={{ fontSize: "20px", fontWeight: "bold", color: "#10b981", marginBottom: "8px" }}>
          🪙 Saldo: ${saldo}
        </div>

        <button 
          onClick={jogarPokerWeb} 
          disabled={saldo < 30}
          style={{ 
            width: "100%", padding: "16px", borderRadius: "8px", border: "none", 
            background: saldo >= 30 ? "linear-gradient(135deg, #10b981, #047857)" : "#4b5563", 
            color: saldo >= 30 ? "#fff" : "#9ca3af", 
            fontWeight: "bold", fontSize: "18px", cursor: saldo >= 30 ? "pointer" : "not-allowed" 
          }}
        >
          🃏 Jogar contra o Poker Web
        </button>

        {saldo < 30 && (
          <div style={{ background: "#7f1d1d", padding: "10px", borderRadius: "8px", width: "100%", textAlign: "center" }}>
            <p style={{ fontSize: "12px", color: "#fca5a5", margin: 0 }}>
              Você não tem saldo suficiente (Mínimo: $30)
            </p>
          </div>
        )}
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  // TELA MODO SOLO (BOT)
  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>MODO SOLO</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: ${saldo}</div>
        </div>
        <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${soloPote}</div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>🤖 Bot</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {soloMaoBot.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={soloFase === 5} />)}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {soloMesa.map((c, i) => { if (i >= soloFase) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
            {soloFase === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {soloMaoJogador.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
          <div style={{ fontSize: "13px", color: "#fcd34d", fontWeight: "bold" }}>{soloMsg}</div>
          
          {soloFim ? (
             <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                <button onClick={jogarPokerWeb} disabled={saldo < 30} style={{ padding: "12px 20px", borderRadius: "20px", background: saldo >= 30 ? "#10b981" : "#4b5563", color: saldo >= 30 ? "#fff" : "#9ca3af", border: "none", fontWeight: "bold" }}>Nova Mão</button>
                <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "12px 20px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold" }}>Sair</button>
             </div>
          ) : (
             <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                <button onClick={() => acaoBot("fold")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold" }}>Fold</button>
                <button onClick={() => acaoBot("pagar")} disabled={saldo < soloAposta} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: saldo >= soloAposta ? "#9ca3af" : "#555", fontWeight: "bold" }}>Check/Pagar</button>
                <button onClick={() => acaoBot("raise")} disabled={saldo < soloAposta + 50} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: saldo >= soloAposta + 50 ? "#3b82f6" : "#555", fontWeight: "bold" }}>Raise $50</button>
                <button onClick={() => acaoBot("moeda10")} disabled={saldo < soloAposta + 10} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: saldo >= soloAposta + 10 ? "#eab308" : "#555", fontWeight: "bold" }}>🪙 + $10</button>
             </div>
          )}
          
          {soloFim && <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>}
        </div>
      </div>
    </div>
  );
}
