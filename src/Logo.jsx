import React from "react";

export default function Logo({ size = 120 }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "8px" }}>
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Fundo circular com degradê */}
        <defs>
          <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <linearGradient id="grad2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fcd34d" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        
        {/* Anel Externo */}
        <circle cx="50" cy="50" r="46" stroke="url(#grad1)" strokeWidth="4" fill="#111827" />
        
        {/* Naipe de Espada Central Estilizado */}
        <path d="M50 15 C50 15, 25 40, 25 55 C25 65, 32 75, 50 85 C68 75, 75 65, 75 55 C75 40, 50 15, 50 15 Z" fill="url(#grad1)" />
        
        {/* Detalhe da Espada (Ponta e Base) */}
        <path d="M50 20 L50 80" stroke="#111827" strokeWidth="2" strokeDasharray="4 4" />
        <rect x="45" y="65" width="10" height="12" rx="2" fill="#111827" />
        
        {/* Estrelas de Destaque */}
        <circle cx="28" cy="30" r="3" fill="url(#grad2)" />
        <circle cx="72" cy="30" r="3" fill="url(#grad2)" />
        <circle cx="25" cy="70" r="2" fill="url(#grad2)" />
        <circle cx="75" cy="70" r="2" fill="url(#grad2)" />
      </svg>
      
      {/* Texto da Marca */}
      <div style={{ textAlign: "center", lineHeight: "1" }}>
        <h1 style={{ 
          margin: 0, 
          fontSize: size * 0.22 + "px", 
          fontWeight: "900", 
          letterSpacing: "2px",
          background: "linear-gradient(to right, #10b981, #fcd34d)", 
          WebkitBackgroundClip: "text", 
          WebkitTextFillColor: "transparent",
          fontFamily: "'Arial Black', sans-serif"
        }}>
          POKER WEB
        </h1>
        <p style={{ 
          margin: "2px 0 0 0", 
          fontSize: size * 0.08 + "px", 
          color: "#9ca3af", 
          letterSpacing: "4px", 
          textTransform: "uppercase" 
        }}>
          Texas Hold'em
        </p>
      </div>
    </div>
  );
}
