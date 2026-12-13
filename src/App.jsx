import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import Carta from "./Carta";
import { criarBaralho, avaliarMao, somCarta, somFicha, somVitoria } from "./poker";

const LINK_NEXT = "https://next.me/pagar/JF76dQj33g4lY41IzUHN";

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [jogadorId, setJogadorId] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [telaLogin, setTelaLogin] = useState("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [msgAuth, setMsgAuth] = useState("");
  
  const [tela, setTela] = useState("loading");
  const [sala, setSala] = useState(null);
  const [saldo, setSaldo] = useState(0);

  // Jogo Solo
  const [soloMaoJogador, setSoloMaoJogador] = useState([]);
  const [soloMaoBot, setSoloMaoBot] = useState([]);
  const [soloMesa, setSoloMesa] = useState([]);
  const [soloFase, setSoloFase] = useState(0);
  const [soloPote, setSoloPote] = useState(0);
  const [soloAposta, setSoloAposta] = useState(0);
  const [soloMsg, setSoloMsg] = useState("");
  const [soloFim, setSoloFim] = useState(false);

  // Depósitos
  const [depositosPendentes, setDepositosPendentes] = useState([]);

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
      let { data, error } = await supabase.from('jogadores').select('id, saldo, is_admin').eq('auth_id', authUser.id).single();
      if (error && error.code !== 'PGRST116') throw error;
      
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 0 }]).select().single();
        if (novo) { setJogadorId(novo.id); setSaldo(novo.saldo); }
      } else { 
        setJogadorId(data.id); 
        setSaldo(data.saldo);
        setIsAdmin(data.is_admin || false);
      }
      setTela("lobby");
    } catch (e) { setTela("lobby"); }
  }

  // Escuta novos depósitos se for admin
  useEffect(() => {
    if (!isAdmin || tela !== "admin") return;
    const buscarDepositos = async () => {
      const { data } = await supabase.from('depositos').select('*, jogadores(nome)').eq('status', 'pendente');
      if (data) setDepositosPendentes(data);
    };
    buscarDepositos();
    const sub = supabase.channel('depositos').on('postgres_changes', { event: '*', schema: 'public', table: 'depositos' }, () => buscarDepositos()).subscribe();
    return () => { supabase.removeChannel(sub); };
  }, [isAdmin, tela]);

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

  async function atualizarSaldoBanco(novoSaldo) {
    if (jogadorId) {
       setSaldo(novoSaldo);
       await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId);
    }
  }

  // --- SISTEMA DE DEPÓSITO ---
  async function declararDeposito(valor) {
    if (valor < 20) return alert("O depósito mínimo é de R$ 20,00.");
    
    // Cria o depósito como pendente
    const { data, error } = await supabase.from('depositos').insert([{ 
      jogador_id: jogadorId, valor: valor, status: 'pendente' 
    }]).select().single();

    if (error) return alert("Erro ao registrar depósito.");

    // Abre o link do Next em nova aba
    window.open(LINK_NEXT, "_blank");
    alert(`Depósito de R$ ${valor.toFixed(2)} registrado! Pague no link que abriu e aguarde a aprovação do administrador.`);
    setTela("lobby");
  }

  // --- APROVAR DEPÓSITO (ADMIN) ---
  async function aprovarDeposito(dep) {
    // 1. Atualiza o status do depósito
    await supabase.from('depositos').update({ status: 'aprovado' }).eq('id', dep.id);
    
    // 2. Pega o saldo atual do jogador e soma
    const { data: jog } = await supabase.from('jogadores').select('saldo').eq('id', dep.jogador_id).single();
    if (jog) {
      await supabase.from('jogadores').update({ saldo: jog.saldo + dep.valor }).eq('id', dep.jogador_id);
    }
    alert("Depósito aprovado e saldo creditado!");
  }

  // --- JOGO ---
  function jogarPokerWeb() {
    if (saldo < 30) return alert("Saldo insuficiente para jogar (Mínimo $30).");
    atualizarSaldoBanco(saldo - 30);
    const baralho = criarBaralho();
    setSoloMaoJogador([baralho[0], baralho[1]]);
    setSoloMaoBot([baralho[2], baralho[3]]);
    setSoloMesa([baralho[4], baralho[5], baralho[6], baralho[7], baralho[8]]);
    setSoloFase(0); setSoloPote(30); setSoloAposta(20); setSoloFim(false);
    setSoloMsg("Blinds pagos. Sua vez!");
    setSala({ id: "local", codigo: "MODO SOLO", isBot: true });
    setTela("mesa");
    somCarta();
  }

  function acaoBot(tipo) {
    somFicha();
    if (tipo === "fold") { setSoloMsg("Você desistiu."); setSoloFim(true); return; }
    let novaFase = soloFase === 0 ? 3 : (soloFase === 3 ? 4 : (soloFase === 4 ? 5 : 5));
    let novoPote = soloPote; let custoAcao = 0;
    if (tipo === "pagar") { custoAcao = soloAposta; novoPote += custoAcao; setSoloAposta(0); }
    else if (tipo === "raise") { custoAcao = soloAposta + 50; novoPote += custoAcao; setSoloAposta(50); }
    else if (tipo === "moeda10") { custoAcao = soloAposta + 10; novoPote += custoAcao; setSoloAposta(10); }
    if (saldo < custoAcao) return alert("Saldo insuficiente.");
    atualizarSaldoBanco(saldo - custoAcao);
    setSoloFase(novaFase); setSoloPote(novoPote);
    if (novaFase === 5) {
       somCarta();
       const resJ = avaliarMao([...soloMaoJogador, ...soloMesa]);
       const resO = avaliarMao([...soloMaoBot, ...soloMesa]);
       let ganhou = resJ.forca > resO.forca;
       if (resJ.forca === resO.forca) {
         for (let i = 0; i < Math.max(resJ.desempate.length, resO.desempate.length); i++) {
           if ((resJ.desempate[i] || 0) > (resO.desempate[i] || 0)) { ganhou = true; break; }
           if ((resO.desempate[i] || 0) > (resJ.desempate[i] || 0)) { ganhou = false; break; }
         }
       }
       if (ganhou) { setSoloMsg(`🏆 Você ganhou com ${resJ.nome}!`); atualizarSaldoBanco(saldo + novoPote); somVitoria(); }
       else setSoloMsg(`❌ Bot ganhou com ${resO.nome}.`);
       setSoloFim(true);
    } else setSoloMsg("Sua vez novamente...");
  }

  // --- TELAS ---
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

  if (tela === "admin") {
    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", padding: "16px", fontFamily: "sans-serif" }}>
        <h2 style={{ textAlign: "center", color: "#10b981" }}>Painel Admin</h2>
        <button onClick={() => setTela("lobby")} style={{ marginBottom: "20px", padding: "10px", background: "#3b82f6", color: "#fff", border: "none", borderRadius: "8px" }}>Voltar ao Lobby</button>
        <h3>Depósitos Pendentes:</h3>
        {depositosPendentes.length === 0 && <p>Nenhum depósito pendente.</p>}
        {depositosPendentes.map(dep => (
          <div key={dep.id} style={{ background: "#1f2937", padding: "12px", borderRadius: "8px", marginBottom: "10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <p style={{ margin: 0 }}>Jogador: {dep.jogadores?.nome || dep.jogador_id}</p>
              <p style={{ margin: 0, color: "#10b981" }}>R$ {dep.valor.toFixed(2)}</p>
            </div>
            <button onClick={() => aprovarDeposito(dep)} style={{ padding: "8px 16px", background: "#10b981", color: "#fff", border: "none", borderRadius: "6px", fontWeight: "bold" }}>Aprovar</button>
          </div>
        ))}
      </div>
    );
  }

  if (tela === "lobby") return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={80} />
      <p style={{ margin: "16px 0", fontSize: "14px", opacity: 0.8 }}>Olá, {usuario.user_metadata?.nome || usuario.email}</p>
      
      <div style={{ background: "#1f2937", padding: "20px", borderRadius: "12px", width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" }}>
        <div style={{ fontSize: "20px", fontWeight: "bold", color: "#10b981" }}>🪙 Saldo: ${saldo.toFixed(2)}</div>
        
        <button onClick={jogarPokerWeb} disabled={saldo < 30} style={{ width: "100%", padding: "16px", borderRadius: "8px", border: "none", background: saldo >= 30 ? "linear-gradient(135deg, #10b981, #047857)" : "#4b5563", color: saldo >= 30 ? "#fff" : "#9ca3af", fontWeight: "bold", fontSize: "18px" }}>
          🃏 Jogar contra o Poker Web
        </button>

        <button onClick={() => setTela("deposito")} style={{ width: "100%", padding: "12px", borderRadius: "8px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>
          💰 Depositar para Jogar
        </button>

        {isAdmin && (
          <button onClick={() => setTela("admin")} style={{ width: "100%", padding: "12px", borderRadius: "8px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontWeight: "bold" }}>
            ⚙️ Painel Admin
          </button>
        )}
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  if (tela === "deposito") {
    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
        <h2 style={{ color: "#10b981", marginBottom: "16px" }}>Depósito</h2>
        <p style={{ fontSize: "14px", textAlign: "center", marginBottom: "20px", maxWidth: "300px" }}>
          Escolha o valor do depósito. Mínimo de R$ 20,00. Você será redirecionado para o pagamento.
        </p>
        
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%", maxWidth: "300px" }}>
          <button onClick={() => declararDeposito(20)} style={{ padding: "12px", background: "#10b981", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold" }}>Depositar R$ 20,00</button>
          <button onClick={() => declararDeposito(50)} style={{ padding: "12px", background: "#10b981", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold" }}>Depositar R$ 50,00</button>
          <button onClick={() => declararDeposito(100)} style={{ padding: "12px", background: "#10b981", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold" }}>Depositar R$ 100,00</button>
          <button onClick={() => setTela("lobby")} style={{ marginTop: "10px", padding: "10px", background: "transparent", border: "1px solid #ef4444", color: "#ef4444", borderRadius: "8px" }}>Voltar</button>
        </div>
      </div>
    );
  }

  // TELA MODO SOLO (BOT)
  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>MODO SOLO</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: ${saldo.toFixed(2)}</div>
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
