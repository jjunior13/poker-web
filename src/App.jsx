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
  const [mesa, setMesa] = useState(null);
  const [jogadores, setJogadores] = useState([]);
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

    return () => { authListener.subscription.unsubscribe(); };
  }, []);

  async function buscarJogador(authUser) {
    try {
      let { data } = await supabase.from('jogadores').select('id, saldo').eq('auth_id', authUser.id).single();
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 0 }]).select().single();
        if (novo) setJogadorId(novo.id);
      } else { 
        setJogadorId(data.id); 
      }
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

  // --- JOGAR POKER WEB (CRIA MESA E BOT) ---
  async function jogarPokerWeb() {
    try {
      const { data: mesas } = await supabase.from('mesas').select('*').eq('status', 'aguardando').order('criada_em', { ascending: true });
      let mesaEscolhida = mesas && mesas.length > 0 ? mesas[0] : null;

      if (!mesaEscolhida) {
        const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
        const { data: novaMesa } = await supabase.from('mesas').insert([{ codigo, status: 'jogando', pote: 0, cartas_mesa: 0, aposta_atual: 0, turno_assento: 2 }]).select().single();
        mesaEscolhida = novaMesa;
        
        // Cria o Bot Master no assento 1
        await supabase.from('jogadores_mesa').insert([{ 
          mesa_id: novaMesa.id, jogador_id: null, nome: "Master", assento: 1, is_bot: true, is_admin: true, saldo: 999999 
        }]);
      }

      const { data: jAtuais } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', mesaEscolhida.id);
      if (jAtuais.length >= 4) return alert("Mesa cheia.");

      let assento = 2;
      while (jAtuais.some(j => j.assento === assento)) assento++;

      await supabase.from('jogadores_mesa').insert([{ 
        mesa_id: mesaEscolhida.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: assento, is_bot: false 
      }]);

      setSala({ id: mesaEscolhida.id, codigo: mesaEscolhida.codigo });
      setMeuAssento(assento);
      setTela("mesa");
    } catch (err) { alert("Erro: " + err.message); }
  }

  // --- SINCRONIZAÇÃO ---
  useEffect(() => {
    if (!sala) return;
    async function syncData() {
      const { data: m } = await supabase.from('mesas').select('*').eq('id', sala.id).single();
      if (m) setMesa(m);
      const { data: js } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id).order('assento');
      if (js) setJogadores(js);
    }
    syncData();
    const channel = supabase.channel(`mesa_${sala.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mesas', filter: `id=eq.${sala.id}` }, () => syncData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_mesa', filter: `mesa_id=eq.${sala.id}` }, () => syncData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [sala]);

  // --- INICIAR RODADA (BOT DISTRIBUI) ---
  async function iniciarRodada() {
    const baralho = criarBaralho();
    let idx = 0;
    const updates = jogadores.map(j => {
      const mao = [baralho[idx], baralho[idx + 1]];
      idx += 2;
      return supabase.from('jogadores_mesa').update({ mao, desistiu: false, aposta_rodada: 0 }).eq('id', j.id);
    });
    await Promise.all(updates);
    
    await supabase.from('mesas').update({ 
      status: 'jogando', baralho: baralho.slice(idx, idx+5), cartas_mesa: 0, pote: 30, aposta_atual: 20, turno_assento: 2 
    }).eq('id', sala.id);
    somCarta();
  }

  // --- AÇÕES DO JOGADOR ---
  async function acao(tipo, valor = 0) {
    if (mesa.turno_assento !== meuAssento) return alert("Não é sua vez!");
    const minhaInfo = jogadores.find(j => j.assento === meuAssento);
    
    let custo = 0;
    if (tipo === "pagar") custo = mesa.aposta_atual - (minhaInfo.aposta_rodada || 0);
    if (tipo === "raise") custo = valor;

    if (minhaInfo.saldo < custo) return alert("Saldo insuficiente.");

    await supabase.from('jogadores_mesa').update({ saldo: minhaInfo.saldo - custo, aposta_rodada: tipo === "pagar" ? mesa.aposta_atual : valor }).eq('id', minhaInfo.id);
    
    let prox = mesa.turno_assento + 1;
    if (prox > 4 || !jogadores.some(j => j.assento === prox)) prox = 1;
    
    let novaFase = mesa.cartas_mesa;
    if (tipo === "pagar" && mesa.cartas_mesa === 0) novaFase = 3;
    else if (tipo === "pagar" && mesa.cartas_mesa === 3) novaFase = 4;
    else if (tipo === "pagar" && mesa.cartas_mesa === 4) novaFase = 5;

    await supabase.from('mesas').update({ pote: mesa.pote + custo, aposta_atual: tipo === "pagar" ? 0 : valor, turno_assento: prox, cartas_mesa: novaFase }).eq('id', sala.id);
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

  if (tela === "lobby") return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <Logo size={80} />
      <p style={{ margin: "16px 0", fontSize: "14px", opacity: 0.8 }}>Olá, {usuario.user_metadata?.nome || usuario.email}</p>
      <div style={{ background: "#1f2937", padding: "20px", borderRadius: "12px", width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" }}>
        <button onClick={jogarPokerWeb} style={{ width: "100%", padding: "16px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #10b981, #047857)", color: "#fff", fontWeight: "bold", fontSize: "18px" }}>🃏 Jogar Poker Web</button>
      </div>
      <button onClick={deslogar} style={{ marginTop: "20px", background: "none", border: "none", color: "#ef4444", textDecoration: "underline" }}>Sair da conta</button>
    </div>
  );

  // TELA DA MESA MULTIPLAYER
  const minhaInfo = jogadores.find(j => j.assento === meuAssento);
  const minhaVez = mesa?.turno_assento === meuAssento;
  const oponentes = jogadores.filter(j => j.assento !== meuAssento);

  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "400px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "520px" }}>
        
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {sala?.codigo}</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: ${minhaInfo?.saldo.toFixed(2)}</div>
        </div>
        <div style={{ fontSize: "14px", fontWeight: "bold", color: "#fcd34d" }}>Pote: ${mesa?.pote}</div>

        {/* JOGADORES NOS CANTOS */}
        <div style={{ position: "relative", width: "100%", height: "250px", display: "flex", justifyContent: "center", alignItems: "center" }}>
          
          {/* CARTAS DA MESA NO CENTRO */}
          <div style={{ display: "flex", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px" }}>
            {mesa?.baralho?.map((c, i) => { if (i >= mesa.cartas_mesa) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
            {mesa?.cartas_mesa === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando...</span>}
          </div>

          {/* OPONENTES NAS LATERAIS */}
          {oponentes.map((op, index) => {
            const isLeft = op.assento % 2 === 0;
            return (
              <div key={op.id} style={{ position: "absolute", top: "20px", left: isLeft ? "10px" : "auto", right: isLeft ? "auto" : "10px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {op.nome}</div>
                <div style={{ display: "flex", gap: "2px" }}>
                  {op.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={mesa?.cartas_mesa === 5} />)}
                </div>
              </div>
            );
          })}
        </div>

        {/* MINHAS CARTAS EMBAIXO */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            {minhaInfo?.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} virada={true} />)}
          </div>
          <div style={{ fontSize: "11px", opacity: 0.7 }}>👤 Você ({minhaInfo?.nome})</div>
        </div>

        {/* BOTÕES DE AÇÃO */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%", marginTop: "auto" }}>
          {mesa?.status === 'aguardando' ? (
             <div style={{ textAlign: "center" }}>
               <p style={{ fontSize: "12px", color: "#fcd34d" }}>Aguardando jogadores...</p>
               {meuAssento === 1 && <button onClick={iniciarRodada} style={{ padding: "10px 20px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold", marginTop: "10px" }}>Iniciar Rodada</button>}
             </div>
          ) : (
             <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "12px", color: "#fcd34d", marginBottom: "8px" }}>{minhaVez ? "Sua vez!" : "Aguarde..."}</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                  <button onClick={() => acao("fold")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold" }}>Fold</button>
                  <button onClick={() => acao("pagar")} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold" }}>Check/Pagar</button>
                  <button onClick={() => acao("raise", 50)} disabled={!minhaVez} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>Raise $50</button>
                </div>
                {/* BOTÃO DE INICIAR NOVA RODADA (APARECE QUANDO ACABA) */}
                <button onClick={iniciarRodada} style={{ marginTop: "10px", padding: "10px 20px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold" }}>Iniciar Nova Rodada</button>
             </div>
          )}
          <button onClick={() => { setSala(null); setTela("lobby"); }} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>
        </div>
      </div>
    </div>
  );
}
