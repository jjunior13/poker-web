import { useState, useEffect } from "react";

export default function Carta({ valor, naipe, cor, pequena = false, virada = false }) {
  const [montado, setMontado] = useState(false);

  // Truque para a animação funcionar na primeira renderização
  useEffect(() => {
    setTimeout(() => setMontado(true), 50);
  }, []);

  const corFinal = cor === "vermelho" ? "#dc2626" : "#111827";
  const largura = pequena ? "46px" : "64px";
  const altura = pequena ? "68px" : "96px";

  const rotacao = montado && virada ? 180 : 0;

  return (
    <div style={{ width: largura, height: altura, perspective: "800px" }}>
      <div
        style={{
          width: "100%",
          height: "100%",
          position: "relative",
          transformStyle: "preserve-3d",
          transition: "transform 0.6s cubic-bezier(0.2, 0.8, 0.2, 1)", // Efeito de mola
          transform: `rotateY(${rotacao}deg)`,
        }}
      >
        {/* VERSO DA CARTA (Azul) */}
        <div
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            backfaceVisibility: "hidden",
            background: "repeating-linear-gradient(45deg, #1e3a8a, #1e3a8a 10px, #1d4ed8 10px, #1d4ed8 20px)",
            borderRadius: "6px",
            border: "2px solid #93c5fd",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ffffff",
            fontSize: "20px",
            boxShadow: "0 8px 16px rgba(0,0,0,0.4)",
          }}
        >
          ★
        </div>

        {/* FRENTE DA CARTA (Branca) */}
        <div
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            backfaceVisibility: "hidden",
            background: "#ffffff",
            borderRadius: "6px",
            border: "2px solid #e5e7eb",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            color: corFinal,
            fontWeight: "bold",
            transform: "rotateY(180deg)",
            boxShadow: "0 8px 16px rgba(0,0,0,0.4)",
          }}
        >
          <span style={{ fontSize: pequena ? "16px" : "22px", lineHeight: "1" }}>{valor}</span>
          <span style={{ fontSize: pequena ? "18px" : "26px", lineHeight: "1" }}>{naipe}</span>
        </div>
      </div>
    </div>
  );
}
