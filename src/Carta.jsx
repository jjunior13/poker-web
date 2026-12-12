export default function Carta({ valor, naipe, cor, pequena = false, virada = false }) {
  const corFinal = cor === "vermelho" ? "#dc2626" : "#111827";
  const largura = pequena ? "46px" : "60px";
  const altura = pequena ? "66px" : "84px";
  
  if (!virada) {
    return (
      <div style={{ width: largura, height: altura, background: "linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 100%)", borderRadius: "8px", border: "2px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", color: "#93c5fd", fontSize: "16px", boxShadow: "0 4px 8px rgba(0,0,0,0.3)" }}>★</div>
    );
  }
  
  return (
    <div style={{ width: largura, height: altura, background: "#fff", borderRadius: "8px", border: "2px solid #e5e7eb", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: corFinal, fontWeight: "bold", boxShadow: "0 4px 8px rgba(0,0,0,0.3)" }}>
      <span style={{ fontSize: pequena ? "16px" : "20px" }}>{valor}</span>
      <span style={{ fontSize: pequena ? "18px" : "24px" }}>{naipe}</span>
    </div>
  );
}
