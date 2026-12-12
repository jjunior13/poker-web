import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Carta from "./Carta";

// --- SONS BÁSICOS MANTIDOS ---
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
  if (audioCtx.state === 'suspended') { audioCtx.resume(); }
  return audioCtx;
}
function somCarta() { try { const ctx = getAudioContext(); const b = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.1)); const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3000; s.connect(f); f.connect(ctx.destination); s.start(); } catch (e) {} }

export default function App() {
  const [carregando, setCarregando] = useState(true);
  const [jogadorId, setJogadorId] = useState(null);
  const [nomeJogador, setNomeJogador] = useState("");
  
  // Estados da Sala
  const [salaAtual, setSalaAtual] = useState(null);
  const [codigoInput, setCodigoInput] = useState("");
  const [mensagem, setMensagem] = useState("Conectando...");
  const [jogadoresNaSala, setJogadoresNaSala] = useState([]);

  // Carrega ou cria o jogador no banco (Supabase)
  useEffect(() => {
    async function carregarJogador() {
      let id = localStorage.getItem("poker_jogador_id");
      
      if (!id) {
        const nomeAleatorio = "Jogador " + Math.floor(Math.random() * 1000);
        const { data } = await supabase.from('jogadores').insert([{ nome: nomeAleatorio, saldo: 100 }]).select().single();
        if (data) {
          id = data.id;
          localStorage.setItem("poker_jogador_id", id);
          setNomeJogador(data.nome);
        }
      } else {
        const { data } = await supabase.from('jogadores').select('nome').eq('id', id).single();
        if (data) setNomeJogador(data.nome);
      }
      setJogadorId(id);
      setCarregando(false);
      setMensagem("");
    }
    carregarJogador();
  }, []);

  // --- CRIAÇÃO E ENTRADA EM SALAS ---
  async function criarSala() {
    setMensagem("Criando sala...");
    const codigo = Math.random().toString(36).substring(2, 8).toUpperCase(); // Gera um código de 6 letras/números
    
    // Cria a sala
    const { data: salaData, error } = await supabase.from('salas').insert([{ codigo }]).select().single();
    if (error) { setMensagem("Erro ao criar sala. Tente novamente."); return; }

    // Coloca o jogador na sala no assento 1 (baixo)
    await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: nomeJogador, assento: 1 }]);
    
    setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
    setMensagem(`Sala ${codigo} criada! Aguardando jogadores...`);
  }

  async function entrarNaSala() {
    if (!codigoInput) return;
    setMensagem("Procurando sala...");
    
    // Procura a sala com o código
    const { data: salaData } = await supabase.from('salas').select('*').eq('codigo', codigoInput.toUpperCase()).single();
    if (!salaData) { setMensagem("Sala não encontrada. Verifique o código."); return; }

    // Verifica quantos jogadores já estão na sala
    const { data: jogadoresAtuais } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaData.id);
    
    if (jogadoresAtuais.length >= 3) { setMensagem("A sala já está cheia (máx 3 jogadores)."); return; }
    if (jogadoresAtuais.find(j => j.jogador_id === jogadorId)) { setMensagem("Você já está nesta sala."); return; }

    // Define o assento (esquerda ou direita)
    let assento = 2; 
    if (jogadoresAtuais.some(j => j.assento === 2)) assento = 3;

    await supabase.from('jogadores_sala').insert([{ sala_id: salaData.id, jogador_id: jogadorId, nome: nomeJogador, assento }]);
    
    setSalaAtual({ id: salaData.id, codigo: salaData.codigo });
    setMensagem(`Entrou na sala ${salaData.codigo}!`);
  }

  // Fica "ouvindo" a sala em tempo real (se alguém entrar, a lista atualiza)
  useEffect(() => {
    if (!salaAtual) return;

    // 1. Busca os jogadores iniciais
    async function carregarJogadores() {
      const { data } = await supabase.from('jogadores_sala').select('*').eq('sala_id', salaAtual.id);
      if (data) setJogadoresNaSala(data);
    }
    carregarJogadores();

    // 2. Escuta mudanças (Realtime)
    const salaSubscription = supabase.channel('sala_' + salaAtual.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores_sala', filter: `sala_id=eq.${salaAtual.id}` }, (payload) => {
        carregarJogadores(); // Se alguém entrou ou saiu, recarrega a lista
      })
      .subscribe();

    return () => { supabase.removeChannel(salaSubscription); };
  }, [salaAtual]);

  function sairDaSala() {
    setSalaAtual(null);
    setJogadoresNaSala([]);
    setMensagem("");
  }

  if (carregando) return <div style={{ minHeight: "100vh", background: "#111827", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Carregando...</div>;

  // TELA DE LOBBY (QUANDO O JOGADOR NÃO ESTÁ EM UMA SALA)
  if (!salaAtual) {
    return (
      <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
        <h1 style={{ color: "#10b981", fontSize: "24px", marginBottom: "8px" }}>♠️ Poker Web ♥️</h1>
        <p style={{ fontSize: "14px", opacity: 0.8, marginBottom: "32px" }}>Bem-vindo, {nomeJogador}</p>

        <div style={{ background: "#1f2937", padding: "24px", borderRadius: "16px", width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "16px" }}>
          
          <button onClick={criarSala} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#10b981", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>
            Criar Nova Mesa
          </button>

          <div style={{ textAlign: "center", opacity: 0.5, fontSize: "12px" }}>OU</div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <input 
              type="text" 
              placeholder="Código da Sala (ex: A1B2C3)" 
              value={codigoInput} 
              onChange={(e) => setCodigoInput(e.target.value.toUpperCase())}
              maxLength={6}
              style={{ padding: "12px", borderRadius: "8px", border: "1px solid #374151", background: "#111827", color: "#fff", fontSize: "16px", textAlign: "center", letterSpacing: "2px" }} 
            />
            <button onClick={entrarNaSala} style={{ padding: "12px", borderRadius: "8px", border: "none", background: "#3b82f6", color: "#fff", fontWeight: "bold", fontSize: "16px", cursor: "pointer" }}>
              Entrar na Mesa
            </button>
          </div>
        </div>
        
        {mensagem && <p style={{ marginTop: "16px", color: "#fcd34d", fontSize: "14px" }}>{mensagem}</p>}
      </div>
    );
  }

  // TELA DA SALA DE ESPERA (QUANDO O JOGADOR ESTÁ DENTRO DA SALA)
  return (
    <div style={{ minHeight: "100vh", background: "#111827", color: "#f9fafb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px", fontFamily: "sans-serif" }}>
      <div style={{ background: "#14532d", border: "4px solid #78350f", borderRadius: "16px", padding: "24px", width: "100%", maxWidth: "340px", textAlign: "center" }}>
        <h2 style={{ fontSize: "18px", color: "#fcd34d" }}>Mesa: {salaAtual.codigo}</h2>
        <p style={{ fontSize: "12px", opacity: 0.7, marginBottom: "16px" }}>Compartilhe este código com seus amigos!</p>

        <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "8px", padding: "16px", minHeight: "120px", display: "flex", flexDirection: "column", gap: "8px" }}>
          {jogadoresNaSala.map((j, index) => (
            <div key={j.id} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px", background: j.jogador_id === jogadorId ? "#10b98120" : "transparent", border: j.jogador_id === jogadorId ? "1px solid #10b981" : "1px solid #374151", borderRadius: "8px" }}>
              <span>👤</span>
              <span style={{ fontSize: "14px", fontWeight: "bold" }}>{j.nome}</span>
              {j.jogador_id === jogadorId && <span style={{ fontSize: "10px", color: "#10b981" }}>(Você)</span>}
              <span style={{ marginLeft: "auto", fontSize: "11px", opacity: 0.7 }}>Assento {j.assento}</span>
            </div>
          ))}
          {jogadoresNaSala.length < 3 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "8px", opacity: 0.5, fontSize: "12px", border: "1px dashed #374151", borderRadius: "8px" }}>
              Aguardando jogador...
            </div>
          )}
        </div>

        <div style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <button 
            disabled={jogadoresNaSala.length < 2} 
            style={{ padding: "12px", borderRadius: "8px", border: "none", background: jogadoresNaSala.length >= 2 ? "#eab308" : "#4b5563", color: jogadoresNaSala.length >= 2 ? "#111827" : "#9ca3af", fontWeight: "bold", fontSize: "16px", cursor: jogadoresNaSala.length >= 2 ? "pointer" : "default" }}
          >
            Iniciar Jogo ({jogadoresNaSala.length}/3)
          </button>
          
          <button onClick={sairDaSala} style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ef4444", background: "transparent", color: "#ef4444", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>
            Sair da Mesa
          </button>
        </div>
        
        {mensagem && <p style={{ marginTop: "12px", color: "#fcd34d", fontSize: "12px" }}>{mensagem}</p>}
      </div>
    </div>
  );
}
