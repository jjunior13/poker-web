import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import Carta from "./Carta";
import { criarBaralho, avaliarMao } from "./poker";

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [jogadorId, setJogadorId] = useState(null);
  const [telaLogin, setTelaLogin] = useState("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [msgAuth, setMsgAuth] = useState("");
  
  const [tela, setTela] = useState("loading"); // loading, auth, lobby, mesa
  const [sala, setSala] = useState(null);
  const [codigoInput, setCodigoInput] = useState("");
  
  // Estados do Jogo em Tempo Real
  const [mesa, setMesa] = useState(null);
  const [jogadores, setJogadores] = useState([]);
  const [minhaMao, setMinhaMao] = useState([]);
  const [meuAssento, setMeuAssento] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setTela("auth"); }
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setUsuario(null); setTela("auth"); setSala(null); }
    });
    return () => authListener.subscription.unsubscribe();
  }, []);

  async function buscarJogador(authUser) {
    try {
      let { data, error } = await supabase.from('jogadores').select('id').eq('auth_id', authUser.id).single();
      if (error && error.code !== 'PGRST116') throw error;
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo, error: errInsert } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 100 }]).select().single();
        if (errInsert) throw errInsert;
        if (novo) setJogadorId(novo.id);
      } else {
        setJogadorId(data.id);
      }
      setTela("lobby");
    } catch (e) {
      setTela("lobby"); // Fallback para não travar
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

  // --- CRIAÇÃO DE SALA MULTIPLAYER ---
  async function criarSalaMultiplayer() {
    const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
    
    // 1. Cria a mesa
    const { data: mesaData } = await supabase.from('mesas').insert([{ codigo, status: 'aguardando' }]).select().single();
    if (!mesaData) return alert("Erro ao criar mesa.");

    // 2. Entra como assento 1
    await supabase.from('jogadores_mesa').insert([{ 
      mesa_id: mesaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: 1, is_bot: false 
    }]);

    setSala({ id: mesaData.id, codigo: mesaData.codigo, isBot: false });
    setMeuAssento(1);
    setTela("mesa");
  }

  // --- ENTRAR EM SALA EXISTENTE ---
  async function entrarNaSala() {
    if (!codigoInput) return;
    const { data: mesaData } = await supabase.from('mesas').select('*').eq('codigo', codigoInput.toUpperCase()).single();
    if (!mesaData) return alert("Mesa não encontrada.");

    const { data: jogadoresAtuais } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', mesaData.id);
    if (jogadoresAtuais.length >= 3) return alert("Mesa cheia (máximo 3 jogadores).");
    if (jogadoresAtuais.find(j => j.jogador_id === jogadorId)) return alert("Você já está nesta mesa.");

    let assento = 2; 
    if (jogadoresAtuais.some(j => j.assento === 2)) assento = 3;

    await supabase.from('jogadores_mesa').insert([{ 
      mesa_id: mesaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento 
    }]);

    setSala({ id: mesaData.id, codigo: mesaData.codigo, isBot: false });
    setMeuAssento(assento);
    setTela("mesa");
  }

  // --- MODO SOLO CONTRA BOT (LOCAL) ---
  function jogarContraBot() {
    setSala({ id: "local", codigo: "MODO SOLO", isBot: true });
    setMeuAssento(1);
    setJogadores([
      { assento: 1, nome: usuario.user_metadata.nome || "Você", mao: [], desistiu: false },
      { assento: 2, nome: "🤖 Bot", mao: [], desistiu: false, is_bot: true }
    ]);
    // Cria um estado de mesa fake para o modo solo
    setMesa({ id: "local", pote: 0, cartas_mesa: 0, aposta_atual: 0, turno_assento: 1, baralho: criarBaralho() });
    setTela("mesa");
  }

  // --- OUVINTE EM TEMPO REAL DO SUPABASE ---
  useEffect(() => {
    if (!sala || sala.isBot) return; // Ignora modo bot

    // 1. Busca dados iniciais
    async function syncData() {
      const { data: m } = await supabase.from('mesas').select('*').eq('id', sala.id).single();
      if (m) setMesa(m);
      
      const { data: js } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id);
      if (js) {
        setJogadores(js);
        const meu = js.find(j => j.jogador_id === jogadorId);
        if (meu) setMinhaMao(meu.mao || []);
      }
    }
    syncData();

    // 2. Fica escutando mudanças em tempo real
    const channel = supabase.channel(`mesa_${sala.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mesas', filter: `id=eq.${sala.id}` }, (payload) => {
        setMesa(payload.new);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_mesa', filter: `mesa_id=eq.${sala.id}` }, (payload) => {
        syncData(); // Se alguém entrou ou mudou algo, recarrega tudo
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [sala, jogadorId]);

  // --- INICIAR O JOGO (Multijogador) ---
  async function iniciarJogoMulti() {
    if (jogadores.length < 2) return alert("Aguarde pelo menos mais 1 jogador entrar.");
    
    // Embaralha o baralho central
    const baralho = criarBaralho();
    
    // Distribui 2 cartas para cada jogador
    let idx = 0;
    const updates = jogadores.map(j => {
      const mao = [baralho[idx], baralho[idx + 1]];
      idx += 2;
      return supabase.from('jogadores_mesa').update({ mao }).eq('id', j.id);
    });
    await Promise.all(updates);

    // Define as 5 cartas da mesa (as 3 primeiras só aparecem depois)
    const cartasMesa = [baralho[idx], baralho[idx+1], baralho[idx+2], baralho[idx+3], baralho[idx+4]];

    await supabase.from('mesas').update({ 
      status: 'jogando', 
      baralho: cartasMesa, 
      cartas_mesa: 0, 
      pote: 0, 
      aposta_atual: 0, 
      turno_assento: 1,
      vencedor_msg: ""
    }).eq('id', sala.id);
  }

  // --- AÇÕES DO JOGADOR (MULTIPLAYER) ---
  async function acaoMulti(tipo) {
    if (mesa.turno_assento !== meuAssento) return alert("Não é a sua vez!");
    
    let novoPote = mesa.pote;
    let novaAposta = mesa.aposta_atual;
    let proximoTurno = mesa.turno_assento === 1 ? 2 : (mesa.turno_assento === 2 ? 3 : 1); // Alterna 1 -> 2 -> 3

    // Se o próximo assento não existe, volta para o assento 1
    if (!jogadores.some(j => j.assento === proximoTurno) && jogadores.length === 2) proximoTurno = 1;

    if (tipo === "fold") {
      await supabase.from('jogadores_mesa').update({ desistiu: true }).eq('mesa_id', sala.id).eq('assento', meuAssento);
      // Verifica quem sobrou
      const ativos = jogadores.filter(j => !j.desistiu);
      if (ativos.length === 1) {
        await supabase.from('mesas').update({ status: 'aguardando', vencedor_msg: `🏆 ${ativos[0].nome} ganhou o pote!` }).eq('id', sala.id);
        return;
      }
    } 
    else if (tipo === "pagar") {
      novoPote += novaAposta;
      // Aqui a lógica simplificada: pagar zera a aposta para o próximo
      novaAposta = 0;
    }
    else if (tipo === "raise") {
      novoPote += 30;
      novaAposta = 30;
    }

    // Avança a fase da mesa (Flop = 3, Turn = 4, River = 5)
    let novaFase = mesa.cartas_mesa;
    if (tipo === "pagar" && mesa.cartas_mesa === 0) novaFase = 3;
    else if (tipo === "pagar" && mesa.cartas_mesa === 3) novaFase = 4;
    else if (tipo === "pagar" && mesa.cartas_mesa === 4) novaFase = 5;

    await supabase.from('mesas').update({ 
      pote: novoPote, 
      aposta_atual: novaAposta, 
      turno_assento: proximoTurno,
      cartas_mesa: novaFase
    }).eq('id', sala.id);
  }

  // --- MODO BOT (LOCAL) ---
  const [mesaBot, setMesaBot] = useState({ pote: 0, fase: 0, aposta: 0, turno: 1, msg: "" });
  const [maoBot, setMaoBot] = useState([]);
  const [minhaMaoBot, setMinhaMaoBot] = useState([]);

  function iniciarBot() {
    const baralho = criarBaralho();
    setMinhaMaoBot([baralho[0], baralho[1]]);
    setMaoBot([baralho[2], baralho[3]]);
    setMesa({ id: "local", pote: 0, cartas_mesa: 0, aposta_atual: 0, turno_assento: 1, baralho: [baralho[4], baralho[5], baralho[6], baralho[7], baralho[8]] });
    setMesaBot({ pote: 0, fase: 0, aposta: 0, turno: 1, msg: "Pré-Flop!" });
  }

  function acaoBot(tipo) {
    if (tipo === "fold") setMesaBot({...mesaBot, msg: "Você desistiu."});
    else {
      let novaFase = mesaBot.fase === 0 ? 3 : (mesaBot.fase === 3 ? 4 : (mesaBot.fase === 4 ? 5 : 5));
      let novoPote = mesaBot.pote + (tipo === "raise" ? 30 : mesaBot.aposta);
      setMesaBot({...mesaBot, fase: novaFase, pote: novoPote, msg: "Sua vez"});
    }
  }

  // --- RENDERIZAÇÃO ---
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
      
      <div style={{ background: "#1f2937", padding: "20px", borderRadius: "12px", width: "100%", maxWidth: "300px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <button onClick={jogarContraBot} style={{ padding: "14px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>🤖 Jogar contra o Poker Web</button>
        <div style={{ textAlign: "center", fontSize: "12px", opacity: 0.5 }}>MULTIPLAYER</div>
        <button onClick={criarSalaMultiplayer} style={{ padding: "14px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>Criar Sala com Amigos</button>
        <input type="text" placeholder="Código da Sala" value={codigoInput} onChange={e => setCodigoInput(e.target.value.toUpperCase())} maxLength={6} style={{ padding: "10px", borderRadius: "8px", border: "none", textAlign: "center", letterSpacing: "2px", textTransform: "uppercase" }} />
        <button onClick={entrarNaSala} style={{ padding: "10px", borderRadius: "8px", border: "none", background: "#4b5563", color: "#fff", fontWeight: "bold" }}>Entrar em Mesa</button>
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  // TELA MULTIPLAYER (Supabase)
  if (sala && !sala.isBot) {
    const oponentes = jogadores.filter(j => j.assento !== meuAssento);
    const minhaInfo = jogadores.find(j => j.assento === meuAssento);
    const minhaVez = mesa?.turno_assento === meuAssento;

    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
        <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
          
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
            <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {sala.codigo}</div>
            <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Sua Vez: {minhaVez ? "Sim" : "Não"}</div>
          </div>

          {/* MESA CENTRAL */}
          <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${mesa?.pote}</div>

          {/* OPONENTES */}
          <div style={{ display: "flex", gap: "10px", width: "100%", justifyContent: "space-around" }}>
             {oponentes.map(op => (
               <div key={op.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                 <div style={{ fontSize: "10px" }}>{op.nome} {op.desistiu ? "(Fold)" : ""}</div>
                 <div style={{ display: "flex", gap: "2px" }}>
                   {op.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={false} pequena />)}
                 </div>
               </div>
             ))}
          </div>

          {/* CARTAS COMUNITÁRIAS */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {mesa?.baralho?.map((c, i) => { if (i >= mesa.cartas_mesa) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
              {mesa?.cartas_mesa === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
            </div>
          </div>

          {/* MINHAS CARTAS */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {minhaInfo?.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
            </div>
            <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você ({minhaInfo?.nome})</div>
          </div>

          {/* CONTROLES */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
            {mesa?.status === 'aguardando' ? (
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "14px", color: "#fcd34d" }}>Aguardando jogadores ({jogadores.length}/3)...</p>
                {meuAssento === 1 && (
                   <button onClick={iniciarJogoMulti} disabled={jogadores.length < 2} style={{ padding: "12px 20px", borderRadius: "20px", background: jogadores.length < 2 ? "#4b5563" : "#10b981", color: "#fff", border: "none", fontWeight: "bold", marginTop: "10px" }}>Iniciar Jogo</button>
                )}
              </div>
            ) : (
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "13px", color: "#fcd34d", marginBottom: "8px" }}>{mesa?.vencedor_msg || (minhaVez ? "Sua vez de jogar!" : "Aguarde sua vez...")}</p>
                <div style={{ display: "flex", gap: "8px", justifyContent: "center" }}>
                  <button onClick={() => acaoMulti("fold")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>Fold</button>
                  <button onClick={() => acaoMulti("pagar")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>Check/Pagar</button>
                  <button onClick={() => acaoMulti("raise")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>Raise</button>
                </div>
              </div>
            )}
            <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>
          </div>
        </div>
      </div>
    );
  }

  // TELA MODO SOLO (LOCAL - BOT)
  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>MODO SOLO</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: $100</div>
        </div>
        <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${mesaBot.pote}</div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ fontSize: "11px", opacity: 0.8 }}>🤖 Bot</div>
          <div style={{ display: "flex", gap: "4px" }}>
            {maoBot.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={mesaBot.fase === 5} />)}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {mesa?.baralho?.map((c, i) => { if (i >= mesaBot.fase) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
            {mesaBot.fase === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {minhaMaoBot.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
          <div style={{ fontSize: "13px", color: "#fcd34d", fontWeight: "bold" }}>{mesaBot.msg}</div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button onClick={() => acaoBot("fold")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold" }}>Fold</button>
            <button onClick={() => acaoBot("pagar")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold" }}>Check/Pagar</button>
            <button onClick={() => acaoBot("raise")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>Raise</button>
          </div>
          <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>
        </div>
      </div>
    </div>
  );
}
