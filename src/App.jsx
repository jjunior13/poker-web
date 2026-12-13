import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import Carta from "./Carta";
import { criarBaralho, avaliarMao, somCarta, somFicha, somVitoria } from "./poker";
import { QRCodeSVG } from "qrcode.react";

const PIX_COPIA_E_COLA = "00020101021226860014BR.GOV.BCB.PIX2564qrpix.bradesco.com.br/qr/v2/31f98dc7-5bae-4c61-8a7e-109d8ef00a5f5204000053039865802BR5924JOSE FILGUEIRAS CARNEIRO6013IGUABA GRANDE62070503***63042FBF";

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

  // Depósito
  const [nomePagador, setNomePagador] = useState("");
  const [valorDeposito, setValorDeposito] = useState(5);
  const [qrCodeGerado, setQrCodeGerado] = useState(false);

  // Admin
  const [abaAdmin, setAbaAdmin] = useState("pendentes");
  const [depositosPendentes, setDepositosPendentes] = useState([]);
  const [depositosHistorico, setDepositosHistorico] = useState([]);

  // Jogo
  const [soloMaoJogador, setSoloMaoJogador] = useState([]);
  const [soloMaoBot, setSoloMaoBot] = useState([]);
  const [soloMesa, setSoloMesa] = useState([]);
  const [soloFase, setSoloFase] = useState(0);
  const [soloPote, setSoloPote] = useState(0);
  const [soloAposta, setSoloAposta] = useState(0);
  const [soloMsg, setSoloMsg] = useState("");
  const [soloFim, setSoloFim] = useState(false);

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

  // Carrega depósitos quando o Admin entra na tela
  useEffect(() => {
    if (!isAdmin || tela !== "admin") return;
    const buscarDados = async () => {
      const { data: pendentes } = await supabase.from('depositos').select('*, jogadores(nome)').eq('status', 'pendente').order('criado_em', { ascending: false });
      if (pendentes) setDepositosPendentes(pendentes);
      
      const { data: historico } = await supabase.from('depositos').select('*, jogadores(nome)').eq('status', 'aprovado').order('criado_em', { ascending: false }).limit(20);
      if (historico) setDepositosHistorico(historico);
    };
    buscarDados();
    const sub = supabase.channel('depositos').on('postgres_changes', { event: '*', schema: 'public', table: 'depositos' }, () => buscarDados()).subscribe();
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

  // --- GERAR DEPÓSITO ---
  async function gerarDeposito() {
    if (!nomePagador.trim()) return alert("Por favor, preencha seu nome completo.");
    if (valorDeposito < 1) return alert("O valor mínimo é R$ 1,00.");

    const { error } = await supabase.from('depositos').insert([{ 
      jogador_id: jogadorId, 
      nome_pagador: nomePagador, 
      valor: valorDeposito, 
      status: 'pendente' 
    }]);

    if (error) return alert("Erro ao registrar depósito.");
    setQrCodeGerado(true);
  }

  // --- APROVAR DEPÓSITO (ADMIN) ---
  async function aprovarDeposito(dep) {
    await supabase.from('depositos').update({ status: 'aprovado' }).eq('id', dep.id);
    const { data: jog } = await supabase.from('jogadores').select('saldo').eq('id', dep.jogador_id).single();
    if (jog) {
      await supabase.from('jogadores').update({ saldo: jog.saldo + dep.valor + 100 }).eq('id', dep.jogador_id);
    }
    alert("Depósito aprovado! R$ " + dep.valor.toFixed(2) + " + Bônus de R$ 100,00 creditados.");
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
        
        <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
          <button onClick={() => setAbaAdmin("pendentes")} style={{ flex: 1, padding: "10px", background: abaAdmin === "pendentes" ? "#10b981" : "#1f2937", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold" }}>Pendentes</button>
          <button onClick={() => setAbaAdmin("historico")} style={{ flex: 1, padding: "10px", background: abaAdmin === "historico" ? "#10b981" : "#1f2937", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold" }}>Histórico</button>
        </div>

        {abaAdmin === "pendentes" && (
          <div>
            <h3 style={{ color: "#fcd34d" }}>Depósitos Pendentes</h3>
            {depositosPendentes.length === 0 && <p>Nenhum depósito pendente.</p>}
            {depositosPendentes.map(dep => (
              <div key={dep.id} style={{ background: "#1f2937", padding: "12px", borderRadius: "8px", marginBottom: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: "bold" }}>{dep.jogadores?.nome || dep.nome_pagador}</span>
                  <span style={{ color: "#10b981", fontWeight: "bold" }}>R$ {dep.valor.toFixed(2)}</span>
                </div>
                <span style={{ fontSize: "11px", opacity: 0.6 }}>Data: {new Date(dep.criado_em).toLocaleString('pt-BR')}</span>
                <button onClick={() => aprovarDeposito(dep)} style={{ padding: "8px", background: "#10b981", color: "#fff", border: "none", borderRadius: "6px", fontWeight: "bold" }}>Aprovar e Creditar Saldo + Bônus</button>
              </div>
            ))}
          </div>
        )}

        {abaAdmin === "historico" && (
          <div>
            <h3 style={{ color: "#fcd34d" }}>Histórico de Aprovações</h3>
            {depositosHistorico.length === 0 && <p>Nenhum depósito aprovado ainda.</p>}
            {depositosHistorico.map(dep => (
              <div key={dep.id} style={{ background: "#1f2937", padding: "12px", borderRadius: "8px", marginBottom: "10px", display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: "bold" }}>{dep.jogadores?.nome || dep.nome_pagador}</span>
                  <span style={{ color: "#10b981", fontWeight: "bold" }}>R$ {dep.valor.toFixed(2)}</span>
                </div>
                <span style={{ fontSize: "11px", opacity: 0.6 }}>Aprovado em: {new Date(dep.criado_em).toLocaleString('pt-BR')}</span>
              </div>
            ))}
          </div>
        )}

        <button onClick={() => setTela("lobby")} style={{ marginTop: "20px", width: "100%", padding: "12px", background: "#3b82f6", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "bold" }}>Voltar ao Lobby</button>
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

        <button onClick={() => { setTela("deposito"); setQrCodeGerado(false); }} style={{ width: "100%", padding: "12px", borderRadius: "8px", border: "1px solid #3b82f6", background: "transparent", color: "#3b82f6", fontWeight: "bold" }}>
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
        
        <div style={{ background: "#1f2937", border: "1px solid #10b981", padding: "10px", borderRadius: "8px", marginBottom: "20px", textAlign: "center", maxWidth: "320px" }}>
          <p style={{ margin: 0, fontSize: "13px", color: "#10b981", fontWeight: "bold" }}>🎁 BÔNUS DE BOAS-VINDAS</p>
          <p style={{ margin: "4px 0 0 0", fontSize: "12px", color: "#d1d5db" }}>Deposite qualquer valor (mín. R$ 1) e ganhe <strong>R$ 100,00</strong> em fichas de bônus!</p>
        </div>

        {!qrCodeGerado ? (
          <div style={{ width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <label style={{ fontSize: "12px", opacity: 0.7 }}>Nome completo do pagador:</label>
            <input type="text" placeholder="Digite seu nome completo" value={nomePagador} onChange={e => setNomePagador(e.target.value)} style={{ padding: "12px", borderRadius: "8px", border: "none", fontSize: "14px" }} />
            <label style={{ fontSize: "12px", opacity: 0.7, marginTop: "8px" }}>Escolha o valor do depósito:</label>
            <div style={{ display: "flex", gap: "8px", justifyContent: "space-between" }}>
              {[1, 5, 10, 20].map(v => (
                <button key={v} onClick={() => setValorDeposito(v)} style={{ flex: 1, padding: "12px", borderRadius: "8px", border: valorDeposito === v ? "2px solid #10b981" : "1px solid #374151", background: valorDeposito === v ? "#10b98120" : "transparent", color: valorDeposito === v ? "#10b981" : "#fff", fontWeight: "bold", fontSize: "14px" }}>R$ {v}</button>
              ))}
            </div>
            <button onClick={gerarDeposito} style={{ marginTop: "16px", padding: "14px", borderRadius: "8px", border: "none", background: "#10b981", color: "#fff", fontWeight: "bold", fontSize: "16px" }}>Gerar QR Code de Pagamento</button>
            <button onClick={() => setTela("lobby")} style={{ padding: "10px", background: "transparent", border: "1px solid #ef4444", color: "#ef4444", borderRadius: "8px" }}>Voltar</button>
          </div>
        ) : (
          <div style={{ width: "100%", maxWidth: "320px", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
            <p style={{ fontSize: "14px", textAlign: "center" }}>Escaneie o QR Code com o app do seu banco ou copie o código abaixo:</p>
            <div style={{ background: "#fff", padding: "16px", borderRadius: "12px" }}><QRCodeSVG value={PIX_COPIA_E_COLA} size={200} /></div>
            <textarea readOnly value={PIX_COPIA_E_COLA} style={{ width: "100%", height: "80px", padding: "10px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "10px", resize: "none" }} />
            <button onClick={() => { navigator.clipboard.writeText(PIX_COPIA_E_COLA); alert("Código Pix copiado!"); }} style={{ width: "100%", padding: "12px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold" }}>📋 Copiar Código Pix</button>
            <p style={{ fontSize: "11px", color: "#fcd34d", textAlign: "center" }}>Após pagar, aguarde a confirmação do administrador. O saldo e o bônus serão creditados em instantes.</p>
            <button onClick={() => setTela("lobby")} style={{ padding: "10px", background: "transparent", border: "1px solid #ef4444", color: "#ef4444", borderRadius: "8px", width: "100%" }}>Voltar ao Lobby</button>
          </div>
        )}
      </div>
    );
  }

  // TELA MODO SOLO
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
