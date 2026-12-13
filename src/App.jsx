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
  const [saldoAtual, setSaldoAtual] = useState(0);
  const [acaoPendente, setAcaoPendente] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setTela("auth"); }
    });
    
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) { setUsuario(session.user); buscarJogador(session.user); }
      else { setUsuario(null); setTela("auth"); setSala(null); localStorage.removeItem("poker_sessao"); }
    });

    return () => { authListener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (tela === "lobby" && jogadorId) {
      const sessaoSalva = localStorage.getItem("poker_sessao");
      if (sessaoSalva) {
        const { mesaId, assento, expiraEm } = JSON.parse(sessaoSalva);
        if (Date.now() < expiraEm) {
          supabase.from('mesas').select('*').eq('id', mesaId).single().then(({ data: m }) => {
            if (m && m.status !== 'finalizada') {
              setSala({ id: mesaId, codigo: m.codigo });
              setMeuAssento(assento);
              setTela("mesa");
            } else {
              localStorage.removeItem("poker_sessao");
            }
          });
        } else {
          localStorage.removeItem("poker_sessao");
        }
      }
    }
  }, [tela, jogadorId]);

  async function buscarJogador(authUser) {
    try {
      let { data } = await supabase.from('jogadores').select('id, saldo').eq('auth_id', authUser.id).single();
      if (!data) {
        const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
        const { data: novo } = await supabase.from('jogadores').insert([{ auth_id: authUser.id, nome: nomePadrao, saldo: 0 }]).select().single();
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
    localStorage.removeItem("poker_sessao");
    setUsuario(null); setJogadorId(null); setTela("auth"); setSala(null);
  }

  async function jogarPokerWeb() {
    try {
      const { data: mesas } = await supabase.from('mesas').select('*').eq('status', 'aguardando').order('criada_em', { ascending: true });
      let mesaEscolhida = mesas && mesas.length > 0 ? mesas[0] : null;

      if (!mesaEscolhida) {
        const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
        const { data: novaMesa } = await supabase.from('mesas').insert([{ codigo, status: 'aguardando', pote: 0, cartas_mesa: 0, aposta_atual: 0, turno_assento: 2 }]).select().single();
        mesaEscolhida = novaMesa;
        
        await supabase.from('jogadores_mesa').insert([{ 
          mesa_id: novaMesa.id, jogador_id: null, nome: "Master", assento: 1, is_bot: true, is_admin: true, saldo: 999999 
        }]);
      }

      const { data: jAtuais } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', mesaEscolhida.id);
      if (jAtuais.length >= 4) return alert("Mesa cheia.");

      let assento = 2;
      while (jAtuais.some(j => j.assento === assento)) assento++;

      await supabase.from('jogadores_mesa').insert([{ 
        mesa_id: mesaEscolhida.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: assento, is_bot: false, saldo: 100
      }]);

      setSala({ id: mesaEscolhida.id, codigo: mesaEscolhida.codigo });
      setMeuAssento(assento);
      
      localStorage.setItem("poker_sessao", JSON.stringify({ 
        mesaId: mesaEscolhida.id, 
        assento: assento, 
        expiraEm: Date.now() + 10 * 60 * 1000 
      }));

      setTela("mesa");
    } catch (err) { alert("Erro: " + err.message); }
  }

  async function sairDaMesa() {
    if (sala) {
      await supabase.from('jogadores_mesa').delete().eq('mesa_id', sala.id).eq('jogador_id', jogadorId);
    }
    localStorage.removeItem("poker_sessao");
    setSala(null); setTela("lobby"); setMesa(null); setJogadores([]); setMeuAssento(null);
  }

  // SINCRONIZAÇÃO SIMPLIFICADA (EVITA LOOP)
  useEffect(() => {
    if (!sala) return;
    
    // Busca inicial
    async function carregarDados() {
      const { data: m } = await supabase.from('mesas').select('*').eq('id', sala.id).single();
      if (m) setMesa(m);
      
      const { data: js } = await supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id).order('assento');
      if (js) setJogadores(js);
      
      if (jogadorId) {
        const { data: jog } = await supabase.from('jogadores').select('saldo').eq('id', jogadorId).single();
        if (jog) setSaldoAtual(jog.saldo);
      }
    }
    carregarDados();

    // Listener em tempo real
    const channel = supabase.channel(`mesa_${sala.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mesas', filter: `id=eq.${sala.id}` }, (payload) => {
        setMesa(payload.new);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_mesa', filter: `mesa_id=eq.${sala.id}` }, () => {
        supabase.from('jogadores_mesa').select('*').eq('mesa_id', sala.id).order('assento').then(({ data }) => {
          if (data) setJogadores(data);
        });
      })
      .subscribe();
      
    return () => { supabase.removeChannel(channel); };
  }, [sala, jogadorId]);

  async function iniciarRodada() {
    setAcaoPendente(true);
    const baralho = criarBaralho();
    let idx = 0;
    const updates = jogadores.map(j => {
      const mao = [baralho[idx], baralho[idx + 1]];
      idx += 2;
      return supabase.from('jogadores_mesa').update({ mao, desistiu: false, aposta_rodada: 0 }).eq('id', j.id);
    });
    await Promise.all(updates);
    
    await supabase.from('mesas').update({ 
      status: 'jogando', baralho: baralho.slice(idx, idx+5), cartas_mesa: 0, pote: 5, aposta_atual: 5, turno_assento: 2 
    }).eq('id', sala.id);
    somCarta();
    setAcaoPendente(false);
  }

  async function finalizarJogo() {
    const master = jogadores.find(j => j.assento === 1);
    const jogador2 = jogadores.find(j => j.assento === 2);
    if (!master || !jogador2) return;

    const cartasJ = [...jogador2.mao, ...mesa.baralho.slice(0, 5)];
    const resJ = avaliarMao(cartasJ);
    const cartasB = [...master.mao, ...mesa.baralho.slice(0, 5)];
    const resB = avaliarMao(cartasB);

    let mensagemVitoria = "";
    let jogadorGanhou = false;

    if (resJ.forca > resB.forca) jogadorGanhou = true;
    else if (resB.forca > resJ.forca) jogadorGanhou = false;
    else {
      for (let i = 0; i < Math.min(resJ.desempate.length, resB.desempate.length); i++) {
        if (resJ.desempate[i] > resB.desempate[i]) { jogadorGanhou = true; break; }
        if (resB.desempate[i] > resJ.desempate[i]) { jogadorGanhou = false; break; }
      }
    }

    if (jogadorGanhou) {
      mensagemVitoria = `🏆 Você ganhou com ${resJ.nome}!`;
      const { data: jog } = await supabase.from('jogadores').select('saldo').eq('id', jogadorId).single();
      if (jog) {
        const novoSaldo = jog.saldo + mesa.pote;
        await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId);
        setSaldoAtual(novoSaldo);
      }
    } else {
      mensagemVitoria = `❌ Master ganhou com ${resB.nome}.`;
    }

    await supabase.from('mesas').update({ status: 'finalizada', vencedor_msg: mensagemVitoria, turno_assento: 0 }).eq('id', sala.id);
  }

  async function acao(tipo, valor = 0) {
    if (acaoPendente) return;
    setAcaoPendente(true);

    try {
      if (mesa.turno_assento !== meuAssento) throw new Error("Não é sua vez!");
      const minhaInfo = jogadores.find(j => j.assento === meuAssento);
      
      let custo = 0;
      if (tipo === "pagar") custo = mesa.aposta_atual - (minhaInfo.aposta_rodada || 0);
      if (tipo === "raise") custo = valor;
      if (tipo === "moeda5") custo = 5;

      if (saldoAtual < custo) throw new Error("Saldo insuficiente.");

      await supabase.from('jogadores').update({ saldo: saldoAtual - custo }).eq('id', jogadorId);
      setSaldoAtual(saldoAtual - custo);
      
      await supabase.from('jogadores_mesa').update({ aposta_rodada: tipo === "pagar" ? mesa.aposta_atual : valor }).eq('id', minhaInfo.id);
      
      let prox = 1;
      
      let novaFase = mesa.cartas_mesa;
      if (tipo === "pagar" && mesa.cartas_mesa === 0) novaFase = 0;
      else if (tipo === "pagar" && mesa.cartas_mesa === 3) novaFase = 3;
      else if (tipo === "pagar" && mesa.cartas_mesa === 4) novaFase = 4;

      if (mesa.cartas_mesa === 4 && tipo === "pagar") {
        await supabase.from('mesas').update({ pote: mesa.pote + custo, aposta_atual: 0, turno_assento: prox, cartas_mesa: 4 }).eq('id', sala.id);
        setAcaoPendente(false);
        return;
      }

      await supabase.from('mesas').update({ pote: mesa.pote + custo, aposta_atual: tipo === "pagar" ? 0 : valor, turno_assento: prox, cartas_mesa: novaFase }).eq('id', sala.id);
    } catch (err) {
      alert(err.message);
    } finally {
      setAcaoPendente(false);
    }
  }

  // --- LÓGICA DO BOT (MASTER) ---
  useEffect(() => {
    if (!sala || !mesa || mesa.status !== 'jogando') return;
    if (mesa.turno_assento === 1) {
      setTimeout(async () => {
        const botInfo = jogadores.find(j => j.assento === 1);
        if (!botInfo) return;
        
        const forca = forcaDaMao([...botInfo.mao, ...mesa.baralho.slice(0, mesa.cartas_mesa)]);
        let tipoAcao = "pagar";
        let valorAposta = 0;
        let custo = mesa.aposta_atual - (botInfo.aposta_rodada || 0);

        if (forca >= 3) { tipoAcao = "raise"; valorAposta = mesa.aposta_atual + 20; }
        else if (forca === 2) { tipoAcao = "pagar"; }
        else {
          if (Math.random() < 0.10 && mesa.aposta_atual < 20) { tipoAcao = "raise"; valorAposta = mesa.aposta_atual + 10; }
          else if (mesa.aposta_atual > 20) { tipoAcao = "fold"; }
          else { tipoAcao = "pagar"; }
        }

        if (tipoAcao === "fold") {
          await supabase.from('jogadores_mesa').update({ desistiu: true }).eq('id', botInfo.id);
          let prox = 2;
          await supabase.from('mesas').update({ turno_assento: prox, status: 'finalizada', vencedor_msg: "🤖 Master desistiu! Você ganhou o pote." }).eq('id', sala.id);
          
          const { data: jog } = await supabase.from('jogadores').select('saldo').eq('id', jogadorId).single();
          if (jog) {
            const novoSaldo = jog.saldo + mesa.pote;
            await supabase.from('jogadores').update({ saldo: novoSaldo }).eq('id', jogadorId);
            setSaldoAtual(novoSaldo);
          }
          somVitoria();
          return;
        }

        if (botInfo.saldo >= custo) {
          await supabase.from('jogadores_mesa').update({ saldo: botInfo.saldo - custo, aposta_rodada: tipoAcao === "pagar" ? mesa.aposta_atual : valorAposta }).eq('id', botInfo.id);
          
          let prox = 2;
          
          let novaFase = mesa.cartas_mesa;
          if (mesa.cartas_mesa === 0) novaFase = 3;
          else if (mesa.cartas_mesa === 3) novaFase = 4;
          else if (mesa.cartas_mesa === 4) novaFase = 5;

          if (novaFase === 5) {
             await supabase.from('mesas').update({ pote: mesa.pote + custo, aposta_atual: 0, turno_assento: prox, cartas_mesa: 5 }).eq('id', sala.id);
             await finalizarJogo();
             return;
          }

          await supabase.from('mesas').update({ pote: mesa.pote + custo, aposta_atual: tipoAcao === "pagar" ? 0 : valorAposta, turno_assento: prox, cartas_mesa: novaFase }).eq('id', sala.id);
          somFicha();
        } else {
          await supabase.from('jogadores_mesa').update({ desistiu: true }).eq('id', botInfo.id);
          await supabase.from('mesas').update({ turno_assento: 2 }).eq('id', sala.id);
        }
      }, 2000); 
    }
  }, [mesa?.turno_assento, sala, mesa?.cartas_mesa]);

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

  const minhaInfo = jogadores.find(j => j.assento === meuAssento);
  const minhaVez = mesa?.turno_assento === meuAssento;
  
  const oponentes = jogadores.filter(j => j.assento !== meuAssento && j.assento !== 1);
  const master = jogadores.find(j => j.assento === 1);

  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px", fontFamily: "sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "400px", background: "#14532d", border: "6px solid #78350f", borderRadius: "40px", padding: "12px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", minHeight: "520px" }}>
        
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "0 10px" }}>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#fcd34d" }}>Mesa: {sala?.codigo}</div>
          <div style={{ fontSize: "12px", fontWeight: "bold", color: "#10b981" }}>Saldo: ${saldoAtual.toFixed(2)}</div>
        </div>
        
        <div style={{ fontSize: "14px", fontWeight: "bold", color: "#fcd34d" }}>Pote: ${mesa?.pote}</div>

        <div style={{ position: "relative", width: "100%", height: "300px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
          
          {master && (
            <div style={{ position: "absolute", top: "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
              <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {master.nome}</div>
              <div style={{ display: "flex", gap: "2px" }}>
                {master.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={mesa?.status === 'finalizada' || mesa?.cartas_mesa === 5} />)}
              </div>
            </div>
          )}

          {oponentes.map((op, index) => {
            const isLeft = index === 0;
            return (
              <div key={op.id} style={{ position: "absolute", top: "50%", transform: "translateY(-50%)", left: isLeft ? "0px" : "auto", right: isLeft ? "auto" : "0px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                <div style={{ fontSize: "10px", opacity: 0.8 }}>👤 {op.nome}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  {op.mao?.map((c, i) => <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={mesa?.status === 'finalizada' || mesa?.cartas_mesa === 5} />)}
                </div>
              </div>
            );
          })}

          <div style={{ display: "flex", gap: "4px", background: "rgba(0,0,0,0.2)", padding: "10px", borderRadius: "12px", zIndex: 10 }}>
            {mesa?.baralho?.map((c, i) => { if (i >= mesa.cartas_mesa) return null; return <Carta key={i} valor={c.valor} naipe={c.naipe} cor={c.cor} pequena virada={true} />; })}
            {mesa?.cartas_mesa === 0 && <span style={{ fontSize: "10px", opacity: 0.5 }}>Aguardando...</span>}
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
               <button onClick={iniciarRodada} disabled={acaoPendente} style={{ padding: "12px 24px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold", fontSize: "16px" }}>{acaoPendente ? "Carregando..." : "Nova Rodada"}</button>
             </div>
          ) : mesa?.status === 'finalizada' ? (
             <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "14px", color: "#fcd34d", fontWeight: "bold", marginBottom: "8px" }}>{mesa?.vencedor_msg}</p>
                <button onClick={iniciarRodada} disabled={acaoPendente} style={{ padding: "12px 24px", borderRadius: "20px", background: "#10b981", color: "#fff", border: "none", fontWeight: "bold", fontSize: "16px" }}>{acaoPendente ? "Carregando..." : "Nova Rodada"}</button>
             </div>
          ) : (
             <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "12px", color: "#fcd34d", marginBottom: "8px" }}>{minhaVez ? "Sua vez!" : "Aguarde..."}</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                  <button onClick={() => acao("fold")} disabled={!minhaVez || acaoPendente} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold" }}>Fold</button>
                  <button onClick={() => acao("pagar")} disabled={!minhaVez || acaoPendente} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #9ca3af", background: "transparent", color: "#9ca3af", fontWeight: "bold" }}>Check/Pagar</button>
                  <button onClick={() => acao("raise", 50)} disabled={!minhaVez || acaoPendente} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>Raise $50</button>
                  <button onClick={() => acao("moeda5")} disabled={!minhaVez || acaoPendente} style={{ padding: "10px 16px", borderRadius: "20px", border: "1px solid #eab308", background: "transparent", color: "#eab308", fontWeight: "bold" }}>🪙 +$5</button>
                </div>
             </div>
          )}
          <button onClick={sairDaMesa} style={{ padding: "8px 16px", borderRadius: "20px", background: "#ef4444", color: "#fff", border: "none", fontWeight: "bold", fontSize: "12px", marginTop: "10px" }}>Sair da Mesa</button>
        </div>
      </div>
    </div>
  );
}
