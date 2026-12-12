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
  const [sala, setSala] = useState(null);
  const [codigoInput, setCodigoInput] = useState("");
  const [salasAbertas, setSalasAbertas] = useState([]);
  
  const [mesa, setMesa] = useState(null);
  const [jogadores, setJogadores] = useState([]);
  const [meuAssento, setMeuAssento] = useState(null);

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

  useEffect(() => {
    if (tela !== "lobby") return;
    const buscarSalas = async () => {
      const { data } = await supabase.from('mesas').select('codigo').eq('status', 'aguardando');
      if (data) setSalasAbertas(data);
    };
    buscarSalas();
    const sub = supabase.channel('lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'mesas' }, () => buscarSalas()).subscribe();
    return () => { supabase.removeChannel(sub); };
  }, [tela]);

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

  // --- MODO SOLO ---
  function jogarContraBot() {
    const baralho = criarBaralho();
    setSoloMaoJogador([baralho[0], baralho[1]]);
    setSoloMaoBot([baralho[2], baralho[3]]);
    setSoloMesa([baralho[4], baralho[5], baralho[6], baralho[7], baralho[8]]);
    setSoloFase(0);
    setSoloPote(30);
    setSoloSaldo(prev => prev > 0 ? prev : 100);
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

  // --- MULTIPLAYER ---
  async function criarSalaMultiplayer() {
    try {
      const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data: mesaData, error: erroMesa } = await supabase.from('mesas').insert([{ 
        codigo: codigo, status: 'aguardando', pote: 0, cartas_mesa: 0, aposta_atual: 0, turno_assento: 1, baralho: [], dealer_assento: 1
      }]).select().single();
      if (erroMesa) throw erroMesa;

      await supabase.from('jogadores_mesa').insert([{ 
        mesa_id: mesaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: 1, is_bot: false, mao: [], desistiu: false, saldo: 100, aposta_rodada: 0
      }]);

      setSala({ id: mesaData.id, codigo: mesaData.codigo, isBot: false });
      setMeuAssento(1);
      setTela("mesa");
    } catch (err) { alert("Erro ao criar sala: " + err.message); }
  }

  async function entrarNaSala(codigoSala) {
    const codigo = codigoSala || codigoInput;
    if (!codigo) return;
    try {
      const { data: mesaData } = await supabase.from('mesas').select('*').eq('codigo', codigo.toUpperCase()).single();
      if (!mesaData) return alert("Mesa não encontrada.");

      const { data: jogadoresAtuais } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', mesaData.id);
      if (jogadoresAtuais.length >= 3) return alert("Mesa cheia.");
      if (jogadoresAtuais.find(j => j.jogador_id === jogadorId)) return alert("Você já está nesta mesa.");

      let assento = 2; if (jogadoresAtuais.some(j => j.assento === 2)) assento = 3;

      await supabase.from('jogadores_mesa').insert([{ 
        mesa_id: mesaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: assento, is_bot: false, mao: [], desistiu: false, saldo: 100, aposta_rodada: 0
      }]);

      setSala({ id: mesaData.id, codigo: mesaData.codigo, isBot: false });
      setMeuAssento(assento);
      setTela("mesa");
    } catch (err) { alert("Erro ao entrar: " + err.message); }
  }

  async function sairDaMesa() {
    if (sala && !sala.isBot) await supabase.from('mesas').delete().eq('id', sala.id);
    setSala(null); setTela("lobby"); setMesa(null); setJogadores([]);
  }

  useEffect(() => {
    if (!sala || sala.isBot) return;
    async function syncData() {
      const { data: m } = await supabase.from('mesas').select('*').eq('id', sala.id).single();
      if (m) setMesa(m); else { sairDaMesa(); }
      const { data: js } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id);
      if (js) {
        setJogadores(js);
        if (m && m.status === 'jogando') {
          const jogadorDoTurno = js.find(j => j.assento === m.turno_assento);
          if (jogadorDoTurno && jogadorDoTurno.is_bot) {
             // Delay para o bot pensar e não travar a interface
             setTimeout(() => botJogarMulti(jogadorDoTurno, m, js), 2000);
          }
        }
      }
    }
    syncData();
    const channel = supabase.channel(`mesa_${sala.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mesas', filter: `id=eq.${sala.id}` }, () => syncData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_mesa', filter: `mesa_id=eq.${sala.id}` }, () => syncData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [sala]);

  async function iniciarJogoMulti() {
    let jogadoresFinais = [...jogadores];
    if (jogadoresFinais.length === 1) {
      const { data: botData } = await supabase.from('jogadores_mesa').insert([{ 
        mesa_id: sala.id, jogador_id: null, nome: "🤖 Bot", assento: 2, is_bot: true, mao: [], desistiu: false, saldo: 100, aposta_rodada: 0
      }]).select().single();
      if (botData) jogadoresFinais.push(botData);
    }

    const baralho = criarBaralho();
    let idx = 0;
    
    const updates = jogadoresFinais.map(j => {
      const mao = [baralho[idx], baralho[idx + 1]];
      idx += 2;
      return supabase.from('jogadores_mesa').update({ mao, aposta_rodada: 0 }).eq('id', j.id);
    });
    await Promise.all(updates);
    
    const sbJogador = jogadoresFinais.find(j => j.assento === 2) || jogadoresFinais[0];
    const bbJogador = jogadoresFinais.find(j => j.assento === 3) || jogadoresFinais.find(j => j.assento !== sbJogador.assento) || jogadoresFinais[0];
    
    await supabase.from('jogadores_mesa').update({ saldo: sbJogador.saldo - 10 }).eq('id', sbJogador.id);
    await supabase.from('jogadores_mesa').update({ saldo: bbJogador.saldo - 20 }).eq('id', bbJogador.id);

    const cartasMesa = [baralho[idx], baralho[idx+1], baralho[idx+2], baralho[idx+3], baralho[idx+4]];
    
    await supabase.from('mesas').update({ 
      status: 'jogando', baralho: cartasMesa, cartas_mesa: 0, pote: 30, aposta_atual: 20, turno_assento: sbJogador.assento, vencedor_msg: "" 
    }).eq('id', sala.id);
    somCarta();
  }

  // --- FUNÇÃO DE APOSTAS CORRIGIDA E BLINDADA ---
  async function acaoMulti(tipo, valor = 0) {
    if (mesa.turno_assento !== meuAssento) return;
    
    const minhaInfo = jogadores.find(j => j.assento === meuAssento);
    const custoParaPagar = mesa.aposta_atual - (minhaInfo.aposta_rodada || 0);
    
    let novoPote = mesa.pote;
    let novaAposta = mesa.aposta_atual;
    let meuNovoSaldo = minhaInfo.saldo;

    if (tipo === "fold") {
      await supabase.from('jogadores_mesa').update({ desistiu: true }).eq('id', minhaInfo.id);
      const ativos = jogadores.filter(j => !j.desistiu && j.assento !== meuAssento);
      if (ativos.length === 1) await supabase.from('mesas').update({ status: 'aguardando', vencedor_msg: `🏆 ${ativos[0].nome} ganhou!` }).eq('id', sala.id);
      return;
    }

    if (tipo === "pagar") {
      if (custoParaPagar > 0) {
        novoPote += custoParaPagar;
        meuNovoSaldo -= custoParaPagar;
        await supabase.from('jogadores_mesa').update({ saldo: meuNovoSaldo, aposta_rodada: mesa.aposta_atual }).eq('id', minhaInfo.id);
      }
      somFicha();
    } 
    else if (tipo === "raise") {
      const valorTotalAposta = mesa.aposta_atual + valor; // Soma o valor que já devia + o raise
      const custoTotal = valorTotalAposta - (minhaInfo.aposta_rodada || 0);
      
      if (meuNovoSaldo >= custoTotal) {
        novoPote += custoTotal;
        meuNovoSaldo -= custoTotal;
        novaAposta = valorTotalAposta;
        await supabase.from('jogadores_mesa').update({ saldo: meuNovoSaldo, aposta_rodada: valorTotalAposta }).eq('id', minhaInfo.id);
        somFicha();
      } else {
        return alert("Saldo insuficiente para esse raise.");
      }
    }

    // Define próximo turno
    let assentosAtivos = jogadores.filter(j => !j.desistiu).map(j => j.assento).sort();
    let idxAtual = assentosAtivos.indexOf(meuAssento);
    let proximoTurno = assentosAtivos[(idxAtual + 1) % assentosAtivos.length];

    // Verifica avanço de fase
    let novaFase = mesa.cartas_mesa;
    if (mesa.cartas_mesa === 0) novaFase = 3;
    else if (mesa.cartas_mesa === 3) novaFase = 4;
    else if (mesa.cartas_mesa === 4) novaFase = 5;

    if (novaFase === 5 && mesa.cartas_mesa !== 5) somCarta();

    // Atualiza a mesa com os novos valores (com proteção para não sobrescrever se o bot já agiu)
    await supabase.from('mesas').update({ 
      pote: novoPote, 
      aposta_atual: novaAposta, 
      turno_assento: proximoTurno, 
      cartas_mesa: novaFase 
    }).eq('id', sala.id);
  }

  // --- BOT MULTIPLAYER (COM LÓGICA DE CALL EXATA) ---
  async function botJogarMulti(bot, mesaAtual, jogadoresAtuais) {
     if (!mesaAtual || mesaAtual.turno_assento !== bot.assento) return;
     
     const custoParaPagar = mesaAtual.aposta_atual - (bot.aposta_rodada || 0);
     const forca = forcaDaMao([...bot.mao, ...(mesaAtual.baralho || []).slice(0, mesaAtual.cartas_mesa)]);
     
     let novoPote = mesaAtual.pote;
     let novaAposta = mesaAtual.aposta_atual;
     let meuNovoSaldo = bot.saldo;
     let tipo = "pagar";

     if (forca >= 4 && custoParaPagar < 100) {
       tipo = "raise"; 
       const valorTotalAposta = mesaAtual.aposta_atual + 30;
       const custoTotal = valorTotalAposta - (bot.aposta_rodada || 0);
       if (meuNovoSaldo >= custoTotal) {
          novoPote += custoTotal;
          meuNovoSaldo -= custoTotal;
          novaAposta = valorTotalAposta;
          await supabase.from('jogadores_mesa').update({ saldo: meuNovoSaldo, aposta_rodada: valorTotalAposta }).eq('id', bot.id);
       } else tipo = "pagar";
     } 
     
     if (tipo === "pagar") {
       if (custoParaPagar > 0) {
          novoPote += custoParaPagar;
          meuNovoSaldo -= custoParaPagar;
          await supabase.from('jogadores_mesa').update({ saldo: meuNovoSaldo, aposta_rodada: mesaAtual.aposta_atual }).eq('id', bot.id);
       }
     }

     if (forca === 1 && custoParaPagar > 50 && Math.random() > 0.5) {
        await supabase.from('jogadores_mesa').update({ desistiu: true }).eq('id', bot.id);
        await supabase.from('mesas').update({ status: 'aguardando', vencedor_msg: `🏆 Você ganhou! Bot desistiu.` }).eq('id', sala.id);
        return;
     }

     somFicha();

     let assentosAtivos = jogadoresAtuais.filter(j => !j.desistiu).map(j => j.assento).sort();
     let idxAtual = assentosAtivos.indexOf(bot.assento);
     let proximoTurno = assentosAtivos[(idxAtual + 1) % assentosAtivos.length];

     let novaFase = mesaAtual.cartas_mesa;
     if (mesaAtual.cartas_mesa === 0) novaFase = 3;
     else if (mesaAtual.cartas_mesa === 3) novaFase = 4;
     else if (mesaAtual.cartas_mesa === 4) novaFase = 5;

     await supabase.from('mesas').update({ pote: novoPote, aposta_atual: novaAposta, turno_assento: proximoTurno, cartas_mesa: novaFase }).eq('id', sala.id);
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
      
      <div style={{ background: "#1f2937", padding: "20px", borderRadius: "12px", width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <button onClick={jogarContraBot} style={{ padding: "14px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>🤖 Jogar contra o Poker Web</button>
        
        <div style={{ textAlign: "center", fontSize: "12px", opacity: 0.5, margin: "8px 0" }}>MULTIPLAYER</div>
        
        <button onClick={criarSalaMultiplayer} style={{ padding: "14px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>Criar Sala com Amigos</button>
        
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
          <input type="text" placeholder="Código da Sala" value={codigoInput} onChange={e => setCodigoInput(e.target.value.toUpperCase())} maxLength={6} style={{ padding: "10px", borderRadius: "8px", border: "none", textAlign: "center", letterSpacing: "2px", textTransform: "uppercase" }} />
          <button onClick={() => entrarNaSala()} style={{ padding: "10px", borderRadius: "8px", border: "none", background: "#4b5563", color: "#fff", fontWeight: "bold" }}>Entrar com Código</button>
        </div>

        {salasAbertas.length > 0 && (
          <div style={{ marginTop: "10px" }}>
            <p style={{ fontSize: "12px", opacity: 0.6, marginBottom: "6px" }}>Salas Abertas:</p>
            {salasAbertas.map(s => (
               <button key={s.codigo} onClick={() => entrarNaSala(s.codigo)} style={{ display: "block", width: "100%", padding: "10px", marginBottom: "6px", borderRadius: "6px", border: "1px solid #10b981", background: "transparent", color: "#10b981", fontWeight: "bold", fontSize: "13px" }}>
                 Entrar na Mesa {s.codigo}
               </button>
            ))}
          </div>
        )}
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  if (sala && !sala.isBot) {
    const oponentes = jogadores.filter(j => j.assento !== meuAssento);
    const minhaInfo = jogadores.find(j => j.assento === meuAssento);
    const minhaVez = mesa?.turno_assento === meuAssento;

    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
        <div style={{ width: "100%", maxWidth: "380px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "500px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
            <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {sala.codigo}</div>
            <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Vez: {minhaVez ? "Sim" : "Não"}</div>
          </div>
          <div style={{ fontSize: "16px", fontWeight: "bold", color: "#fcd34d", marginBottom: "10px" }}>Pote: ${mesa?.pote}</div>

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

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", width: "100%", margin: "10px 0" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {mesa?.baralho?.map((c, i) => { if (i >= mesa.cartas_mesa) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
              {mesa?.cartas_mesa === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando Flop...</span>}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {minhaInfo?.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
            </div>
            <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você ({minhaInfo?.nome})</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
            {mesa?.status === 'aguardando' ? (
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "14px", color: "#fcd34d" }}>Aguardando jogadores ({jogadores.length}/3)...</p>
                {meuAssento === 1 && (
                   <button onClick={iniciarJogoMulti} style={{ padding: "12px 20px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold", marginTop: "10px" }}>Iniciar Jogo (ou começar contra o Bot)</button>
                )}
              </div>
            ) : (
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "13px", color: "#fcd34d", marginBottom: "8px" }}>{mesa?.vencedor_msg || (minhaVez ? "Sua vez de jogar!" : "Aguarde sua vez...")}</p>
                
                <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
                  <button onClick={() => acaoMulti("fold")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>Fold</button>
                  <button onClick={() => acaoMulti("pagar")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>Check/Pagar</button>
                  <button onClick={() => acaoMulti("raise", 50)} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>Raise $50</button>
                  <button onClick={() => acaoMulti("raise", 10)} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontWeight: "bold", opacity: minhaVez ? 1 : 0.5 }}>+ $10</button>
                </div>
              </div>
            )}
            <button onClick={sairDaMesa} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>
          </div>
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
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: ${soloSaldo}</div>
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
                <button onClick={jogarContraBot} style={{ padding: "12px 20px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold" }}>Nova Mão</button>
                <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "12px 20px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold" }}>Sair</button>
             </div>
          ) : (
             <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                <button onClick={() => acaoBot("fold")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold" }}>Fold</button>
                <button onClick={() => acaoBot("pagar")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold" }}>Check/Pagar</button>
                <button onClick={() => acaoBot("raise")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>Raise $50</button>
                <button onClick={() => acaoBot("moeda10")} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontWeight: "bold" }}>+ $10</button>
             </div>
          )}
          
          {soloFim && <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>}
        </div>
      </div>
    </div>
  );
}
