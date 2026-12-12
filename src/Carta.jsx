import { useState, useEffect } from "react";

export default function Carta({ valor, naipe, cor, inicialVirada = false, bloqueada = false, pequena = false }) {
  const [virada, setVirada] = useState(inicialVirada);
  const [montado, setMontado] = useState(false);

  // Truque para fazer a animação funcionar na primeira renderização:
  // O componente é montado "de lado" (90 graus) e logo em seguida vira para a posição correta (0 ou 180).
  useEffect(() => {
    const timer = setTimeout(() => setMontado(true), 10);
    return () => clearTimeout(timer);
  }, []);

  // Atualiza se o componente pai mandar virar (ex: no Showdown)
  useEffect(() => {
    setVirada(inicialVirada);
  }, [inicialVirada]);

  const corFinal = cor === "vermelho" ? "#dc2626" : "#111827";
  const largura = pequena ? "46px" : "60px";
  const altura = pequena ? "66px" : "84px";

  // Define a rotação final da carta
  let rotacao = 0;
  if (!montado) {
    rotacao = 90; // Começa "de lado" (invisível de frente)
  } else {
    rotacao = virada ? 180 : 0;
  }

  return (
    <div style={{ width: largura, height: altura, perspective: "800px" }}>
      <div
        style={{
          width: "100%",
          height: "100%",
          position: "relative",
          transformStyle: "preserve-3d",
          // Animação lenta (1s) e suave (ease-in-out) para parecer uma carta física caindo e virando
          transition: "transform 1s ease-in-out",
          transform: `rotateY(${rotacao}deg)`,
        }}
      >
        {/* Verso (Azul) */}
        <div
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            backfaceVisibility: "hidden",
            background: "linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 100%)",
            borderRadius: "8px",
            border: "2px solid #93c5fd",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#93c5fd",
            fontSize: "20px",
            boxShadow: "inset 0 0 10px rgba(0,0,0,0.5), 0 4px 8px rgba(0,0,0,0.3)",
          }}
        >
          ★
        </div>

        {/* Frente (Branca) */}
        <div
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            backfaceVisibility: "hidden",
            background: "#ffffff",
            borderRadius: "8px",
            border: "2px solid #e5e7eb",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            color: corFinal,
            fontWeight: "bold",
            transform: "rotateY(180deg)", // A frente já nasce virada
            boxShadow: "0 4px 8px rgba(0,0,0,0.3)",
          }}
        >
          <span style={{ fontSize: pequena ? "16px" : "20px" }}>{valor}</span>
          <span style={{ fontSize: pequena ? "18px" : "24px" }}>{naipe}</span>
        </div>
      </div>
    </div>
  );
}
