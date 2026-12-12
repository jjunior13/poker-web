import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import Carta from "./Carta";
import { criarBaralho, avaliarMao, forcaDaMao, somCarta, somFicha, somVitoria } from "./poker";

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [jogadorId, setJogadorId] = useState(null);
  const [telaLogin, setTelaLogin] = useState("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [msgAuth, setMsgAuth] = useState("");
  
  const [tela, setTela] = useState("loading");
  const [sala, setSala] = useState(null); // sala será a mesa do jogo
  
  // Multiplayer (Nuvem)
  const [mesa, setMesa] = useState(null);
  const [jogadores, setJogadores] = useState([]);
  const [meuAssento, setMeuAssento] = useState(null);

  // Solo (Bot Principal)
  const [soloMaoJogador, setSoloMaoJogador] = useState([]);
  const [soloMaoBot, setSoloMaoBot] = useState([]);
  const [soloMesa, setSoloMesa] = useState([]);
  const [soloFase, setSoloFase] = useState(0);
  const [soloPote, setSoloPote] = useState(0);
  const [soloMsg, setSoloMsg] = useState("");
  const [soloFim, setSoloFim] = useState(false);
  const [soloSaldo, setSoloSaldo] = useState(100);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setTela("auth"); }
    });
    
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setUsuario(null); setTela("auth"); setSala(null); }
    });

    const intervalo = setInterval(async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) await supabase.auth.refreshSession();
    }, 5 * 60 * 1000);

    return () => { authListener.subscription.unsubscribe(); clearInterval(intervalo); };
  }, []);

  async function buscarJogador(authUser) {
    try {
      let { data, error } = await supabase.from('jogadores').select('id').eq('auth_id', authUser.id).single();
      if (error && error.code !== 'PGRST116') throw error;
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 100 }]).select().single();
        if (novo) setJogadorId(novo.id);
      } else { setJogadorId(data.id); }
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

  // --- O JOGO PRINCIPAL (JOGAR POKER WEB) ---
  async function jogarPokerWeb() {
    // 1. Prepara a mesa local (Modo Solo)
    const baralho = criarBaralho();
    setSoloMaoJogador([baralho[0], baralho[1]]);
    setSoloMaoBot([baralho[2], baralho[3]]);
    setSoloMesa([baralho[4], baralho[5], baralho[6], baralho[7], baralho[8]]);
    setSoloFase(0);
    setSoloPote(30);
    setSoloSaldo(prev => prev > 0 ? prev : 100);
    setSoloFim(false);
    setSoloMsg("Blinds pagos. Sua vez!");
    somCarta();

    // 2. Prepara a mesa na nuvem (para outros jogadores entrarem)
    try {
      const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data: mesaData } = await supabase.from('mesas').insert([{ 
        codigo: codigo, status: 'jogando', pote: 30, cartas_mesa: 0, aposta_atual: 20, turno_assento: 1, baralho: [], dealer_assento: 1
      }]).select().single();

      if (mesaData) {
        await supabase.from('jogadores_mesa').insert([{ 
          mesa_id: mesaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: 1, is_bot: false, mao: [baralho[0], baralho[1]], desistiu: false, saldo: 100, aposta_rodada: 0
        }]);

        // Coloca o Bot na nuvem também para os outros verem
        await supabase.from('jogadores_mesa').insert([{ 
          mesa_id: mesaData.id, jogador_id: null, nome: "🤖 Bot", assento: 2, is_bot: true, mao: [baralho[2], baralho[3]], desistiu: false, saldo: 100, aposta_rodada: 0
        }]);

        setSala({ id: mesaData.id, codigo: mesaData.codigo, isBot: false });
        setMeuAssento(1);
      }
    } catch (e) { console.log("Erro ao criar mesa na nuvem", e); }

    setTela("mesa");
  }

  // Função para outros jogadores entrarem automaticamente (chamada no lobby)
  async function entrarNaMesaAberta() {
    try {
      const { data: mesasAbertas } = await supabase.from('mesas').select('*').eq('status', 'jogando').limit(1);
      if (!mesasAbertas || mesasAbertas.length === 0) {
        // Se não tem mesa, cria uma e vira o jogador principal
        return jogarPokerWeb();
      }

      const mesaId = mesasAbertas[0].id;
      const { data: jogadoresAtuais } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', mesaId);
      
      if (jogadoresAtuais.length >= 3) {
        alert("Todas as mesas estão cheias. Tente novamente em instantes.");
        return;
      }

      let assento = 3; // Assento 2 é o bot
      if (jogadoresAtuais.some(j => j.assento === 3)) assento = 1; // Se o 3 tá ocupado, entra no 1 (mas o 1 já é o criador, então não deveria)
      
      await supabase.from('jogadores_mesa').insert([{ 
        mesa_id: mesaId, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: assento, is_bot: false, mao: [], desistiu: false, saldo: 100, aposta_rodada: 0
      }]);

      setSala({ id: mesaId, codigo: mesasAbertas[0].codigo, isBot: false });
      setMeuAssento(assento);
      setTela("mesa");
    } catch (err) { alert("Erro ao entrar: " + err.message); }
  }

  async function sairDaMesa() {
    if (sala && !sala.isBot) {
      await supabase.from('jogadores_mesa').delete().eq('mesa_id', sala.id).eq('jogador_id', jogadorId);
      const { data: restantes } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id);
      if (restantes.length === 0) await supabase.from('mesas').delete().eq('id', sala.id);
    }
    setSala(null); setTela("lobby"); setMesa(null); setJogadores([]); setMeuAssento(null);
  }

  // Lógica do Modo Solo (Bot Local)
  function acaoBot(tipo) {
    somFicha();
    if (tipo === "fold") { setSoloMsg("Você desistiu."); setSoloFim(true); return; }
    
    let novaFase = soloFase === 0 ? 3 : (soloFase === 3 ? 4 : (soloFase === 4 ? 5 : 5));
    let novoPote = soloPote;

    if (tipo === "pagar") { novoPote += 20; setSoloSaldo(prev => prev - 20); }
    else if (tipo === "raise") { novoPote += 50; setSoloSaldo(prev => prev - 50); }
    else if (tipo === "moeda10") { novoPote += 10; setSoloSaldo(prev => prev - 10); }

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
       if (ganhou) { setSoloMsg(`🏆 Você ganhou com ${resJ.nome}!`); setSoloSaldo(prev => prev + novoPote); somVitoria(); }
       else setSoloMsg(`❌ Bot ganhou com ${resO.nome}.`);
       setSoloFim(true);
    } else { setSoloMsg("Sua vez novamente..."); }
  }

  useEffect(() => {
    if (!sala || sala.isBot) return;
    async function syncData() {
      const { data: m } = await supabase.from('mesas').select('*').eq('id', sala.id).single();
      if (m) setMesa(m); else { sairDaMesa(); return; }
      const { data: js } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id);
      if (js) setJogadores(js);
    }
    syncData();
    const channel = supabase.channel(`mesa_${sala.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mesas', filter: `id=eq.${sala.id}` }, () => syncData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_mesa', filter: `mesa_id=eq.${sala.id}` }, () => syncData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [sala]);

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

  if (tela === "lobby") return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={100} />
      <p style={{ margin: "16px 0", fontSize: "14px", opacity: 0.8 }}>Olá, {usuario.user_metadata?.nome || usuario.email}</p>
      
      <div style={{ background: "#1f2937", padding: "24px", borderRadius: "12px", width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", gap: "16px", textAlign: "center" }}>
        
        {/* BOTÃO ÚNICO PRINCIPAL */}
        <button onClick={jogarPokerWeb} style={{ padding: "16px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "18px", cursor: "pointer", boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)" }}>
          🃏 Jogar Poker Web
        </button>

        <button onClick={entrarNaMesaAberta} style={{ padding: "12px", borderRadius: "8px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold", fontSize: "14px", cursor: "pointer" }}>
          👥 Entrar em Mesa Aberta
        </button>
        
        <p style={{ fontSize: "11px", opacity: 0.5, marginTop: "8px" }}>
          Ao clicar em "Jogar", você cria uma mesa e o Bot já entra. Seus amigos podem entrar na mesma mesa clicando em "Entrar em Mesa Aberta".
        </p>
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  // --- TELA DO JOGO ---
  // Se o jogador for o criador da mesa (meuAssento === 1 e é a mesa principal), mostra a tela local (Solo+Bot), mas com as cartas dos outros jogadores visíveis
  if (sala && !sala.isBot) {
    const outros = jogadores.filter(j => j.jogador_id !== jogadorId);
    const minhaInfo = jogadores.find(j => j.jogador_id === jogadorId);
    const minhaVez = mesa?.turno_assento === meuAssento;

    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
        <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
            <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {sala.codigo}</div>
            <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Vez: {minhaVez ? "Sim" : "Não"}</div>
          </div>
          <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${mesa?.pote || soloPote}</div>

          <div style={{ display: "flex", gap: "10px", width: "100%", justifyContent: "space-around" }}>
             {outros.map(op => (
               <div key={op.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                 <div style={{ fontSize: "10px" }}>{op.nome} {op.desistiu ? "(Fold)" : ""}</div>
                 <div style={{ display: "flex", gap: "2px" }}>
                   {op.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={false} pequena />)}
                 </div>
               </div>
             ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {(mesa?.baralho || soloMesa).map((c, i) => { if (i >= (mesa?.cartas_mesa || soloFase)) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
              {(!mesa || mesa.cartas_mesa === 0) && soloFase === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {(minhaInfo?.mao?.length > 0 ? minhaInfo.mao : soloMaoJogador).map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
            </div>
            <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você ({minhaInfo?.nome || usuario.user_metadata.nome})</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
            {(!mesa || mesa.status === 'aguardando') ? (
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "14px", color: "#fcd34d" }}>Aguardando jogadores...</p>
                {meuAssento === 1 && (
                   <button onClick={iniciarJogoMulti} style={{ padding: "12px 20px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold", marginTop: "10px" }}>Iniciar Jogo</button>
                )}
              </div>
            ) : (
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "13px", color: "#fcd34d", marginBottom: "8px" }}>{soloMsg || mesa?.vencedor_msg || (minhaVez ? "Sua vez de jogar!" : "Aguarde sua vez...")}</p>
                
                <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
                  <button onClick={() => { acaoMulti("fold"); acaoBot("fold"); }} disabled={!minhaVez && soloFim} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", opacity: (minhaVez || !soloFim) ? 1 : 0.5 }}>Fold</button>
                  <button onClick={() => { acaoMulti("pagar"); acaoBot("pagar"); }} disabled={!minhaVez && soloFim} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold", opacity: (minhaVez || !soloFim) ? 1 : 0.5 }}>Check/Pagar</button>
                  <button onClick={() => { acaoMulti("raise", 50); acaoBot("raise"); }} disabled={!minhaVez && soloFim} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold", opacity: (minhaVez || !soloFim) ? 1 : 0.5 }}>Raise $50</button>
                  <button onClick={() => { acaoMulti("raise", 10); acaoBot("moeda10"); }} disabled={!minhaVez && soloFim} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontWeight: "bold", opacity: (minhaVez || !soloFim) ? 1 : 0.5 }}>+ $10</button>
                </div>
              </div>
            )}
            <button onClick={sairDaMesa} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>
          </div>
        </div>
      </div>
    );
  }

  // Fallback
  return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Erro na renderização da mesa.</div>;
}
