import { useState } from "react";

export default function App() {
  const [virada1, setVirada1] = useState(false);
  const [virada2, setVirada2] = useState(false);
  const [pote, setPote] = useState(0);
  const [fichaAnimada, setFichaAnimada] = useState(false);

  function apostar() {
    setPote((valorAtual) => valorAtual + 10);
    setFichaAnimada(true);
    setTimeout(() => {
      setFichaAnimada(false);
    }, 500);
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#111827",
        color: "#f9fafb",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "24px",
        padding: "16px",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "420px",
          background: "#14532d",
          border: "6px solid #78350f",
          borderRadius: "140px",
          padding: "36px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "20px",
          boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
        }}
      >
        <div style={{ fontSize: "16px", fontWeight: "bold" }}>
          Pote: ${pote}
        </div>

        <div style={{ display: "flex", gap: "12px" }}>
          <button
            onClick={() => setVirada1((prev) => !prev)}
            style={{
              width: "70px",
              height: "100px",
              borderRadius: "10px",
              border: "2px solid #e5e7eb",
              background: virada1 ? "#ffffff" : "#1d4ed8",
              color: virada1 ? "#111827" : "#ffffff",
              fontSize: "22px",
              fontWeight: "bold",
              cursor: "pointer",
              transform: virada1 ? "rotateY(360deg)" : "rotateY(0deg)",
              transition: "transform 0.45s ease, background 0.25s ease",
            }}
          >
            {virada1 ? "A♠" : "★"}
          </button>

          <button
            onClick={() => setVirada2((prev) => !prev)}
            style={{
              width: "70px",
              height: "100px",
              borderRadius: "10px",
              border: "2px solid #e5e7eb",
              background: virada2 ? "#ffffff" : "#1d4ed8",
              color: virada2 ? "#dc2626" : "#ffffff",
              fontSize: "22px",
              fontWeight: "bold",
              cursor: "pointer",
              transform: virada2 ? "rotateY(360deg)" : "rotateY(0deg)",
              transition: "transform 0.45s ease, background 0.25s ease",
            }}
          >
            {virada2 ? "K♥" : "★"}
          </button>
        </div>

        <div
          style={{
            width: "34px",
            height: "34px",
            borderRadius: "50%",
            background: "#f59e0b",
            border: "3px dashed #fef3c7",
            color: "#111827",
            fontSize: "12px",
            fontWeight: "bold",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: fichaAnimada
              ? "translateY(-28px) scale(1.15)"
              : "translateY(0px) scale(1)",
            opacity: fichaAnimada ? 1 : 0.75,
            transition: "transform 0.45s ease, opacity 0.45s ease",
          }}
        >
          $10
        </div>

        <button
          onClick={apostar}
          style={{
            padding: "10px 20px",
            borderRadius: "999px",
            border: "none",
            background: "#eab308",
            color: "#111827",
            fontWeight: "bold",
            fontSize: "14px",
            cursor: "pointer",
          }}
        >
          Apostar $10
        </button>
      </div>
    </div>
  );
}
