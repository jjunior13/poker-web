import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";

// --- SONS BÁSICOS MANTIDOS ---
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
  if (audioCtx.state === 'suspended') { audioCtx.resume(); }
  return audioCtx;
}
function somCarta() { try { const ctx = getAudioContext(); const b = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.1)); const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3000; s.connect(f); f.connect(ctx.destination); s.start(); } catch (e) {} }

export default function App() {
  // ESTADOS DE AUTENTICAÇÃO
  const [carregando, setCarregando] = useState(true);
  const [usuario, setUsuario] = useState(null); // Objeto do usuário logado
  const [telaAtual, setTelaAtual] = useState("login"); // "login" ou "cadastro"

  // ESTADOS DO FORMULÁRIO
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [carregandoForm, setCarregandoForm] = useState(false);

  // ESTADOS DO LOBBY E SALA
  const [jogadorId, setJogadorId] = useState(null);
  const [salaAtual, setSalaAtual] = useState(null);
  const [codigoInput, setCodigoInput] = useState("");
  const [jogadoresNaSala, setJogadoresNaSala] = useState([]);

  // Verifica se o usuário já está logado ao abrir o app
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setUsuario(session.user);
        buscarOuCriarJogador(session.user);
      } else {
        setCarregando(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setUsuario(session.user);
        buscarOuCriarJogador(session.user);
      } else {
        setUsuario(null);
        setJogadorId(null);
      }
    });

    return () => authListener.subscription.unsubscribe();
  }, []);

  // Sincroniza o usuário logado com a tabela pública "jogadores"
  async function buscarOuCriarJogador(authUser) {
    let { data } = await supabase.from('jogadores').select('id, nome').eq('auth_id', authUser.id).single();
    
    if (!data) {
      // Se não existir na tabela pública, cria
      const nomePadrao = authUser.user_metadata?.nome || authUser.email.split('@')[0];
      const { data: novoJogador } = await supabase.from('jogadores').insert([{ 
        auth_id: authUser.id, nome: nomePadrao, saldo: 100 
      }]).select().single();
      if (novoJogador) setJogadorId(novoJogador.id);
    } else {
      setJogadorId(data.id);
    }
    setCarregando(false);
  }

  // --- FUNÇÕES DE AUTENTICAÇÃO ---
  async function fazerCadastro(e) {
    e.preventDefault();
    setCarregandoForm(true);
    setMensagem("");

    const { data, error } = await supabase.auth.signUp({
      email,
      password: senha,
      options: { data: { nome: nome } } // Salva o nome nos metadados
    });

    if (error) {
      setMensagem("Erro ao cadastrar: " + error.message);
    } else {
      setMensagem("Cadastro realizado com sucesso! Fazendo login...");
      // O onAuthStateChange vai capturar a sessão e logar automaticamente
    }
    setCarregandoForm(false);
  }

  async function fazerLogin(e) {
    e.preventDefault();
    setCarregandoForm(true);
    setMensagem("");

    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });

    if (error) {
      setMensagem("Erro ao logar: " + error.message);
    }
    setCarregandoForm(false);
  }

  async function sair() {
    await supabase.auth.signOut();
    setUsuario(null);
    setJogadorId(null);
    setSalaAtual(null);
    setTelaAtual("login");
  }

  // --- FUNÇÕES DO LOBBY ---
  async function criarSala() {
    const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();
    const { data: salaData, error } = await supabase.from('salas').insert([{ codigo }]).select().single();
    if (error) { setMensagem("Erro ao criar sala."); return; }

    await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento: 1 }]);
    setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
  }

  async function entrarNaSala() {
    if (!codigoInput) return;
    const { data: salaData } = await supabase.from('salas').select('*').eq('codigo', codigoInput.toUpperCase()).single();
    if (!salaData) { setMensagem("Sala não encontrada."); return; }

    const { data: jogadoresAtuais } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaData.id);
    if (jogadoresAtuais.length >= 3) { setMensagem("Sala cheia."); return; }
    
    let assento = 2; 
    if (jogadoresAtuais.some(j => j.assento === 2)) assento = 3;

    await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: usuario.user_metadata.nome || "Jogador", assento }]);
    setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
  }

  // Realtime na sala
  useEffect(() => {
    if (!salaAtual) return;
    async function carregarJogadores() {
      const { data } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaAtual.id);
      if (data) setJogadoresNaSala(data);
    }
    carregarJogadores();
    const sub = supabase.channel('sala_' + salaAtual.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_sala', filter: `sala_id=eq.${salaAtual.id}` }, () => carregarJogadores())
      .subscribe();
    return () => { supabase.removeChannel(sub); };
  }, [salaAtual]);

  if (carregando) return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Carregando...</div>;

  // --- TELAS DE AUTENTICAÇÃO (LOGIN E CADASTRO) ---
  if (!usuario) {
    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
        <h1 style={{ color: "#10b981", fontSize: "28px", marginBottom: "8px" }}>♠️ Poker Web ♥️</h1>
        <p style={{ fontSize: "14px", opacity: 0.7, marginBottom: "24px" }}>{telaAtual === "login" ? "Bem-vindo de volta!" : "Crie sua conta gratuita"}</p>

        <form onSubmit={telaAtual === "login" ? fazerLogin : fazerCadastro} style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "12px" }}>
          
          {telaAtual === "cadastro" && (
            <input type="text" placeholder="Seu Nome" value={nome} onChange={e => setNome(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "14px" }} />
          )}

          <input type="email" placeholder="Seu E-mail" value={email} onChange={e => setEmail(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "14px" }} />
          
          <input type="password" placeholder="Sua Senha" value={senha} onChange={e => setSenha(e.target.value)} required style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "14px" }} />

          <button type="submit" disabled={carregandoForm} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#10b981", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: carregandoForm ? "default" : "pointer", opacity: carregandoForm ? 0.7 : 1 }}>
            {carregandoForm ? "Aguarde..." : (telaAtual === "login" ? "Entrar" : "Cadastrar")}
          </button>

          {mensagem && <p style={{ fontSize: "12px", color: "#fcd34d", textAlign: "center" }}>{mensagem}</p>}

          <div style={{ textAlign: "center", marginTop: "8px" }}>
            <button type="button" onClick={() => { setTelaAtual(telaAtual === "login" ? "cadastro" : "login"); setMensagem(""); }} style={{ background: "none", border: "none", color: "#9ca3af", fontSize: "12px", cursor: "pointer", textDecoration: "underline" }}>
              {telaAtual === "login" ? "Não tem conta? Cadastre-se" : "Já tem conta? Faça login"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // --- TELA DE LOBBY (LOGADO) ---
  if (!salaAtual) {
    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
        <h1 style={{ color: "#10b981", fontSize: "24px", marginBottom: "8px" }}>Lobby</h1>
        <p style={{ fontSize: "14px", opacity: 0.8, marginBottom: "32px" }}>Olá, {usuario.user_metadata.nome || usuario.email}</p>

        <div style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "16px" }}>
          <button onClick={criarSala} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#10b981", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>Criar Nova Mesa</button>
          
          <div style={{ textAlign: "center", opacity: 0.5, fontSize: "12px" }}>OU</div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <input type="text" placeholder="Código da Sala" value={codigoInput} onChange={(e) => setCodigoInput(e.target.value.toUpperCase())} maxLength={6} style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "16px", textAlign: "center", letterSpacing: "2px" }} />
            <button onClick={entrarNaSala} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>Entrar na Mesa</button>
          </div>
        </div>

        <button onClick={sair} style={{ marginTop: "24px", background: "none", border: "none", color: "#ef4444", fontSize: "14px", cursor: "pointer", textDecoration: "underline" }}>Sair da conta</button>
        {mensagem && <p style={{ marginTop: "16px", color: "#fcd34d", fontSize: "14px" }}>{mensagem}</p>}
      </div>
    );
  }

  // --- TELA DA SALA (JÁ ESTÁ DENTRO DO LOBBY) ---
  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <div style={{ background: "#14532d", border: "4px solid #78350f", borderRadius: "16px", padding: "24px", width: "100%", maxWidth: "340px", textAlign: "center" }}>
        <h2 style={{ fontSize: "18px", color: "#fcd34d" }}>Mesa: {salaAtual.codigo}</h2>
        <p style={{ fontSize: "12px", opacity: 0.7, marginBottom: "16px" }}>Compartilhe este código!</p>

        <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "8px", padding: "16px", minHeight: "120px", display: "flex", flexDirection: "column", gap: "8px" }}>
          {jogadoresNaSala.map((j) => (
            <div key={j.id} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px", background: j.jogador_id === jogadorId ? "#10b98120" : "transparent", border: j.jogador_id === jogadorId ? "1px solid #10b981" : "1px solid #374151", borderRadius: "8px" }}>
              <span>👤</span>
              <span style={{ fontSize: "14px", fontWeight: "bold" }}>{j.nome}</span>
              {j.jogador_id === jogadorId && <span style={{ fontSize: "10px", color: "#10b981" }}>(Você)</span>}
              <span style={{ marginLeft: "auto", fontSize: "11px", opacity: 0.7 }}>Assento {j.assento}</span>
            </div>
          ))}
          {jogadoresNaSala.length < 3 && <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "8px", opacity: 0.5, fontSize: "12px", border: "1px dashed #374151", borderRadius: "8px" }}>Aguardando jogador...</div>}
        </div>

        <div style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <button disabled={jogadoresNaSala.length < 2} style={{ padding: "12px", borderRadius: "8px", border: "none", background: jogadoresNaSala.length >= 2 ? "#eab308" : "#4b5563", color: jogadoresNaSala.length >= 2 ? "#111827" : "#9ca3af", fontWeight: "bold", fontSize: "16px", cursor: jogadoresNaSala.length >= 2 ? "pointer" : "default" }}>Iniciar Jogo ({jogadoresNaSala.length}/3)</button>
          <button onClick={() => setSalaAtual(null)} style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>Sair da Mesa</button>
        </div>
      </div>
    </div>
  );
}
