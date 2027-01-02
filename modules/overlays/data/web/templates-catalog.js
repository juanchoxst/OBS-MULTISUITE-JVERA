/* ==========================================================================
   JVERA Overlays Studio — Catalogo Oficial de 180 Plantillas Broadcast (v1.0.0)
   - 6 Servicios x 30 Estilos Distintos = 180 Plantillas 100% Offline
   - Cumplimiento SMPTE ST 2046-1 / EBU R95 (Title Safe 90% y legibilidad movil)
   - 6 Fuentes Broadcast SIL OFL empaquetadas (Inter, Montserrat, Playfair Display,
     Oswald, Outfit, JetBrains Mono) — cero dependencia de fuentes de sistema
   - 6 Materiales reales sin backdrop-filter (satin-grad, matte, frosted-grain,
     luminous-edge, solid-tv, outline-minimal)
   ========================================================================== */

(function (global) {
  "use strict";

  const BUNDLED_FONTS = [
    { family: "Inter",            label: "★ Inter (Broadcast Sans)" },
    { family: "Montserrat",       label: "★ Montserrat (Moderna / Títulos)" },
    { family: "Playfair Display", label: "★ Playfair Display (Editorial / Biblia)" },
    { family: "Oswald",           label: "★ Oswald (Impacto / Conferencia)" },
    { family: "Outfit",           label: "★ Outfit (Geométrica Limpia)" },
    { family: "JetBrains Mono",   label: "★ JetBrains Mono (Reloj / Dígitos)" }
  ];

  const SERVICES = [
    { id: "lower_third", name: "Lower Third",     short: "LT",       icon: "🪪", color: "#2563EB", desc: "Predicador, cargo, tema del mensaje e invitados" },
    { id: "scripture",   name: "Versículos",      short: "BIBLIA",   icon: "📖", color: "#D97706", desc: "Citas bíblicas con buscador rápido offline RV1909 e importador XML" },
    { id: "countdown",   name: "Cuenta Reg.",     short: "RELOJ",    icon: "⏱️", color: "#0EA5E9", desc: "Temporizador pre-culto con anillo SVG, tarjetas Flip y controles" },
    { id: "ticker",      name: "Cintillo",        short: "CINTILLO", icon: "📢", color: "#7C3AED", desc: "Franja de avisos en Title Safe sin reinicios ni cortes" },
    { id: "bug",         name: "En Vivo / Logo",  short: "MOSCA",    icon: "🔴", color: "#DC2626", desc: "Indicador EN VIVO, logo de la iglesia y reloj real" },
    { id: "giving",      name: "Ofrendas / QR",   short: "QR",       icon: "💛", color: "#059669", desc: "Diezmos, Bizum/cuenta, QR local y redes sociales" }
  ];

  const ANIMATIONS = [
    { id: "slide-left",    name: "Deslizar desde Izquierda (Coreografiado)" },
    { id: "slide-right",   name: "Deslizar desde Derecha" },
    { id: "slide-up",      name: "Subir suave (Broadcast)" },
    { id: "slide-down",    name: "Bajar suave" },
    { id: "fade",          name: "Fundido elegante" },
    { id: "zoom-soft",     name: "Zoom cinematográfico" },
    { id: "wipe-left",     name: "Cortina horizontal (Wipe)" },
    { id: "wipe-center",   name: "Apertura desde el centro" },
    { id: "elastic",       name: "Rebote elástico moderno" },
    { id: "flip-3d",       name: "Giro 3D Broadcast" },
    { id: "blur-in",       name: "Enfoque suave (Blur)" },
    { id: "broadcast-pop", name: "Impacto TV / Juvenil" }
  ];

  function tpl(id, service, name, tag, variant, motif, animIn, animOut, styleOverrides, posOverrides) {
    return {
      id,
      service,
      name,
      tag,
      variant,
      motif,
      animIn,
      animOut,
      builtIn: true,
      protected: true,
      style: styleOverrides,
      pos: posOverrides || null
    };
  }

  function deepFreeze(obj) {
    if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) return obj;
    Object.keys(obj).forEach(k => deepFreeze(obj[k]));
    return Object.freeze(obj);
  }

  // ==========================================================================
  // 1) LOWER THIRD — 30 PLANTILLAS DISTINTAS (12 geometrias reales)
  // ==========================================================================
  const LOWER_THIRD_TEMPLATES = [
    tpl("lt-01", "lower_third", "Catedral Moderna", "Iglesia", "lt-bar-left", "accent-bar", "slide-left", "slide-left",
      { primary:"#2563EB", accent:"#F59E0B", bg:"#0F172A", bgOpacity:93, text:"#F8FAFC", textMuted:"#CBD5E1", borderColor:"#3B82F6", borderWidth:1, radius:14, surface:"satin-grad", shadow:68, padding:20, align:"left", fontFamily:"Inter", titleSize:38, subtitleSize:23, fontWeight:800, letterSpacing:0.2, uppercase:false }),
    tpl("lt-02", "lower_third", "Acrilico Helado", "Glass", "lt-floating-pill", "glass-shine", "blur-in", "fade",
      { primary:"#38BDF8", accent:"#E0F2FE", bg:"#0F172A", bgOpacity:84, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#7DD3FC", borderWidth:1, radius:999, surface:"frosted-grain", shadow:62, padding:18, align:"left", fontFamily:"Outfit", titleSize:35, subtitleSize:21, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-03", "lower_third", "Broadcast TV Noticias", "Broadcast", "lt-news-split", "none", "wipe-left", "wipe-left",
      { primary:"#DC2626", accent:"#FACC15", bg:"#111827", bgOpacity:96, text:"#FFFFFF", textMuted:"#F3F4F6", borderColor:"#DC2626", borderWidth:0, radius:6, surface:"solid-tv", shadow:72, padding:18, align:"left", fontFamily:"Montserrat", titleSize:36, subtitleSize:22, fontWeight:900, letterSpacing:0.6, uppercase:true }),
    tpl("lt-04", "lower_third", "Editorial Dorado", "Editorial", "lt-editorial-serif", "none", "fade", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#14110F", bgOpacity:93, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#B45309", borderWidth:1, radius:8, surface:"satin-grad", shadow:75, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:40, subtitleSize:22, fontWeight:700, letterSpacing:0.4, uppercase:false }),
    tpl("lt-05", "lower_third", "Doble Cinta Dinamica", "Moderno", "lt-double-ribbon", "none", "slide-left", "slide-left",
      { primary:"#4F46E5", accent:"#06B6D4", bg:"#0F172A", bgOpacity:95, text:"#FFFFFF", textMuted:"#E0E7FF", borderColor:"#6366F1", borderWidth:0, radius:8, surface:"solid-tv", shadow:68, padding:16, align:"left", fontFamily:"Montserrat", titleSize:36, subtitleSize:22, fontWeight:800, letterSpacing:0.4, uppercase:false }),
    tpl("lt-06", "lower_third", "Linea Nordica Pura", "Minimal", "lt-cinema-wide", "thin-underline", "slide-up", "fade",
      { primary:"#F8FAFC", accent:"#38BDF8", bg:"#090D16", bgOpacity:80, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#475569", borderWidth:1, radius:6, surface:"outline-minimal", shadow:45, padding:18, align:"left", fontFamily:"Outfit", titleSize:38, subtitleSize:21, fontWeight:600, letterSpacing:0.8, uppercase:false }),
    tpl("lt-07", "lower_third", "Encuadre de Cine", "Elegante", "lt-corner-brackets", "none", "zoom-soft", "fade",
      { primary:"#F59E0B", accent:"#FBBF24", bg:"#090D16", bgOpacity:88, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#334155", borderWidth:1, radius:4, surface:"matte", shadow:58, padding:20, align:"left", fontFamily:"Montserrat", titleSize:35, subtitleSize:21, fontWeight:700, letterSpacing:1.3, uppercase:true }),
    tpl("lt-08", "lower_third", "Capsula Esmeralda", "Moderno", "lt-floating-pill", "none", "elastic", "zoom-soft",
      { primary:"#10B981", accent:"#34D399", bg:"#0B141A", bgOpacity:94, text:"#FFFFFF", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:999, surface:"satin-grad", shadow:70, padding:18, align:"left", fontFamily:"Inter", titleSize:34, subtitleSize:21, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-09", "lower_third", "Diagonal Juvenil", "Juvenil", "lt-diagonal-slash", "slash-stripe", "broadcast-pop", "slide-left",
      { primary:"#EC4899", accent:"#F97316", bg:"#181024", bgOpacity:96, text:"#FFFFFF", textMuted:"#FBCFE8", borderColor:"#EC4899", borderWidth:0, radius:4, surface:"solid-tv", shadow:80, padding:18, align:"left", fontFamily:"Oswald", titleSize:42, subtitleSize:22, fontWeight:700, letterSpacing:1.1, uppercase:true }),
    tpl("lt-10", "lower_third", "Arquitectura Limpia", "Minimal", "lt-stacked-arch", "none", "slide-up", "slide-down",
      { primary:"#0F172A", accent:"#2563EB", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:12, surface:"solid-tv", shadow:62, padding:20, align:"left", fontFamily:"Inter", titleSize:36, subtitleSize:22, fontWeight:800, letterSpacing:0.1, uppercase:false, textShadow:false }),
    tpl("lt-11", "lower_third", "Barra Superior Real", "Iglesia", "lt-top-bar", "none", "slide-down", "fade",
      { primary:"#1D4ED8", accent:"#FBBF24", bg:"#0B132B", bgOpacity:95, text:"#FFFFFF", textMuted:"#BFDBFE", borderColor:"#1E40AF", borderWidth:1, radius:12, surface:"satin-grad", shadow:72, padding:18, align:"left", fontFamily:"Montserrat", titleSize:36, subtitleSize:22, fontWeight:800, letterSpacing:0.3, uppercase:false }),
    tpl("lt-12", "lower_third", "Neon Adoracion", "Juvenil", "lt-bar-left", "neon-glow", "blur-in", "blur-in",
      { primary:"#A855F7", accent:"#22D3EE", bg:"#090614", bgOpacity:90, text:"#FFFFFF", textMuted:"#DDD6FE", borderColor:"#A855F7", borderWidth:2, radius:14, surface:"luminous-edge", shadow:82, padding:20, align:"left", fontFamily:"Montserrat", titleSize:36, subtitleSize:21, fontWeight:800, letterSpacing:0.8, uppercase:true }),
    tpl("lt-13", "lower_third", "Etiqueta Dividida TV", "Broadcast", "lt-split-tag", "none", "slide-left", "slide-left",
      { primary:"#6D28D9", accent:"#EC4899", bg:"#160E29", bgOpacity:95, text:"#FAF5FF", textMuted:"#E9D5FF", borderColor:"#7C3AED", borderWidth:1, radius:14, surface:"satin-grad", shadow:75, padding:20, align:"left", fontFamily:"Outfit", titleSize:36, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-14", "lower_third", "Insignia Pastoral", "Iglesia", "lt-monogram-badge", "none", "slide-left", "slide-left",
      { primary:"#B45309", accent:"#FDE68A", bg:"#1C1917", bgOpacity:95, text:"#FAFAF9", textMuted:"#E7E5E4", borderColor:"#D97706", borderWidth:1, radius:14, surface:"satin-grad", shadow:72, padding:18, align:"left", fontFamily:"Playfair Display", titleSize:37, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-15", "lower_third", "Banda Cinematografica", "Editorial", "lt-cinema-wide", "center-hairline", "wipe-center", "fade",
      { primary:"#E2E8F0", accent:"#F59E0B", bg:"#020617", bgOpacity:90, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:8, surface:"matte", shadow:65, padding:20, align:"center", fontFamily:"Playfair Display", titleSize:38, subtitleSize:21, fontWeight:700, letterSpacing:1.6, uppercase:true }, { x:28.65, y:76 }),
    tpl("lt-16", "lower_third", "Arena Calida", "Iglesia", "lt-bar-left", "accent-bar", "slide-left", "fade",
      { primary:"#C2410C", accent:"#F97316", bg:"#FFFBEB", bgOpacity:97, text:"#1C1917", textMuted:"#57534E", borderColor:"#FED7AA", borderWidth:1, radius:14, surface:"solid-tv", shadow:58, padding:20, align:"left", fontFamily:"Playfair Display", titleSize:37, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false, textShadow:false }),
    tpl("lt-17", "lower_third", "Esmeralda Gracia", "Iglesia", "lt-split-tag", "glass-shine", "slide-up", "fade",
      { primary:"#059669", accent:"#34D399", bg:"#022C22", bgOpacity:92, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:16, surface:"frosted-grain", shadow:68, padding:18, align:"left", fontFamily:"Inter", titleSize:36, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-18", "lower_third", "Azul Real Conferencia", "Broadcast", "lt-news-split", "none", "wipe-left", "slide-left",
      { primary:"#1E3A8A", accent:"#38BDF8", bg:"#0F172A", bgOpacity:96, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#2563EB", borderWidth:1, radius:8, surface:"solid-tv", shadow:72, padding:18, align:"left", fontFamily:"Montserrat", titleSize:36, subtitleSize:22, fontWeight:800, letterSpacing:0.4, uppercase:false }),
    tpl("lt-19", "lower_third", "Blanco Puro TV", "Minimal", "lt-top-bar", "none", "slide-up", "slide-down",
      { primary:"#2563EB", accent:"#1E293B", bg:"#F8FAFC", bgOpacity:97, text:"#0F172A", textMuted:"#334155", borderColor:"#CBD5E1", borderWidth:1, radius:12, surface:"solid-tv", shadow:58, padding:18, align:"left", fontFamily:"Inter", titleSize:36, subtitleSize:21, fontWeight:800, letterSpacing:0.1, uppercase:false, textShadow:false }),
    tpl("lt-20", "lower_third", "Cobre Elegante", "Elegante", "lt-editorial-serif", "none", "fade", "fade",
      { primary:"#EA580C", accent:"#FED7AA", bg:"#1A120E", bgOpacity:94, text:"#FFF7ED", textMuted:"#FDBA74", borderColor:"#C2410C", borderWidth:1, radius:10, surface:"satin-grad", shadow:75, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:38, subtitleSize:22, fontWeight:700, letterSpacing:0.4, uppercase:false }),
    tpl("lt-21", "lower_third", "Contraste Urbano", "Juvenil", "lt-double-ribbon", "none", "broadcast-pop", "slide-left",
      { primary:"#CA8A04", accent:"#FACC15", bg:"#111111", bgOpacity:97, text:"#FFFFFF", textMuted:"#FEF08A", borderColor:"#EAB308", borderWidth:2, radius:4, surface:"solid-tv", shadow:80, padding:16, align:"left", fontFamily:"Oswald", titleSize:42, subtitleSize:22, fontWeight:700, letterSpacing:1.0, uppercase:true }),
    tpl("lt-22", "lower_third", "Bruma Suave", "Glass", "lt-stacked-arch", "glass-shine", "blur-in", "fade",
      { primary:"#38BDF8", accent:"#C084FC", bg:"#0F172A", bgOpacity:82, text:"#F8FAFC", textMuted:"#E2E8F0", borderColor:"#64748B", borderWidth:1, radius:14, surface:"frosted-grain", shadow:52, padding:18, align:"left", fontFamily:"Outfit", titleSize:36, subtitleSize:21, fontWeight:600, letterSpacing:0.3, uppercase:false }),
    tpl("lt-23", "lower_third", "Clasico Teologico", "Editorial", "lt-corner-brackets", "none", "fade", "fade",
      { primary:"#CA8A04", accent:"#FEF3C7", bg:"#1C1917", bgOpacity:94, text:"#FEFCE8", textMuted:"#E7E5E4", borderColor:"#CA8A04", borderWidth:1, radius:6, surface:"matte", shadow:68, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:39, subtitleSize:22, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("lt-24", "lower_third", "Pulso Joven", "Juvenil", "lt-floating-pill", "neon-glow", "elastic", "zoom-soft",
      { primary:"#F43F5E", accent:"#FB7185", bg:"#1E112A", bgOpacity:94, text:"#FFFFFF", textMuted:"#FECDD3", borderColor:"#F43F5E", borderWidth:2, radius:999, surface:"luminous-edge", shadow:80, padding:18, align:"left", fontFamily:"Montserrat", titleSize:35, subtitleSize:21, fontWeight:800, letterSpacing:0.5, uppercase:true }),
    tpl("lt-25", "lower_third", "Amanecer Coral", "Moderno", "lt-split-tag", "soft-orb", "slide-left", "fade",
      { primary:"#F97316", accent:"#EC4899", bg:"#241118", bgOpacity:93, text:"#FFFFFF", textMuted:"#FED7AA", borderColor:"#FB923C", borderWidth:1, radius:16, surface:"satin-grad", shadow:72, padding:18, align:"left", fontFamily:"Outfit", titleSize:36, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-26", "lower_third", "Grafito Estudio Pro", "Broadcast", "lt-stacked-arch", "none", "slide-left", "slide-left",
      { primary:"#38BDF8", accent:"#0284C7", bg:"#18181B", bgOpacity:96, text:"#FAFAFA", textMuted:"#CBD5E1", borderColor:"#3F3F46", borderWidth:1, radius:12, surface:"matte", shadow:70, padding:20, align:"left", fontFamily:"Inter", titleSize:36, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false }),
    tpl("lt-27", "lower_third", "Oro y Marfil", "Elegante", "lt-monogram-badge", "none", "zoom-soft", "fade",
      { primary:"#B45309", accent:"#F59E0B", bg:"#FAF8F5", bgOpacity:97, text:"#1C1917", textMuted:"#57534E", borderColor:"#D97706", borderWidth:1, radius:14, surface:"solid-tv", shadow:58, padding:18, align:"left", fontFamily:"Playfair Display", titleSize:37, subtitleSize:22, fontWeight:700, letterSpacing:0.2, uppercase:false, textShadow:false }),
    tpl("lt-28", "lower_third", "Horizonte Celeste", "Iglesia", "lt-diagonal-slash", "slash-stripe", "slide-left", "slide-left",
      { primary:"#0284C7", accent:"#38BDF8", bg:"#082F49", bgOpacity:94, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#0EA5E9", borderWidth:1, radius:6, surface:"satin-grad", shadow:68, padding:18, align:"left", fontFamily:"Oswald", titleSize:40, subtitleSize:22, fontWeight:700, letterSpacing:0.7, uppercase:false }),
    tpl("lt-29", "lower_third", "Purpura Adoracion", "Iglesia", "lt-bar-left", "soft-orb", "slide-up", "fade",
      { primary:"#8B5CF6", accent:"#F472B6", bg:"#130B29", bgOpacity:92, text:"#FFFFFF", textMuted:"#DDD6FE", borderColor:"#8B5CF6", borderWidth:2, radius:16, surface:"luminous-edge", shadow:78, padding:20, align:"left", fontFamily:"Outfit", titleSize:37, subtitleSize:22, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("lt-30", "lower_third", "Minimalismo Extremo", "Minimal", "lt-cinema-wide", "none", "fade", "fade",
      { primary:"#FFFFFF", accent:"#94A3B8", bg:"#09090B", bgOpacity:84, text:"#FFFFFF", textMuted:"#D4D4D8", borderColor:"#52525B", borderWidth:1, radius:8, surface:"outline-minimal", shadow:45, padding:18, align:"left", fontFamily:"Inter", titleSize:35, subtitleSize:21, fontWeight:600, letterSpacing:0.9, uppercase:true })
  ];

  // ==========================================================================
  // 2) VERSICULO / CITA BIBLICA — 30 PLANTILLAS DISTINTAS (10 geometrias reales)
  // ==========================================================================
  const SCRIPTURE_TEMPLATES = [
    tpl("sc-01", "scripture", "Biblia Catedral Dorada", "Iglesia", "sc-bottom-wide", "none", "slide-up", "fade",
      { primary:"#D97706", accent:"#FCD34D", bg:"#0B1120", bgOpacity:93, text:"#F8FAFC", textMuted:"#FDE68A", borderColor:"#D97706", borderWidth:1, radius:16, surface:"satin-grad", shadow:72, padding:26, align:"center", fontFamily:"Playfair Display", titleSize:36, subtitleSize:24, fontWeight:600, letterSpacing:0.2, lineHeight:1.4, uppercase:false }),
    tpl("sc-02", "scripture", "Acrilico Centrado", "Glass", "sc-center-card", "glass-shine", "zoom-soft", "fade",
      { primary:"#38BDF8", accent:"#BAE6FD", bg:"#0F172A", bgOpacity:86, text:"#FFFFFF", textMuted:"#7DD3FC", borderColor:"#7DD3FC", borderWidth:1, radius:24, surface:"frosted-grain", shadow:75, padding:34, align:"center", fontFamily:"Playfair Display", titleSize:40, subtitleSize:24, fontWeight:600, letterSpacing:0.3, lineHeight:1.44, uppercase:false }, { x:14.06, y:28, maxWidth:1380 }),
    tpl("sc-03", "scripture", "Cita Editorial Comillas", "Editorial", "sc-editorial-quote", "none", "fade", "fade",
      { primary:"#F59E0B", accent:"#FDE68A", bg:"#111318", bgOpacity:94, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#78350F", borderWidth:1, radius:14, surface:"matte", shadow:75, padding:28, align:"left", fontFamily:"Playfair Display", titleSize:37, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.44, uppercase:false }),
    tpl("sc-04", "scripture", "Subtitulo de Cine", "Minimal", "sc-cinema-sub", "thin-underline", "fade", "fade",
      { primary:"#FBBF24", accent:"#FFFFFF", bg:"#05070C", bgOpacity:82, text:"#FFFFFF", textMuted:"#FDE68A", borderColor:"#FFFFFF", borderWidth:0, radius:4, surface:"outline-minimal", shadow:45, padding:20, align:"center", fontFamily:"Inter", titleSize:36, subtitleSize:22, fontWeight:600, letterSpacing:0.2, lineHeight:1.36, uppercase:false }),
    tpl("sc-05", "scripture", "Referencia Lateral Pro", "Broadcast", "sc-side-ref", "none", "slide-left", "slide-left",
      { primary:"#2563EB", accent:"#60A5FA", bg:"#0F172A", bgOpacity:95, text:"#FFFFFF", textMuted:"#93C5FD", borderColor:"#3B82F6", borderWidth:1, radius:14, surface:"solid-tv", shadow:72, padding:24, align:"left", fontFamily:"Inter", titleSize:34, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.38, uppercase:false }),
    tpl("sc-06", "scripture", "Pergamino Moderno", "Iglesia", "sc-parchment", "double-frame", "zoom-soft", "fade",
      { primary:"#92400E", accent:"#B45309", bg:"#FEF9EF", bgOpacity:97, text:"#1C1917", textMuted:"#92400E", borderColor:"#D97706", borderWidth:2, radius:14, surface:"solid-tv", shadow:65, padding:28, align:"center", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.44, uppercase:false, textShadow:false }),
    tpl("sc-07", "scripture", "Capsula Referencia Arriba", "Moderno", "sc-pill-ref", "none", "slide-up", "slide-down",
      { primary:"#4F46E5", accent:"#818CF8", bg:"#0F172A", bgOpacity:94, text:"#FFFFFF", textMuted:"#C7D2FE", borderColor:"#6366F1", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:26, align:"center", fontFamily:"Outfit", titleSize:35, subtitleSize:22, fontWeight:600, letterSpacing:0.2, lineHeight:1.4, uppercase:false }),
    tpl("sc-08", "scripture", "Barra Superior Biblica", "Broadcast", "sc-bottom-wide", "top-stripe", "slide-up", "fade",
      { primary:"#059669", accent:"#34D399", bg:"#061A15", bgOpacity:95, text:"#ECFDF5", textMuted:"#6EE7B7", borderColor:"#10B981", borderWidth:1, radius:14, surface:"satin-grad", shadow:72, padding:24, align:"left", fontFamily:"Inter", titleSize:35, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.4, uppercase:false }),
    tpl("sc-09", "scripture", "Division Vertical Elegante", "Editorial", "sc-split-vertical", "none", "wipe-left", "fade",
      { primary:"#EAB308", accent:"#FEF08A", bg:"#0C0F17", bgOpacity:94, text:"#F8FAFC", textMuted:"#FDE047", borderColor:"#CA8A04", borderWidth:1, radius:12, surface:"matte", shadow:70, padding:26, align:"left", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.42, uppercase:false }),
    tpl("sc-10", "scripture", "Marco Dorado Solemne", "Elegante", "sc-parchment", "brackets", "blur-in", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#120E0A", bgOpacity:94, text:"#FFFBEB", textMuted:"#FBBF24", borderColor:"#D97706", borderWidth:2, radius:8, surface:"satin-grad", shadow:80, padding:28, align:"center", fontFamily:"Playfair Display", titleSize:38, subtitleSize:24, fontWeight:600, letterSpacing:0.3, lineHeight:1.44, uppercase:false }),
    tpl("sc-11", "scripture", "Degradado Adoracion", "Iglesia", "sc-center-card", "soft-orb", "fade", "fade",
      { primary:"#7C3AED", accent:"#EC4899", bg:"#140B29", bgOpacity:92, text:"#FFFFFF", textMuted:"#F5D0FE", borderColor:"#8B5CF6", borderWidth:1, radius:20, surface:"luminous-edge", shadow:78, padding:28, align:"center", fontFamily:"Outfit", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.42, uppercase:false }),
    tpl("sc-12", "scripture", "Cinta Encabezado TV", "Broadcast", "sc-ribbon-hdr", "none", "slide-up", "slide-down",
      { primary:"#1D4ED8", accent:"#F59E0B", bg:"#0B1220", bgOpacity:96, text:"#FFFFFF", textMuted:"#BFDBFE", borderColor:"#2563EB", borderWidth:1, radius:12, surface:"solid-tv", shadow:72, padding:24, align:"left", fontFamily:"Inter", titleSize:35, subtitleSize:22, fontWeight:700, letterSpacing:0.2, lineHeight:1.38, uppercase:false }),
    tpl("sc-13", "scripture", "Enfoque Pantalla Completa", "Elegante", "sc-fullscreen-focus", "none", "zoom-soft", "fade",
      { primary:"#F59E0B", accent:"#FDE68A", bg:"#020617", bgOpacity:88, text:"#FFFFFF", textMuted:"#FCD34D", borderColor:"#334155", borderWidth:1, radius:22, surface:"matte", shadow:82, padding:38, align:"center", fontFamily:"Playfair Display", titleSize:44, subtitleSize:25, fontWeight:600, letterSpacing:0.3, lineHeight:1.44, uppercase:false }, { x:11.2, y:22, maxWidth:1490 }),
    tpl("sc-14", "scripture", "Minimalismo Blanco", "Minimal", "sc-bottom-wide", "thin-underline", "slide-up", "fade",
      { primary:"#2563EB", accent:"#475569", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#2563EB", borderColor:"#CBD5E1", borderWidth:1, radius:14, surface:"solid-tv", shadow:60, padding:26, align:"center", fontFamily:"Inter", titleSize:35, subtitleSize:22, fontWeight:600, letterSpacing:0.1, lineHeight:1.4, uppercase:false, textShadow:false }),
    tpl("sc-15", "scripture", "Juvenil Vibrante", "Juvenil", "sc-pill-ref", "neon-glow", "broadcast-pop", "zoom-soft",
      { primary:"#EC4899", accent:"#22D3EE", bg:"#160B26", bgOpacity:93, text:"#FFFFFF", textMuted:"#F9A8D4", borderColor:"#EC4899", borderWidth:2, radius:18, surface:"luminous-edge", shadow:82, padding:26, align:"center", fontFamily:"Montserrat", titleSize:35, subtitleSize:22, fontWeight:800, letterSpacing:0.2, lineHeight:1.38, uppercase:false }),
    tpl("sc-16", "scripture", "Azul Profundo Gracia", "Iglesia", "sc-editorial-quote", "none", "slide-up", "fade",
      { primary:"#0EA5E9", accent:"#7DD3FC", bg:"#082032", bgOpacity:94, text:"#F0F9FF", textMuted:"#7DD3FC", borderColor:"#0284C7", borderWidth:1, radius:16, surface:"satin-grad", shadow:72, padding:26, align:"left", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.42, uppercase:false }),
    tpl("sc-17", "scripture", "Marfil y Olivo", "Editorial", "sc-parchment", "double-frame", "fade", "fade",
      { primary:"#3F6212", accent:"#65A30D", bg:"#F7FEE7", bgOpacity:97, text:"#1A2E05", textMuted:"#3F6212", borderColor:"#84CC16", borderWidth:1, radius:14, surface:"solid-tv", shadow:55, padding:26, align:"center", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.44, uppercase:false, textShadow:false }),
    tpl("sc-18", "scripture", "Banda Oscura Cinematografica", "Glass", "sc-cinema-sub", "gold-rule", "blur-in", "fade",
      { primary:"#F59E0B", accent:"#FDE68A", bg:"#09090B", bgOpacity:84, text:"#FAFAFA", textMuted:"#FCD34D", borderColor:"#3F3F46", borderWidth:1, radius:10, surface:"frosted-grain", shadow:55, padding:22, align:"center", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.3, lineHeight:1.4, uppercase:false }),
    tpl("sc-19", "scripture", "Rojo Pacto", "Iglesia", "sc-side-ref", "none", "slide-left", "fade",
      { primary:"#B91C1C", accent:"#FCA5A5", bg:"#1A0D10", bgOpacity:95, text:"#FFF1F2", textMuted:"#FDA4AF", borderColor:"#DC2626", borderWidth:1, radius:14, surface:"satin-grad", shadow:75, padding:24, align:"left", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.4, uppercase:false }),
    tpl("sc-20", "scripture", "Cielo Matutino", "Moderno", "sc-center-card", "glass-shine", "slide-up", "fade",
      { primary:"#0369A1", accent:"#0284C7", bg:"#F0F9FF", bgOpacity:96, text:"#0C4A6E", textMuted:"#0369A1", borderColor:"#7DD3FC", borderWidth:1, radius:20, surface:"solid-tv", shadow:58, padding:28, align:"center", fontFamily:"Outfit", titleSize:36, subtitleSize:23, fontWeight:700, letterSpacing:0.1, lineHeight:1.4, uppercase:false, textShadow:false }),
    tpl("sc-21", "scripture", "Piedra y Bronce", "Elegante", "sc-parchment", "brackets", "fade", "fade",
      { primary:"#EA580C", accent:"#FDBA74", bg:"#1C1917", bgOpacity:94, text:"#FAFAF9", textMuted:"#FDBA74", borderColor:"#EA580C", borderWidth:1, radius:10, surface:"matte", shadow:70, padding:26, align:"center", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.3, lineHeight:1.44, uppercase:false }),
    tpl("sc-22", "scripture", "Barra Noticias Estudio", "Broadcast", "sc-ribbon-hdr", "none", "wipe-left", "wipe-left",
      { primary:"#0F766E", accent:"#2DD4BF", bg:"#0B1418", bgOpacity:96, text:"#FFFFFF", textMuted:"#99F6E4", borderColor:"#14B8A6", borderWidth:1, radius:10, surface:"solid-tv", shadow:68, padding:22, align:"left", fontFamily:"Inter", titleSize:34, subtitleSize:22, fontWeight:700, letterSpacing:0.2, lineHeight:1.38, uppercase:false }),
    tpl("sc-23", "scripture", "Noche de Vigilia", "Iglesia", "sc-center-card", "soft-orb", "blur-in", "fade",
      { primary:"#3B82F6", accent:"#8B5CF6", bg:"#090D1F", bgOpacity:93, text:"#F8FAFC", textMuted:"#A5B4FC", borderColor:"#4F46E5", borderWidth:1, radius:20, surface:"luminous-edge", shadow:78, padding:28, align:"center", fontFamily:"Playfair Display", titleSize:37, subtitleSize:23, fontWeight:600, letterSpacing:0.3, lineHeight:1.44, uppercase:false }),
    tpl("sc-24", "scripture", "Lectura Minimal Izquierda", "Minimal", "sc-split-vertical", "none", "slide-left", "fade",
      { primary:"#FFFFFF", accent:"#94A3B8", bg:"#09090B", bgOpacity:84, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#3F3F46", borderWidth:1, radius:8, surface:"outline-minimal", shadow:48, padding:24, align:"left", fontFamily:"Inter", titleSize:35, subtitleSize:22, fontWeight:500, letterSpacing:0.2, lineHeight:1.42, uppercase:false }),
    tpl("sc-25", "scripture", "Salmo Real", "Editorial", "sc-bottom-wide", "top-stripe", "slide-down", "fade",
      { primary:"#CA8A04", accent:"#FEF08A", bg:"#17130B", bgOpacity:95, text:"#FFFBEB", textMuted:"#FDE047", borderColor:"#A16207", borderWidth:1, radius:14, surface:"satin-grad", shadow:75, padding:26, align:"center", fontFamily:"Playfair Display", titleSize:38, subtitleSize:24, fontWeight:600, letterSpacing:0.3, lineHeight:1.44, uppercase:false }),
    tpl("sc-26", "scripture", "Turquesa Vivo", "Moderno", "sc-bottom-wide", "accent-bar", "slide-up", "fade",
      { primary:"#06B6D4", accent:"#22D3EE", bg:"#082026", bgOpacity:94, text:"#ECFEFF", textMuted:"#67E8F9", borderColor:"#0891B2", borderWidth:1, radius:16, surface:"satin-grad", shadow:70, padding:24, align:"left", fontFamily:"Outfit", titleSize:35, subtitleSize:22, fontWeight:600, letterSpacing:0.2, lineHeight:1.4, uppercase:false }),
    tpl("sc-27", "scripture", "Neon Juvenil Biblia", "Juvenil", "sc-fullscreen-focus", "neon-glow", "elastic", "fade",
      { primary:"#22D3EE", accent:"#A855F7", bg:"#090617", bgOpacity:90, text:"#FFFFFF", textMuted:"#67E8F9", borderColor:"#22D3EE", borderWidth:2, radius:18, surface:"luminous-edge", shadow:84, padding:28, align:"center", fontFamily:"Montserrat", titleSize:36, subtitleSize:23, fontWeight:700, letterSpacing:0.3, lineHeight:1.4, uppercase:false }),
    tpl("sc-28", "scripture", "Pastel Suave Familia", "Iglesia", "sc-center-card", "none", "fade", "fade",
      { primary:"#BE123C", accent:"#9F1239", bg:"#FFF1F2", bgOpacity:97, text:"#4C0519", textMuted:"#9F1239", borderColor:"#FDA4AF", borderWidth:1, radius:20, surface:"solid-tv", shadow:55, padding:28, align:"center", fontFamily:"Playfair Display", titleSize:36, subtitleSize:23, fontWeight:600, letterSpacing:0.2, lineHeight:1.44, uppercase:false, textShadow:false }),
    tpl("sc-29", "scripture", "Grafito Limpio", "Minimal", "sc-pill-ref", "none", "slide-up", "fade",
      { primary:"#52525B", accent:"#E4E4E7", bg:"#18181B", bgOpacity:95, text:"#FAFAFA", textMuted:"#D4D4D8", borderColor:"#3F3F46", borderWidth:1, radius:14, surface:"matte", shadow:68, padding:26, align:"center", fontFamily:"Inter", titleSize:35, subtitleSize:22, fontWeight:600, letterSpacing:0.2, lineHeight:1.4, uppercase:false }),
    tpl("sc-30", "scripture", "Proyeccion Sin Caja", "Minimal", "sc-fullscreen-focus", "none", "fade", "fade",
      { primary:"#F59E0B", accent:"#FDE68A", bg:"#020617", bgOpacity:78, text:"#FFFFFF", textMuted:"#FDE68A", borderColor:"#334155", borderWidth:0, radius:12, surface:"outline-minimal", shadow:40, padding:28, align:"center", fontFamily:"Playfair Display", titleSize:42, subtitleSize:25, fontWeight:700, letterSpacing:0.3, lineHeight:1.42, uppercase:false }, { x:11.2, y:26, maxWidth:1490 })
  ];

  // ==========================================================================
  // 3) CUENTA REGRESIVA — 30 PLANTILLAS (15 Compactas + 15 Pantalla Completa 1920x1080)
  // ==========================================================================
  const COUNTDOWN_TEMPLATES = [
    // --- 15 COMPACTAS / FLOTANTES / BARRA / ESQUINA (cd-01..cd-15) ---
    tpl("cd-01", "countdown", "Estudio Central Frosted", "Glass", "cd-big-center", "glass-shine", "zoom-soft", "fade",
      { primary:"#2563EB", accent:"#38BDF8", bg:"#0B1120", bgOpacity:88, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#38BDF8", borderWidth:1, radius:24, surface:"frosted-grain", shadow:78, padding:32, align:"center", fontFamily:"Montserrat", titleSize:98, subtitleSize:23, fontWeight:800, letterSpacing:3.0, uppercase:true }),
    tpl("cd-02", "countdown", "Tarjetas Flip Reloj", "Broadcast", "cd-flip-cards", "none", "slide-up", "fade",
      { primary:"#1D4ED8", accent:"#60A5FA", bg:"#0F172A", bgOpacity:95, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:18, surface:"satin-grad", shadow:80, padding:28, align:"center", fontFamily:"JetBrains Mono", titleSize:88, subtitleSize:22, fontWeight:700, letterSpacing:2.0, uppercase:true }),
    tpl("cd-03", "countdown", "Anillo de Progreso SVG", "Moderno", "cd-progress-ring", "none", "zoom-soft", "zoom-soft",
      { primary:"#10B981", accent:"#34D399", bg:"#061512", bgOpacity:92, text:"#FFFFFF", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:28, surface:"satin-grad", shadow:75, padding:30, align:"center", fontFamily:"Outfit", titleSize:78, subtitleSize:21, fontWeight:800, letterSpacing:2.0, uppercase:true }),
    tpl("cd-04", "countdown", "Capsula Esquina Discreta", "Minimal", "cd-corner-pill", "none", "slide-right", "slide-right",
      { primary:"#DC2626", accent:"#FCA5A5", bg:"#0F172A", bgOpacity:93, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:999, surface:"satin-grad", shadow:65, padding:16, align:"left", fontFamily:"JetBrains Mono", titleSize:44, subtitleSize:18, fontWeight:700, letterSpacing:1.2, uppercase:true }, { x:62, y:5, maxWidth:630 }),
    tpl("cd-05", "countdown", "Minimalismo Ultrafino", "Minimal", "cd-minimal-thin", "center-hairline", "fade", "fade",
      { primary:"#FFFFFF", accent:"#F59E0B", bg:"#05070C", bgOpacity:78, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#334155", borderWidth:0, radius:12, surface:"outline-minimal", shadow:35, padding:28, align:"center", fontFamily:"Outfit", titleSize:108, subtitleSize:23, fontWeight:600, letterSpacing:5.0, uppercase:true }),
    tpl("cd-06", "countdown", "Catedral Dorada", "Iglesia", "cd-editorial-serif", "none", "fade", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#14100C", bgOpacity:93, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#B45309", borderWidth:1, radius:16, surface:"satin-grad", shadow:80, padding:34, align:"center", fontFamily:"Playfair Display", titleSize:96, subtitleSize:23, fontWeight:700, letterSpacing:3.0, uppercase:true }),
    tpl("cd-07", "countdown", "Barra Inferior Pre-Culto", "Broadcast", "cd-broadcast-bar", "top-stripe", "slide-up", "slide-down",
      { primary:"#2563EB", accent:"#F59E0B", bg:"#0B1220", bgOpacity:96, text:"#FFFFFF", textMuted:"#BFDBFE", borderColor:"#2563EB", borderWidth:1, radius:14, surface:"solid-tv", shadow:72, padding:20, align:"left", fontFamily:"Montserrat", titleSize:58, subtitleSize:22, fontWeight:800, letterSpacing:1.5, uppercase:true }, { x:8.07, y:75, maxWidth:1610 }),
    tpl("cd-08", "countdown", "Neon Conferencia Juvenil", "Juvenil", "cd-neon-digital", "neon-glow", "broadcast-pop", "fade",
      { primary:"#EC4899", accent:"#22D3EE", bg:"#0B0616", bgOpacity:92, text:"#FFFFFF", textMuted:"#67E8F9", borderColor:"#EC4899", borderWidth:2, radius:20, surface:"luminous-edge", shadow:88, padding:30, align:"center", fontFamily:"JetBrains Mono", titleSize:94, subtitleSize:22, fontWeight:700, letterSpacing:4.0, uppercase:true }),
    tpl("cd-09", "countdown", "Cajas MIN / SEG Modernas", "Moderno", "cd-stacked-labels", "none", "elastic", "fade",
      { primary:"#6366F1", accent:"#A5B4FC", bg:"#111322", bgOpacity:94, text:"#FFFFFF", textMuted:"#C7D2FE", borderColor:"#4F46E5", borderWidth:1, radius:20, surface:"satin-grad", shadow:76, padding:28, align:"center", fontFamily:"Outfit", titleSize:84, subtitleSize:21, fontWeight:800, letterSpacing:2.0, uppercase:true }),
    tpl("cd-10", "countdown", "Doble Bloque Iglesia + Reloj", "Iglesia", "cd-split-logo", "none", "slide-left", "fade",
      { primary:"#0EA5E9", accent:"#F59E0B", bg:"#0F172A", bgOpacity:94, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#0284C7", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:28, align:"left", fontFamily:"Montserrat", titleSize:82, subtitleSize:22, fontWeight:800, letterSpacing:2.0, uppercase:true }),
    tpl("cd-11", "countdown", "Cine Letterbox", "Editorial", "cd-cinema-box", "brackets", "wipe-center", "fade",
      { primary:"#F59E0B", accent:"#FFFFFF", bg:"#05070C", bgOpacity:90, text:"#FFFFFF", textMuted:"#FDE68A", borderColor:"#F59E0B", borderWidth:2, radius:6, surface:"matte", shadow:72, padding:30, align:"center", fontFamily:"Oswald", titleSize:94, subtitleSize:22, fontWeight:700, letterSpacing:4.5, uppercase:true }),
    tpl("cd-12", "countdown", "Acento Vertical Moderno", "Moderno", "cd-big-center", "accent-bar", "slide-left", "fade",
      { primary:"#14B8A6", accent:"#2DD4BF", bg:"#0A191C", bgOpacity:94, text:"#FFFFFF", textMuted:"#99F6E4", borderColor:"#0D9488", borderWidth:1, radius:16, surface:"satin-grad", shadow:72, padding:28, align:"left", fontFamily:"Outfit", titleSize:88, subtitleSize:22, fontWeight:800, letterSpacing:2.0, uppercase:true }),
    tpl("cd-13", "countdown", "Insignia Arriba Elegante", "Elegante", "cd-big-center", "top-stripe", "slide-down", "fade",
      { primary:"#7C3AED", accent:"#C4B5FD", bg:"#140D26", bgOpacity:93, text:"#FFFFFF", textMuted:"#DDD6FE", borderColor:"#7C3AED", borderWidth:1, radius:22, surface:"satin-grad", shadow:75, padding:30, align:"center", fontFamily:"Montserrat", titleSize:92, subtitleSize:22, fontWeight:800, letterSpacing:2.5, uppercase:true }),
    tpl("cd-14", "countdown", "Poster Impacto Culto", "Juvenil", "cd-big-center", "slash-stripe", "broadcast-pop", "zoom-soft",
      { primary:"#F97316", accent:"#FACC15", bg:"#1A0E0A", bgOpacity:96, text:"#FFFFFF", textMuted:"#FED7AA", borderColor:"#F97316", borderWidth:2, radius:10, surface:"solid-tv", shadow:85, padding:30, align:"center", fontFamily:"Oswald", titleSize:108, subtitleSize:23, fontWeight:700, letterSpacing:3.0, uppercase:true }),
    tpl("cd-15", "countdown", "Blanco Luminoso", "Minimal", "cd-big-center", "thin-underline", "fade", "fade",
      { primary:"#2563EB", accent:"#0F172A", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:22, surface:"solid-tv", shadow:65, padding:32, align:"center", fontFamily:"Inter", titleSize:92, subtitleSize:22, fontWeight:800, letterSpacing:2.5, uppercase:true, textShadow:false }),

    // --- 15 PANTALLA COMPLETA 1920x1080 CON LOGO DE IGLESIA Y FONDO OPCIONAL (cd-16..cd-30) ---
    tpl("cd-16", "countdown", "Pantalla Adoración Azul", "Pantalla Completa", "cd-fs-worship", "soft-orb", "fade", "fade",
      { primary:"#2563EB", accent:"#38BDF8", bg:"#071024", bgOpacity:97, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#1D4ED8", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"center", fontFamily:"Montserrat", titleSize:152, subtitleSize:28, fontWeight:800, letterSpacing:4.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-17", "countdown", "Pantalla Catedral Dorada", "Pantalla Completa", "cd-fs-cathedral", "double-frame", "fade", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#120E0A", bgOpacity:98, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#B45309", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"center", fontFamily:"Playfair Display", titleSize:148, subtitleSize:28, fontWeight:700, letterSpacing:3.5, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-18", "countdown", "Pantalla Dividida Iglesia", "Pantalla Completa", "cd-fs-split", "accent-bar", "slide-left", "fade",
      { primary:"#0EA5E9", accent:"#F59E0B", bg:"#0B1220", bgOpacity:98, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#0284C7", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"left", fontFamily:"Outfit", titleSize:144, subtitleSize:28, fontWeight:800, letterSpacing:3.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-19", "countdown", "Pantalla Anillo Esmeralda", "Pantalla Completa", "cd-fs-ring", "soft-orb", "zoom-soft", "fade",
      { primary:"#10B981", accent:"#6EE7B7", bg:"#041612", bgOpacity:97, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#059669", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"center", fontFamily:"Outfit", titleSize:118, subtitleSize:26, fontWeight:800, letterSpacing:2.5, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-20", "countdown", "Pantalla Flip Estudio TV", "Pantalla Completa", "cd-fs-flip", "top-stripe", "slide-up", "fade",
      { primary:"#2563EB", accent:"#60A5FA", bg:"#0B111E", bgOpacity:98, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#1E3A8A", borderWidth:0, radius:0, surface:"matte", shadow:40, padding:48, align:"center", fontFamily:"JetBrains Mono", titleSize:132, subtitleSize:26, fontWeight:800, letterSpacing:3.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-21", "countdown", "Pantalla Juvenil Neón", "Pantalla Completa", "cd-fs-neon", "neon-glow", "broadcast-pop", "fade",
      { primary:"#EC4899", accent:"#22D3EE", bg:"#0A0515", bgOpacity:98, text:"#FFFFFF", textMuted:"#67E8F9", borderColor:"#EC4899", borderWidth:0, radius:0, surface:"luminous-edge", shadow:45, padding:48, align:"center", fontFamily:"Oswald", titleSize:160, subtitleSize:28, fontWeight:700, letterSpacing:5.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-22", "countdown", "Pantalla Blanco Editorial", "Pantalla Completa", "cd-fs-editorial", "center-hairline", "fade", "fade",
      { primary:"#1D4ED8", accent:"#B45309", bg:"#F8F7F4", bgOpacity:99, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:0, radius:0, surface:"solid-tv", shadow:20, padding:48, align:"center", fontFamily:"Playfair Display", titleSize:154, subtitleSize:27, fontWeight:700, letterSpacing:3.5, uppercase:true, textShadow:false }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-23", "countdown", "Pantalla Púrpura Adoración", "Pantalla Completa", "cd-fs-worship", "glass-shine", "blur-in", "fade",
      { primary:"#8B5CF6", accent:"#F472B6", bg:"#130926", bgOpacity:97, text:"#FFFFFF", textMuted:"#E9D5FF", borderColor:"#7C3AED", borderWidth:0, radius:0, surface:"frosted-grain", shadow:40, padding:48, align:"center", fontFamily:"Outfit", titleSize:152, subtitleSize:28, fontWeight:800, letterSpacing:4.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-24", "countdown", "Pantalla Cobre Cálido", "Pantalla Completa", "cd-fs-cathedral", "gold-rule", "fade", "fade",
      { primary:"#EA580C", accent:"#FDBA74", bg:"#170F0A", bgOpacity:98, text:"#FFF7ED", textMuted:"#FED7AA", borderColor:"#C2410C", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"center", fontFamily:"Playfair Display", titleSize:146, subtitleSize:27, fontWeight:700, letterSpacing:3.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-25", "countdown", "Pantalla Conferencia Split", "Pantalla Completa", "cd-fs-split", "slash-stripe", "broadcast-pop", "fade",
      { primary:"#F97316", accent:"#FACC15", bg:"#0D0F14", bgOpacity:98, text:"#FFFFFF", textMuted:"#FDE68A", borderColor:"#F97316", borderWidth:0, radius:0, surface:"solid-tv", shadow:45, padding:48, align:"left", fontFamily:"Oswald", titleSize:152, subtitleSize:28, fontWeight:700, letterSpacing:4.0, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-26", "countdown", "Pantalla Anillo Dorado", "Pantalla Completa", "cd-fs-ring", "double-frame", "zoom-soft", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#14100A", bgOpacity:98, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#D97706", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"center", fontFamily:"Montserrat", titleSize:118, subtitleSize:26, fontWeight:800, letterSpacing:2.5, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-27", "countdown", "Pantalla Flip Blanco Limpio", "Pantalla Completa", "cd-fs-flip", "thin-underline", "slide-up", "fade",
      { primary:"#0F172A", accent:"#2563EB", bg:"#FFFFFF", bgOpacity:99, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:0, radius:0, surface:"solid-tv", shadow:20, padding:48, align:"center", fontFamily:"Inter", titleSize:128, subtitleSize:26, fontWeight:800, letterSpacing:2.5, uppercase:true, textShadow:false }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-28", "countdown", "Pantalla LED Conferencia", "Pantalla Completa", "cd-fs-neon", "brackets", "fade", "fade",
      { primary:"#EAB308", accent:"#FFFFFF", bg:"#09090B", bgOpacity:98, text:"#FEF08A", textMuted:"#E4E4E7", borderColor:"#EAB308", borderWidth:0, radius:0, surface:"luminous-edge", shadow:45, padding:48, align:"center", fontFamily:"JetBrains Mono", titleSize:152, subtitleSize:26, fontWeight:700, letterSpacing:4.5, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-29", "countdown", "Pantalla Noche Minimal", "Pantalla Completa", "cd-fs-editorial", "brackets", "fade", "fade",
      { primary:"#38BDF8", accent:"#E0F2FE", bg:"#030712", bgOpacity:98, text:"#F8FAFC", textMuted:"#7DD3FC", borderColor:"#0EA5E9", borderWidth:0, radius:0, surface:"matte", shadow:35, padding:48, align:"center", fontFamily:"Montserrat", titleSize:156, subtitleSize:27, fontWeight:700, letterSpacing:4.5, uppercase:true }, { x:5, y:5, maxWidth:1728 }),
    tpl("cd-30", "countdown", "Pantalla Turquesa Culto", "Pantalla Completa", "cd-fs-worship", "top-stripe", "zoom-soft", "fade",
      { primary:"#06B6D4", accent:"#67E8F9", bg:"#04181E", bgOpacity:97, text:"#ECFEFF", textMuted:"#A5F3FC", borderColor:"#0891B2", borderWidth:0, radius:0, surface:"satin-grad", shadow:40, padding:48, align:"center", fontFamily:"Inter", titleSize:150, subtitleSize:27, fontWeight:800, letterSpacing:3.5, uppercase:true }, { x:5, y:5, maxWidth:1728 })
  ];

  // ==========================================================================
  // 4) CINTILLO / TICKER — 30 PLANTILLAS DISTINTAS (9 geometrias reales, Title Safe y<=88%)
  // ==========================================================================
  const TICKER_TEMPLATES = [
    tpl("tk-01", "ticker", "Noticiero Iglesia Azul", "Broadcast", "tk-news-ribbon", "none", "slide-up", "slide-down",
      { primary:"#1D4ED8", accent:"#F59E0B", bg:"#0F172A", bgOpacity:95, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#3B82F6", borderWidth:1, radius:8, surface:"solid-tv", shadow:60, padding:12, align:"left", fontFamily:"Inter", titleSize:24, subtitleSize:19, fontWeight:700, letterSpacing:0.4, uppercase:false }),
    tpl("tk-02", "ticker", "Capsula Flotante Moderna", "Moderno", "tk-floating-pill", "none", "slide-up", "fade",
      { primary:"#2563EB", accent:"#38BDF8", bg:"#0F172A", bgOpacity:94, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#38BDF8", borderWidth:1, radius:999, surface:"satin-grad", shadow:68, padding:12, align:"left", fontFamily:"Inter", titleSize:24, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-03", "ticker", "Acrilico Translucido", "Glass", "tk-floating-pill", "glass-shine", "blur-in", "fade",
      { primary:"#38BDF8", accent:"#FFFFFF", bg:"#0F172A", bgOpacity:84, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#93C5FD", borderWidth:1, radius:16, surface:"frosted-grain", shadow:58, padding:12, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:19, fontWeight:600, letterSpacing:0.3, uppercase:false }),
    tpl("tk-04", "ticker", "Linea Dorada Superior", "Iglesia", "tk-top-line", "top-stripe", "slide-up", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#14110D", bgOpacity:94, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#D97706", borderWidth:1, radius:10, surface:"satin-grad", shadow:62, padding:13, align:"left", fontFamily:"Playfair Display", titleSize:24, subtitleSize:19, fontWeight:600, letterSpacing:0.4, uppercase:false }),
    tpl("tk-05", "ticker", "Insignia Roja Separada", "Broadcast", "tk-split-badge", "none", "wipe-left", "slide-down",
      { primary:"#DC2626", accent:"#FACC15", bg:"#111827", bgOpacity:96, text:"#FFFFFF", textMuted:"#F3F4F6", borderColor:"#DC2626", borderWidth:1, radius:10, surface:"solid-tv", shadow:68, padding:12, align:"left", fontFamily:"Montserrat", titleSize:23, subtitleSize:19, fontWeight:800, letterSpacing:0.5, uppercase:true }),
    tpl("tk-06", "ticker", "Doble Borde Editorial", "Editorial", "tk-church-bullet", "double-frame", "fade", "fade",
      { primary:"#CA8A04", accent:"#FEF08A", bg:"#18140F", bgOpacity:95, text:"#FEFCE8", textMuted:"#FDE047", borderColor:"#CA8A04", borderWidth:1, radius:10, surface:"matte", shadow:62, padding:13, align:"left", fontFamily:"Playfair Display", titleSize:24, subtitleSize:19, fontWeight:600, letterSpacing:0.3, uppercase:false }),
    tpl("tk-07", "ticker", "Cabecera Elevada Adoracion", "Iglesia", "tk-elevated-cap", "soft-orb", "slide-up", "fade",
      { primary:"#7C3AED", accent:"#EC4899", bg:"#170D2E", bgOpacity:94, text:"#FFFFFF", textMuted:"#F5D0FE", borderColor:"#8B5CF6", borderWidth:1, radius:14, surface:"satin-grad", shadow:72, padding:12, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:18, fontWeight:700, letterSpacing:0.3, uppercase:false }, { x:5, y:85, maxWidth:1728 }),
    tpl("tk-08", "ticker", "Blanco Limpio Moderno", "Minimal", "tk-boxed-tag", "top-stripe", "slide-up", "slide-down",
      { primary:"#2563EB", accent:"#0F172A", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:12, surface:"solid-tv", shadow:55, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.2, uppercase:false, textShadow:false }),
    tpl("tk-09", "ticker", "Diagonal Juvenil", "Juvenil", "tk-youth-diagonal", "slash-stripe", "broadcast-pop", "slide-down",
      { primary:"#EC4899", accent:"#F97316", bg:"#160E24", bgOpacity:96, text:"#FFFFFF", textMuted:"#FBCFE8", borderColor:"#EC4899", borderWidth:1, radius:8, surface:"solid-tv", shadow:75, padding:12, align:"left", fontFamily:"Oswald", titleSize:26, subtitleSize:20, fontWeight:700, letterSpacing:0.8, uppercase:true }),
    tpl("tk-10", "ticker", "Etiqueta Caja Solida", "Broadcast", "tk-boxed-tag", "none", "slide-left", "slide-left",
      { primary:"#059669", accent:"#34D399", bg:"#061A15", bgOpacity:95, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:12, surface:"satin-grad", shadow:65, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-11", "ticker", "Bruma Nocturna", "Glass", "tk-top-line", "glass-shine", "fade", "fade",
      { primary:"#A855F7", accent:"#38BDF8", bg:"#090D18", bgOpacity:85, text:"#F8FAFC", textMuted:"#CBD5E1", borderColor:"#475569", borderWidth:1, radius:16, surface:"frosted-grain", shadow:58, padding:13, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:19, fontWeight:600, letterSpacing:0.3, uppercase:false }),
    tpl("tk-12", "ticker", "Doble Capa Celeste", "Moderno", "tk-elevated-cap", "none", "elastic", "slide-down",
      { primary:"#0EA5E9", accent:"#38BDF8", bg:"#0B1726", bgOpacity:95, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#0284C7", borderWidth:1, radius:16, surface:"satin-grad", shadow:75, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:18, fontWeight:700, letterSpacing:0.3, uppercase:false }, { x:5, y:85, maxWidth:1728 }),
    tpl("tk-13", "ticker", "Boletin Parroquial", "Iglesia", "tk-church-bullet", "accent-bar", "slide-up", "fade",
      { primary:"#B45309", accent:"#F59E0B", bg:"#FFFBEB", bgOpacity:97, text:"#292524", textMuted:"#78716C", borderColor:"#FDE68A", borderWidth:1, radius:12, surface:"solid-tv", shadow:52, padding:12, align:"left", fontFamily:"Playfair Display", titleSize:24, subtitleSize:19, fontWeight:700, letterSpacing:0.2, uppercase:false, textShadow:false }),
    tpl("tk-14", "ticker", "Neon Cian Juvenil", "Juvenil", "tk-split-badge", "neon-glow", "blur-in", "fade",
      { primary:"#22D3EE", accent:"#A855F7", bg:"#090616", bgOpacity:92, text:"#FFFFFF", textMuted:"#67E8F9", borderColor:"#22D3EE", borderWidth:2, radius:14, surface:"luminous-edge", shadow:82, padding:12, align:"left", fontFamily:"Montserrat", titleSize:23, subtitleSize:18, fontWeight:800, letterSpacing:0.6, uppercase:true }),
    tpl("tk-15", "ticker", "Minimal Sin Borde", "Minimal", "tk-top-line", "thin-underline", "fade", "fade",
      { primary:"#FFFFFF", accent:"#94A3B8", bg:"#09090B", bgOpacity:82, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#3F3F46", borderWidth:0, radius:8, surface:"outline-minimal", shadow:35, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:600, letterSpacing:0.4, uppercase:false }),
    tpl("tk-16", "ticker", "Esmeralda Iglesia", "Iglesia", "tk-news-ribbon", "none", "slide-up", "slide-down",
      { primary:"#047857", accent:"#34D399", bg:"#022C22", bgOpacity:95, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:10, surface:"satin-grad", shadow:62, padding:12, align:"left", fontFamily:"Inter", titleSize:24, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-17", "ticker", "Cobre y Grafito", "Elegante", "tk-church-bullet", "double-frame", "slide-up", "fade",
      { primary:"#EA580C", accent:"#FDBA74", bg:"#181310", bgOpacity:95, text:"#FFF7ED", textMuted:"#FED7AA", borderColor:"#C2410C", borderWidth:1, radius:10, surface:"matte", shadow:65, padding:12, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-18", "ticker", "Capsula Dorada", "Elegante", "tk-floating-pill", "none", "zoom-soft", "fade",
      { primary:"#CA8A04", accent:"#FEF08A", bg:"#17130A", bgOpacity:95, text:"#FFFBEB", textMuted:"#FDE047", borderColor:"#CA8A04", borderWidth:1, radius:999, surface:"satin-grad", shadow:70, padding:12, align:"left", fontFamily:"Playfair Display", titleSize:24, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-19", "ticker", "Azul Conferencia Pro", "Broadcast", "tk-news-ribbon", "none", "wipe-left", "fade",
      { primary:"#0284C7", accent:"#38BDF8", bg:"#082F49", bgOpacity:96, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#0EA5E9", borderWidth:1, radius:8, surface:"solid-tv", shadow:65, padding:12, align:"left", fontFamily:"Montserrat", titleSize:23, subtitleSize:19, fontWeight:800, letterSpacing:0.4, uppercase:false }),
    tpl("tk-20", "ticker", "Contraste Amarillo", "Juvenil", "tk-youth-diagonal", "slash-stripe", "broadcast-pop", "slide-down",
      { primary:"#CA8A04", accent:"#FACC15", bg:"#111111", bgOpacity:97, text:"#FFFFFF", textMuted:"#FEF08A", borderColor:"#EAB308", borderWidth:2, radius:6, surface:"solid-tv", shadow:75, padding:12, align:"left", fontFamily:"Oswald", titleSize:26, subtitleSize:20, fontWeight:700, letterSpacing:0.8, uppercase:true }),
    tpl("tk-21", "ticker", "Rosa Comunidad", "Moderno", "tk-split-badge", "none", "slide-up", "fade",
      { primary:"#E11D48", accent:"#FDA4AF", bg:"#1F0B14", bgOpacity:94, text:"#FFF1F2", textMuted:"#FECDD3", borderColor:"#F43F5E", borderWidth:1, radius:14, surface:"satin-grad", shadow:70, padding:12, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-22", "ticker", "Marfil Editorial", "Editorial", "tk-boxed-tag", "none", "fade", "fade",
      { primary:"#92400E", accent:"#D97706", bg:"#FAF8F5", bgOpacity:97, text:"#1C1917", textMuted:"#57534E", borderColor:"#D6D3D1", borderWidth:1, radius:12, surface:"solid-tv", shadow:52, padding:12, align:"left", fontFamily:"Playfair Display", titleSize:24, subtitleSize:19, fontWeight:700, letterSpacing:0.2, uppercase:false, textShadow:false }),
    tpl("tk-23", "ticker", "Indigo Moderno", "Moderno", "tk-boxed-tag", "none", "slide-up", "fade",
      { primary:"#4F46E5", accent:"#818CF8", bg:"#0F1229", bgOpacity:95, text:"#FFFFFF", textMuted:"#C7D2FE", borderColor:"#6366F1", borderWidth:1, radius:14, surface:"satin-grad", shadow:70, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-24", "ticker", "Banda Grafito TV", "Broadcast", "tk-news-ribbon", "none", "slide-up", "slide-down",
      { primary:"#3F3F46", accent:"#38BDF8", bg:"#18181B", bgOpacity:96, text:"#FAFAFA", textMuted:"#CBD5E1", borderColor:"#52525B", borderWidth:1, radius:8, surface:"matte", shadow:62, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.4, uppercase:false }),
    tpl("tk-25", "ticker", "Amanecer Coral", "Iglesia", "tk-elevated-cap", "soft-orb", "slide-up", "fade",
      { primary:"#F97316", accent:"#F43F5E", bg:"#241114", bgOpacity:94, text:"#FFFFFF", textMuted:"#FED7AA", borderColor:"#FB923C", borderWidth:1, radius:14, surface:"satin-grad", shadow:72, padding:12, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:18, fontWeight:700, letterSpacing:0.3, uppercase:false }, { x:5, y:85, maxWidth:1728 }),
    tpl("tk-26", "ticker", "Turquesa Vivo", "Moderno", "tk-floating-pill", "none", "slide-up", "fade",
      { primary:"#0D9488", accent:"#2DD4BF", bg:"#061C1B", bgOpacity:94, text:"#F0FDFA", textMuted:"#99F6E4", borderColor:"#14B8A6", borderWidth:1, radius:999, surface:"satin-grad", shadow:70, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-27", "ticker", "Acrilico Blanco", "Glass", "tk-floating-pill", "glass-shine", "fade", "fade",
      { primary:"#1D4ED8", accent:"#3B82F6", bg:"#FFFFFF", bgOpacity:92, text:"#0F172A", textMuted:"#334155", borderColor:"#CBD5E1", borderWidth:1, radius:16, surface:"frosted-grain", shadow:52, padding:12, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.2, uppercase:false, textShadow:false }),
    tpl("tk-28", "ticker", "Cintillo Superior Title Safe", "Broadcast", "tk-news-ribbon", "none", "slide-down", "slide-up",
      { primary:"#2563EB", accent:"#F59E0B", bg:"#0B1120", bgOpacity:95, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#3B82F6", borderWidth:1, radius:10, surface:"solid-tv", shadow:58, padding:11, align:"left", fontFamily:"Inter", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.4, uppercase:false }, { x:5, y:5, maxWidth:1728 }),
    tpl("tk-29", "ticker", "Boletin Nocturno", "Iglesia", "tk-church-bullet", "accent-bar", "slide-up", "fade",
      { primary:"#8B5CF6", accent:"#C4B5FD", bg:"#110E22", bgOpacity:95, text:"#F5F3FF", textMuted:"#DDD6FE", borderColor:"#7C3AED", borderWidth:1, radius:12, surface:"satin-grad", shadow:68, padding:12, align:"left", fontFamily:"Outfit", titleSize:23, subtitleSize:19, fontWeight:700, letterSpacing:0.3, uppercase:false }),
    tpl("tk-30", "ticker", "Subtitulo Discreto", "Minimal", "tk-top-line", "thin-underline", "fade", "fade",
      { primary:"#F59E0B", accent:"#FDE68A", bg:"#09090B", bgOpacity:84, text:"#FAFAFA", textMuted:"#FDE68A", borderColor:"#52525B", borderWidth:0, radius:10, surface:"outline-minimal", shadow:42, padding:11, align:"left", fontFamily:"Inter", titleSize:22, subtitleSize:18, fontWeight:600, letterSpacing:0.4, uppercase:false })
  ];

  // ==========================================================================
  // 5) LOGO / MOSCA EN VIVO + RELOJ — 30 PLANTILLAS DISTINTAS (9 geometrias reales)
  // ==========================================================================
  const BUG_TEMPLATES = [
    tpl("bg-01", "bug", "Capsula EN VIVO + Reloj", "Broadcast", "bg-live-pill", "none", "fade", "fade",
      { primary:"#DC2626", accent:"#F87171", bg:"#0F172A", bgOpacity:92, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#EF4444", borderWidth:1, radius:999, surface:"satin-grad", shadow:58, padding:11, align:"left", fontFamily:"Montserrat", titleSize:20, subtitleSize:18, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-02", "bug", "Logo Iglesia + Directo", "Iglesia", "bg-logo-live", "none", "slide-left", "fade",
      { primary:"#DC2626", accent:"#F59E0B", bg:"#0F172A", bgOpacity:93, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:14, surface:"satin-grad", shadow:65, padding:12, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.8, uppercase:true }),
    tpl("bg-03", "bug", "Barra TV 3 Celdas + Hora", "Broadcast", "bg-live-clock", "none", "wipe-left", "fade",
      { primary:"#DC2626", accent:"#FACC15", bg:"#111827", bgOpacity:96, text:"#FFFFFF", textMuted:"#E5E7EB", borderColor:"#374151", borderWidth:1, radius:8, surface:"solid-tv", shadow:62, padding:10, align:"left", fontFamily:"Montserrat", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-04", "bug", "Punto Minimalista", "Minimal", "bg-minimal-dot", "none", "fade", "fade",
      { primary:"#EF4444", accent:"#FFFFFF", bg:"#090D16", bgOpacity:78, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#475569", borderWidth:1, radius:999, surface:"outline-minimal", shadow:35, padding:10, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:1.4, uppercase:true }),
    tpl("bg-05", "bug", "Acrilico Esquina", "Glass", "bg-live-pill", "glass-shine", "blur-in", "fade",
      { primary:"#EF4444", accent:"#38BDF8", bg:"#0F172A", bgOpacity:84, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#93C5FD", borderWidth:1, radius:16, surface:"frosted-grain", shadow:54, padding:12, align:"left", fontFamily:"Outfit", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:1.0, uppercase:true }),
    tpl("bg-06", "bug", "Insignia Apilada Vertical", "Iglesia", "bg-stacked-badge", "none", "slide-down", "fade",
      { primary:"#DC2626", accent:"#93C5FD", bg:"#0F172A", bgOpacity:94, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#3B82F6", borderWidth:1, radius:12, surface:"satin-grad", shadow:65, padding:12, align:"center", fontFamily:"Montserrat", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-07", "bug", "Etiqueta Vertical Acento", "Moderno", "bg-live-pill", "accent-bar", "slide-left", "fade",
      { primary:"#EF4444", accent:"#F59E0B", bg:"#0B1120", bgOpacity:94, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:10, surface:"satin-grad", shadow:62, padding:12, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true }),
    tpl("bg-08", "bug", "Sello Dorado Iglesia", "Elegante", "bg-gold-seal", "gold-rule", "zoom-soft", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#16120B", bgOpacity:94, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#D97706", borderWidth:1, radius:14, surface:"satin-grad", shadow:70, padding:12, align:"left", fontFamily:"Playfair Display", titleSize:20, subtitleSize:17, fontWeight:700, letterSpacing:1.0, uppercase:true }),
    tpl("bg-09", "bug", "Pulso Neon Juvenil", "Juvenil", "bg-live-pill", "neon-glow", "broadcast-pop", "fade",
      { primary:"#EC4899", accent:"#22D3EE", bg:"#090616", bgOpacity:92, text:"#FFFFFF", textMuted:"#67E8F9", borderColor:"#EC4899", borderWidth:2, radius:999, surface:"luminous-edge", shadow:80, padding:11, align:"left", fontFamily:"Montserrat", titleSize:19, subtitleSize:17, fontWeight:900, letterSpacing:1.2, uppercase:true }),
    tpl("bg-10", "bug", "Chip Blanco Puro", "Minimal", "bg-live-pill", "none", "fade", "fade",
      { primary:"#DC2626", accent:"#0F172A", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:999, surface:"solid-tv", shadow:52, padding:11, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true, textShadow:false }),
    tpl("bg-11", "bug", "Doble Capsula Separada", "Moderno", "bg-dual-cap", "none", "slide-left", "fade",
      { primary:"#DC2626", accent:"#38BDF8", bg:"#0F172A", bgOpacity:94, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#334155", borderWidth:1, radius:999, surface:"satin-grad", shadow:62, padding:10, align:"left", fontFamily:"Montserrat", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-12", "bug", "Marco Esquina Cine", "Editorial", "bg-framed-corner", "brackets", "fade", "fade",
      { primary:"#F59E0B", accent:"#EF4444", bg:"#090D16", bgOpacity:88, text:"#FFFFFF", textMuted:"#FDE68A", borderColor:"#F59E0B", borderWidth:2, radius:6, surface:"matte", shadow:58, padding:13, align:"left", fontFamily:"JetBrains Mono", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:1.2, uppercase:true }),
    tpl("bg-13", "bug", "Cinta Diagonal TV", "Broadcast", "bg-ribbon-corner", "slash-stripe", "slide-left", "slide-left",
      { primary:"#DC2626", accent:"#FACC15", bg:"#111111", bgOpacity:96, text:"#FFFFFF", textMuted:"#FDE047", borderColor:"#DC2626", borderWidth:0, radius:4, surface:"solid-tv", shadow:70, padding:11, align:"left", fontFamily:"Oswald", titleSize:21, subtitleSize:17, fontWeight:700, letterSpacing:1.1, uppercase:true }),
    tpl("bg-14", "bug", "Emblema Circular Iglesia", "Iglesia", "bg-circular-emblem", "none", "zoom-soft", "fade",
      { primary:"#1D4ED8", accent:"#F59E0B", bg:"#0B132B", bgOpacity:94, text:"#FFFFFF", textMuted:"#BFDBFE", borderColor:"#3B82F6", borderWidth:2, radius:999, surface:"satin-grad", shadow:70, padding:11, align:"left", fontFamily:"Outfit", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true }),
    tpl("bg-15", "bug", "Mosca Broadcast Clasica", "Broadcast", "bg-broadcast-bug", "none", "fade", "fade",
      { primary:"#B91C1C", accent:"#38BDF8", bg:"#0F172A", bgOpacity:96, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#475569", borderWidth:1, radius:6, surface:"solid-tv", shadow:62, padding:10, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-16", "bug", "Verde En Directo", "Iglesia", "bg-live-pill", "none", "fade", "fade",
      { primary:"#16A34A", accent:"#4ADE80", bg:"#052E16", bgOpacity:93, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#22C55E", borderWidth:1, radius:999, surface:"satin-grad", shadow:58, padding:11, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-17", "bug", "Purpura Adoracion Live", "Iglesia", "bg-live-pill", "soft-orb", "blur-in", "fade",
      { primary:"#8B5CF6", accent:"#F472B6", bg:"#150B2E", bgOpacity:92, text:"#FFFFFF", textMuted:"#E9D5FF", borderColor:"#8B5CF6", borderWidth:1, radius:16, surface:"luminous-edge", shadow:68, padding:12, align:"left", fontFamily:"Outfit", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-18", "bug", "Azul Real Logo", "Iglesia", "bg-logo-live", "none", "slide-left", "fade",
      { primary:"#2563EB", accent:"#38BDF8", bg:"#082032", bgOpacity:94, text:"#FFFFFF", textMuted:"#BAE6FD", borderColor:"#0EA5E9", borderWidth:1, radius:14, surface:"satin-grad", shadow:65, padding:12, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true }),
    tpl("bg-19", "bug", "Editorial Marfil", "Editorial", "bg-live-pill", "gold-rule", "fade", "fade",
      { primary:"#B45309", accent:"#DC2626", bg:"#FAF8F5", bgOpacity:97, text:"#1C1917", textMuted:"#57534E", borderColor:"#D97706", borderWidth:1, radius:12, surface:"solid-tv", shadow:52, padding:11, align:"left", fontFamily:"Playfair Display", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:0.9, uppercase:true, textShadow:false }),
    tpl("bg-20", "bug", "Esquina Derecha Reloj", "Broadcast", "bg-live-clock", "none", "slide-right", "fade",
      { primary:"#DC2626", accent:"#38BDF8", bg:"#0F172A", bgOpacity:95, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:10, surface:"solid-tv", shadow:62, padding:10, align:"left", fontFamily:"Montserrat", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }, { x:66, y:5, maxWidth:560 }),
    tpl("bg-21", "bug", "Cobre Directo", "Elegante", "bg-gold-seal", "gold-rule", "fade", "fade",
      { primary:"#EA580C", accent:"#FDBA74", bg:"#1A110C", bgOpacity:94, text:"#FFF7ED", textMuted:"#FED7AA", borderColor:"#EA580C", borderWidth:1, radius:12, surface:"satin-grad", shadow:65, padding:12, align:"left", fontFamily:"Outfit", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.0, uppercase:true }),
    tpl("bg-22", "bug", "Neon Cian Live", "Juvenil", "bg-dual-cap", "neon-glow", "elastic", "fade",
      { primary:"#06B6D4", accent:"#22D3EE", bg:"#061A20", bgOpacity:92, text:"#ECFEFF", textMuted:"#A5F3FC", borderColor:"#22D3EE", borderWidth:2, radius:999, surface:"luminous-edge", shadow:80, padding:10, align:"left", fontFamily:"Montserrat", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:1.1, uppercase:true }),
    tpl("bg-23", "bug", "Grafito Discreto", "Minimal", "bg-minimal-dot", "none", "fade", "fade",
      { primary:"#EF4444", accent:"#A1A1AA", bg:"#18181B", bgOpacity:90, text:"#FAFAFA", textMuted:"#D4D4D8", borderColor:"#3F3F46", borderWidth:1, radius:12, surface:"matte", shadow:48, padding:10, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:1.0, uppercase:true }),
    tpl("bg-24", "bug", "Doble Capsula Dorada", "Elegante", "bg-dual-cap", "none", "slide-left", "fade",
      { primary:"#CA8A04", accent:"#FDE047", bg:"#17130A", bgOpacity:95, text:"#FFFBEB", textMuted:"#FDE047", borderColor:"#CA8A04", borderWidth:1, radius:999, surface:"satin-grad", shadow:65, padding:10, align:"left", fontFamily:"Playfair Display", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:0.9, uppercase:true }),
    tpl("bg-25", "bug", "Vertical Azul", "Moderno", "bg-live-pill", "accent-bar", "slide-left", "fade",
      { primary:"#3B82F6", accent:"#60A5FA", bg:"#0F172A", bgOpacity:94, text:"#FFFFFF", textMuted:"#93C5FD", borderColor:"#2563EB", borderWidth:1, radius:12, surface:"satin-grad", shadow:62, padding:12, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true }),
    tpl("bg-26", "bug", "Amarillo Urbano", "Juvenil", "bg-ribbon-corner", "slash-stripe", "broadcast-pop", "fade",
      { primary:"#CA8A04", accent:"#FACC15", bg:"#111111", bgOpacity:96, text:"#FFFFFF", textMuted:"#FEF08A", borderColor:"#EAB308", borderWidth:2, radius:6, surface:"solid-tv", shadow:72, padding:11, align:"left", fontFamily:"Oswald", titleSize:21, subtitleSize:17, fontWeight:700, letterSpacing:1.1, uppercase:true }),
    tpl("bg-27", "bug", "Acrilico Claro", "Glass", "bg-live-pill", "glass-shine", "fade", "fade",
      { primary:"#DC2626", accent:"#2563EB", bg:"#FFFFFF", bgOpacity:90, text:"#0F172A", textMuted:"#334155", borderColor:"#CBD5E1", borderWidth:1, radius:16, surface:"frosted-grain", shadow:48, padding:12, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true, textShadow:false }),
    tpl("bg-28", "bug", "Apilado Dorado", "Iglesia", "bg-stacked-badge", "none", "slide-down", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#1C1917", bgOpacity:95, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#D97706", borderWidth:1, radius:12, surface:"satin-grad", shadow:65, padding:12, align:"center", fontFamily:"Playfair Display", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:1.0, uppercase:true }),
    tpl("bg-29", "bug", "Emblema Esmeralda", "Iglesia", "bg-circular-emblem", "none", "zoom-soft", "fade",
      { primary:"#059669", accent:"#34D399", bg:"#022C22", bgOpacity:94, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:2, radius:999, surface:"satin-grad", shadow:65, padding:11, align:"left", fontFamily:"Inter", titleSize:19, subtitleSize:17, fontWeight:800, letterSpacing:0.9, uppercase:true }),
    tpl("bg-30", "bug", "Solo Texto Limpio", "Minimal", "bg-framed-corner", "thin-underline", "fade", "fade",
      { primary:"#EF4444", accent:"#FFFFFF", bg:"#05070C", bgOpacity:78, text:"#FFFFFF", textMuted:"#E2E8F0", borderColor:"#334155", borderWidth:0, radius:6, surface:"outline-minimal", shadow:35, padding:10, align:"left", fontFamily:"JetBrains Mono", titleSize:19, subtitleSize:17, fontWeight:700, letterSpacing:1.4, uppercase:true })
  ];

  // ==========================================================================
  // 6) TARJETA DE OFRENDAS / QR / REDES — 30 PLANTILLAS DISTINTAS (9 geometrias reales)
  // ==========================================================================
  const GIVING_TEMPLATES = [
    tpl("gv-01", "giving", "Ofrenda Esmeralda QR", "Iglesia", "gv-qr-left", "accent-bar", "slide-right", "slide-right",
      { primary:"#059669", accent:"#34D399", bg:"#0B1320", bgOpacity:94, text:"#FFFFFF", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:18, surface:"satin-grad", shadow:72, padding:22, align:"left", fontFamily:"Outfit", titleSize:28, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-02", "giving", "Acrilico QR Derecha", "Glass", "gv-qr-right", "glass-shine", "blur-in", "fade",
      { primary:"#38BDF8", accent:"#7DD3FC", bg:"#0F172A", bgOpacity:86, text:"#FFFFFF", textMuted:"#E0F2FE", borderColor:"#7DD3FC", borderWidth:1, radius:22, surface:"frosted-grain", shadow:70, padding:22, align:"left", fontFamily:"Inter", titleSize:28, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-03", "giving", "QR Compacto Esquina", "Minimal", "gv-compact-qr", "top-stripe", "zoom-soft", "fade",
      { primary:"#2563EB", accent:"#60A5FA", bg:"#0F172A", bgOpacity:95, text:"#FFFFFF", textMuted:"#BFDBFE", borderColor:"#3B82F6", borderWidth:1, radius:18, surface:"satin-grad", shadow:70, padding:18, align:"center", fontFamily:"Inter", titleSize:25, subtitleSize:19, fontWeight:800, letterSpacing:0.2, lineHeight:1.3, uppercase:false }, { x:72, y:49, maxWidth:440 }),
    tpl("gv-04", "giving", "Tarjeta Redes Apilada", "Moderno", "gv-social-stack", "none", "slide-right", "slide-right",
      { primary:"#7C3AED", accent:"#EC4899", bg:"#140D26", bgOpacity:94, text:"#FFFFFF", textMuted:"#E9D5FF", borderColor:"#8B5CF6", borderWidth:1, radius:20, surface:"satin-grad", shadow:75, padding:22, align:"left", fontFamily:"Outfit", titleSize:28, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-05", "giving", "Banner Inferior con QR", "Broadcast", "gv-banner-bottom", "none", "slide-up", "slide-down",
      { primary:"#1D4ED8", accent:"#F59E0B", bg:"#0B1120", bgOpacity:96, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#3B82F6", borderWidth:1, radius:16, surface:"solid-tv", shadow:75, padding:20, align:"left", fontFamily:"Inter", titleSize:28, subtitleSize:20, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false }, { x:14.06, y:73, maxWidth:1380 }),
    tpl("gv-06", "giving", "Editorial Dorado Siembra", "Elegante", "gv-editorial", "double-frame", "fade", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#16120B", bgOpacity:95, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#D97706", borderWidth:1, radius:14, surface:"satin-grad", shadow:78, padding:24, align:"left", fontFamily:"Playfair Display", titleSize:30, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.38, uppercase:false }),
    tpl("gv-07", "giving", "Tarjeta Dividida Bicolor", "Moderno", "gv-split-color", "none", "slide-right", "slide-right",
      { primary:"#0284C7", accent:"#38BDF8", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:18, surface:"solid-tv", shadow:70, padding:20, align:"left", fontFamily:"Inter", titleSize:27, subtitleSize:19, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false, textShadow:false }),
    tpl("gv-08", "giving", "Cabecera Banda Verde", "Iglesia", "gv-header-band", "none", "elastic", "zoom-soft",
      { primary:"#059669", accent:"#34D399", bg:"#061C16", bgOpacity:95, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:20, align:"left", fontFamily:"Outfit", titleSize:26, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-09", "giving", "Oro Nocturno Diezmos", "Iglesia", "gv-qr-left", "double-frame", "zoom-soft", "fade",
      { primary:"#CA8A04", accent:"#FEF08A", bg:"#14110B", bgOpacity:95, text:"#FEFCE8", textMuted:"#FDE047", borderColor:"#CA8A04", borderWidth:2, radius:14, surface:"matte", shadow:80, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:29, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.38, uppercase:false }),
    tpl("gv-10", "giving", "Blanco Limpio Iglesia", "Minimal", "gv-qr-left", "top-stripe", "slide-up", "fade",
      { primary:"#2563EB", accent:"#1E293B", bg:"#F8FAFC", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:18, surface:"solid-tv", shadow:65, padding:22, align:"left", fontFamily:"Inter", titleSize:27, subtitleSize:19, fontWeight:800, letterSpacing:0.1, lineHeight:1.35, uppercase:false, textShadow:false }),
    tpl("gv-11", "giving", "Juvenil Neon Conecta", "Juvenil", "gv-split-color", "neon-glow", "broadcast-pop", "fade",
      { primary:"#EC4899", accent:"#22D3EE", bg:"#0B0618", bgOpacity:93, text:"#FFFFFF", textMuted:"#F9A8D4", borderColor:"#EC4899", borderWidth:2, radius:20, surface:"luminous-edge", shadow:84, padding:20, align:"left", fontFamily:"Montserrat", titleSize:27, subtitleSize:19, fontWeight:800, letterSpacing:0.4, lineHeight:1.35, uppercase:true }),
    tpl("gv-12", "giving", "Panel Lateral Vertical", "Broadcast", "gv-vertical-side", "accent-bar", "slide-right", "slide-right",
      { primary:"#4F46E5", accent:"#818CF8", bg:"#0F1229", bgOpacity:95, text:"#FFFFFF", textMuted:"#C7D2FE", borderColor:"#6366F1", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:22, align:"center", fontFamily:"Inter", titleSize:26, subtitleSize:19, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false }, { x:72, y:44, maxWidth:440 }),
    tpl("gv-13", "giving", "Barra Minimal Redes", "Minimal", "gv-handle-bar", "thin-underline", "slide-up", "fade",
      { primary:"#F59E0B", accent:"#FDE68A", bg:"#090D16", bgOpacity:90, text:"#FFFFFF", textMuted:"#CBD5E1", borderColor:"#334155", borderWidth:1, radius:14, surface:"outline-minimal", shadow:55, padding:18, align:"left", fontFamily:"Inter", titleSize:26, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.3, uppercase:false }, { x:20.31, y:78, maxWidth:1140 }),
    tpl("gv-14", "giving", "Marco Cine QR", "Editorial", "gv-qr-left", "brackets", "fade", "fade",
      { primary:"#F59E0B", accent:"#FBBF24", bg:"#090D16", bgOpacity:92, text:"#FFFFFF", textMuted:"#FDE68A", borderColor:"#F59E0B", borderWidth:2, radius:8, surface:"matte", shadow:75, padding:22, align:"left", fontFamily:"Montserrat", titleSize:27, subtitleSize:19, fontWeight:700, letterSpacing:0.3, lineHeight:1.35, uppercase:false }),
    tpl("gv-15", "giving", "Gradiente Adoracion QR", "Iglesia", "gv-qr-right", "soft-orb", "slide-right", "fade",
      { primary:"#6D28D9", accent:"#EC4899", bg:"#150B2E", bgOpacity:93, text:"#FFFFFF", textMuted:"#F5D0FE", borderColor:"#8B5CF6", borderWidth:1, radius:20, surface:"luminous-edge", shadow:78, padding:22, align:"left", fontFamily:"Outfit", titleSize:28, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-16", "giving", "Azul Real Ofrendas", "Iglesia", "gv-header-band", "none", "slide-up", "fade",
      { primary:"#1D4ED8", accent:"#60A5FA", bg:"#081B33", bgOpacity:95, text:"#FFFFFF", textMuted:"#BFDBFE", borderColor:"#2563EB", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:20, align:"left", fontFamily:"Inter", titleSize:27, subtitleSize:19, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-17", "giving", "Arena Calida Generosidad", "Iglesia", "gv-editorial", "gold-rule", "fade", "fade",
      { primary:"#B45309", accent:"#D97706", bg:"#FFFBEB", bgOpacity:97, text:"#292524", textMuted:"#78716C", borderColor:"#FDE68A", borderWidth:1, radius:16, surface:"solid-tv", shadow:60, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:29, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.38, uppercase:false, textShadow:false }),
    tpl("gv-18", "giving", "Compacto Dorado", "Elegante", "gv-compact-qr", "gold-rule", "zoom-soft", "fade",
      { primary:"#D97706", accent:"#FDE68A", bg:"#16120B", bgOpacity:95, text:"#FFFBEB", textMuted:"#FCD34D", borderColor:"#D97706", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:18, align:"center", fontFamily:"Playfair Display", titleSize:25, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.3, uppercase:false }, { x:72, y:49, maxWidth:440 }),
    tpl("gv-19", "giving", "Banner Verde Misiones", "Iglesia", "gv-banner-bottom", "none", "slide-up", "slide-down",
      { primary:"#059669", accent:"#34D399", bg:"#031C16", bgOpacity:96, text:"#ECFDF5", textMuted:"#A7F3D0", borderColor:"#10B981", borderWidth:1, radius:16, surface:"satin-grad", shadow:75, padding:20, align:"left", fontFamily:"Outfit", titleSize:28, subtitleSize:20, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false }, { x:14.06, y:73, maxWidth:1380 }),
    tpl("gv-20", "giving", "Coral Comunidad", "Moderno", "gv-social-stack", "none", "slide-right", "fade",
      { primary:"#F97316", accent:"#F43F5E", bg:"#241114", bgOpacity:94, text:"#FFFFFF", textMuted:"#FED7AA", borderColor:"#FB923C", borderWidth:1, radius:18, surface:"satin-grad", shadow:75, padding:22, align:"left", fontFamily:"Outfit", titleSize:28, subtitleSize:20, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-21", "giving", "Turquesa Digital", "Moderno", "gv-header-band", "none", "slide-right", "fade",
      { primary:"#06B6D4", accent:"#67E8F9", bg:"#061C22", bgOpacity:95, text:"#ECFEFF", textMuted:"#A5F3FC", borderColor:"#0891B2", borderWidth:1, radius:20, surface:"satin-grad", shadow:75, padding:20, align:"left", fontFamily:"Inter", titleSize:26, subtitleSize:19, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-22", "giving", "Rojo Donacion TV", "Broadcast", "gv-split-color", "none", "wipe-left", "fade",
      { primary:"#DC2626", accent:"#FACC15", bg:"#111827", bgOpacity:96, text:"#FFFFFF", textMuted:"#FECACA", borderColor:"#DC2626", borderWidth:1, radius:14, surface:"solid-tv", shadow:75, padding:20, align:"left", fontFamily:"Montserrat", titleSize:27, subtitleSize:19, fontWeight:800, letterSpacing:0.3, lineHeight:1.35, uppercase:false }),
    tpl("gv-23", "giving", "Grafito Pro QR", "Broadcast", "gv-qr-left", "accent-bar", "slide-right", "fade",
      { primary:"#38BDF8", accent:"#94A3B8", bg:"#18181B", bgOpacity:96, text:"#FAFAFA", textMuted:"#CBD5E1", borderColor:"#3F3F46", borderWidth:1, radius:16, surface:"matte", shadow:75, padding:22, align:"left", fontFamily:"Inter", titleSize:27, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }),
    tpl("gv-24", "giving", "Vertical Blanco Limpio", "Minimal", "gv-vertical-side", "top-stripe", "slide-right", "fade",
      { primary:"#059669", accent:"#0F172A", bg:"#FFFFFF", bgOpacity:97, text:"#0F172A", textMuted:"#475569", borderColor:"#CBD5E1", borderWidth:1, radius:18, surface:"solid-tv", shadow:65, padding:20, align:"center", fontFamily:"Inter", titleSize:25, subtitleSize:19, fontWeight:800, letterSpacing:0.2, lineHeight:1.35, uppercase:false, textShadow:false }, { x:72, y:44, maxWidth:440 }),
    tpl("gv-25", "giving", "Urbano Amarillo QR", "Juvenil", "gv-qr-left", "slash-stripe", "broadcast-pop", "fade",
      { primary:"#CA8A04", accent:"#FACC15", bg:"#09090B", bgOpacity:96, text:"#FFFFFF", textMuted:"#FEF08A", borderColor:"#EAB308", borderWidth:2, radius:10, surface:"solid-tv", shadow:84, padding:20, align:"left", fontFamily:"Oswald", titleSize:31, subtitleSize:20, fontWeight:700, letterSpacing:0.6, lineHeight:1.35, uppercase:true }),
    tpl("gv-26", "giving", "Acrilico Blanco Claro", "Glass", "gv-qr-right", "glass-shine", "fade", "fade",
      { primary:"#2563EB", accent:"#0EA5E9", bg:"#FFFFFF", bgOpacity:92, text:"#0F172A", textMuted:"#334155", borderColor:"#CBD5E1", borderWidth:1, radius:20, surface:"frosted-grain", shadow:55, padding:22, align:"left", fontFamily:"Inter", titleSize:27, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false, textShadow:false }),
    tpl("gv-27", "giving", "Cobre Elegante", "Elegante", "gv-editorial", "double-frame", "fade", "fade",
      { primary:"#EA580C", accent:"#FDBA74", bg:"#1A110C", bgOpacity:95, text:"#FFF7ED", textMuted:"#FED7AA", borderColor:"#C2410C", borderWidth:1, radius:14, surface:"satin-grad", shadow:75, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:29, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.36, uppercase:false }),
    tpl("gv-28", "giving", "Barra Redes Blanca", "Minimal", "gv-handle-bar", "thin-underline", "slide-up", "fade",
      { primary:"#2563EB", accent:"#0F172A", bg:"#FFFFFF", bgOpacity:96, text:"#0F172A", textMuted:"#334155", borderColor:"#CBD5E1", borderWidth:1, radius:14, surface:"solid-tv", shadow:55, padding:18, align:"left", fontFamily:"Inter", titleSize:26, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.3, uppercase:false, textShadow:false }, { x:20.31, y:78, maxWidth:1140 }),
    tpl("gv-29", "giving", "Rosa Familia", "Iglesia", "gv-qr-left", "gold-rule", "zoom-soft", "fade",
      { primary:"#BE123C", accent:"#9F1239", bg:"#FFF1F2", bgOpacity:97, text:"#4C0519", textMuted:"#9F1239", borderColor:"#FDA4AF", borderWidth:1, radius:18, surface:"solid-tv", shadow:60, padding:22, align:"left", fontFamily:"Playfair Display", titleSize:28, subtitleSize:19, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false, textShadow:false }),
    tpl("gv-30", "giving", "Banner Purpura Nocturno", "Iglesia", "gv-banner-bottom", "soft-orb", "slide-up", "fade",
      { primary:"#8B5CF6", accent:"#F472B6", bg:"#130B29", bgOpacity:95, text:"#FFFFFF", textMuted:"#E9D5FF", borderColor:"#7C3AED", borderWidth:1, radius:18, surface:"luminous-edge", shadow:78, padding:20, align:"left", fontFamily:"Outfit", titleSize:28, subtitleSize:20, fontWeight:700, letterSpacing:0.2, lineHeight:1.35, uppercase:false }, { x:14.06, y:73, maxWidth:1380 })
  ];

  const ALL_TEMPLATES = [
    ...LOWER_THIRD_TEMPLATES,
    ...SCRIPTURE_TEMPLATES,
    ...COUNTDOWN_TEMPLATES,
    ...TICKER_TEMPLATES,
    ...BUG_TEMPLATES,
    ...GIVING_TEMPLATES
  ];

  const TEMPLATES_BY_SERVICE = {
    lower_third: LOWER_THIRD_TEMPLATES,
    scripture:   SCRIPTURE_TEMPLATES,
    countdown:   COUNTDOWN_TEMPLATES,
    ticker:      TICKER_TEMPLATES,
    bug:         BUG_TEMPLATES,
    giving:      GIVING_TEMPLATES
  };

  Object.keys(TEMPLATES_BY_SERVICE).forEach(svc => {
    TEMPLATES_BY_SERVICE[svc].forEach((item, idx) => { item.index = idx + 1; });
  });

  // Proteger de fabrica las 180 plantillas oficiales (100% inmutables en memoria)
  deepFreeze(BUNDLED_FONTS);
  deepFreeze(SERVICES);
  deepFreeze(ANIMATIONS);
  deepFreeze(ALL_TEMPLATES);
  deepFreeze(TEMPLATES_BY_SERVICE);

  function getService(serviceId) {
    return SERVICES.find(s => s.id === serviceId) || SERVICES[0];
  }

  function getTemplatesForService(serviceId) {
    return TEMPLATES_BY_SERVICE[serviceId] || LOWER_THIRD_TEMPLATES;
  }

  function getTemplateById(id, fallbackService, userTemplates) {
    if (Array.isArray(userTemplates)) {
      const userFound = userTemplates.find(t => t && t.id === id);
      if (userFound) return userFound;
    }
    const found = ALL_TEMPLATES.find(t => t.id === id);
    if (found) return found;
    return getTemplatesForService(fallbackService || "lower_third")[0];
  }

  function defaultContentForService(service) {
    switch (service) {
      case "lower_third":
        return { title: "Pr. Juan Vera", subtitle: "Serie: Viviendo en Gracia • Culto Dominical", kicker: "MENSAJE DE HOY", imageUrl: "" };
      case "scripture":
        return { reference: "Salmos 23:1", version: "RV1909", verse: "JEHOVÁ es mi pastor; nada me faltará.", paginateLong: true, pageIndex: 0, maxCharsPerPage: 185 };
      case "countdown":
        return {
          heading: "COMENZAMOS EN BREVE",
          subheading: "Prepara tu corazón • Comparte esta transmisión",
          finishText: "¡BIENVENIDOS! YA COMENZAMOS",
          countdownMode: "duration",
          targetTimeHHMM: "11:00",
          autoHideAfterFinishSec: 0,
          durationSec: 300,
          running: false,
          targetEpochMs: 0,
          pausedRemainingSec: 300,
          showLogo: true,
          logoUrl: "",
          logoSize: 120,
          bgImageUrl: "",
          bgImageOpacity: 35
        };
      case "ticker":
        return { badge: "ANUNCIOS", messages: "Culto de Oración: Miércoles 19:30h\nReunión de Jóvenes: Sábado 18:00h\nEscuela Dominical para niños: Domingos 11:00h", separator: "✦", speedSec: 28, speedPxPerSec: 85, rotateSec: 5, tickerMode: "scroll" };
      case "bug":
        return { label: "EN VIVO", sublabel: "CULTO DOMINICAL", showClock: true, clockFormat: "24h", showSeconds: false, showPulse: true, autoShowWithObsStream: false, logoUrl: "" };
      case "giving":
      default:
        return {
          kicker: "DIEZMOS Y OFRENDAS",
          title: "Siembra con alegría",
          details: "Bizum: 00000 • ES00 0000 0000 0000\nEscanea el QR con tu celular",
          handle: "@tuiglesia • www.tuiglesia.org",
          qrText: "",
          qrImageUrl: "",
          qrImgZoom: 100,
          qrImgOffsetX: 0,
          qrImgOffsetY: 0,
          qrImgRotate: 0,
          qrSize: 220,
          qrPadding: 12,
          qrRadius: 14,
          qrFgColor: "#0F172A",
          qrBgColor: "#FFFFFF",
          qrLayout: "auto",
          qrCaption: "ESCANEA PARA OFRENDAR"
        };
    }
  }

  // Posiciones por defecto estrictamente centradas y dentro de SMPTE ST 2046-1 (Title Safe 90%)
  function defaultTransformForService(service) {
    switch (service) {
      case "lower_third": return { x: 5.5,   y: 76.0, scale: 100, opacity: 100, maxWidth: 820,  rotation: 0 };
      case "scripture":   return { x: 11.2,  y: 69.0, scale: 100, opacity: 100, maxWidth: 1490, rotation: 0 };
      case "countdown":   return { x: 25.0,  y: 31.0, scale: 100, opacity: 100, maxWidth: 960,  rotation: 0 };
      case "ticker":      return { x: 5.0,   y: 88.0, scale: 100, opacity: 100, maxWidth: 1728, rotation: 0 };
      case "bug":         return { x: 5.0,   y: 5.0,  scale: 100, opacity: 100, maxWidth: 480,  rotation: 0 };
      case "giving":      return { x: 56.0,  y: 59.0, scale: 100, opacity: 100, maxWidth: 740,  rotation: 0 };
      default:            return { x: 5.5,   y: 75.0, scale: 100, opacity: 100, maxWidth: 820,  rotation: 0 };
    }
  }

  function defaultLabelForService(service) {
    switch (service) {
      case "lower_third": return "Pastor Principal";
      case "scripture":   return "Salmos 23:1";
      case "countdown":   return "Inicio Culto";
      case "ticker":      return "Anuncios";
      case "bug":         return "Culto Dominical";
      case "giving":      return "Diezmos y Ofrendas";
      default:            return "";
    }
  }

  function createNewOverlayItem(service, templateId) {
    const list = TEMPLATES_BY_SERVICE[service] || LOWER_THIRD_TEMPLATES;
    const t = templateId ? getTemplateById(templateId, service) : list[0];
    const svc = SERVICES.find(s => s.id === service) || SERVICES[0];
    const baseTransform = Object.assign({}, defaultTransformForService(service), t.pos || {});
    const initLabel = defaultLabelForService(service);
    return {
      id: "ov-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
      service,
      name: initLabel ? (svc.name + " — " + initLabel) : svc.name,
      customLabel: initLabel,
      templateId: t.id,
      visible: false,
      locked: false,
      content: defaultContentForService(service),
      transform: baseTransform,
      style: Object.assign({
        primary: "#2563EB", accent: "#F59E0B", bg: "#0F172A", bgOpacity: 93,
        text: "#F8FAFC", textMuted: "#CBD5E1", borderColor: "#3B82F6", borderWidth: 1,
        radius: 14, surface: "satin-grad", shadow: 68, padding: 20, align: "left",
        fontFamily: "Inter", titleSize: 36, subtitleSize: 22, fontWeight: 700,
        letterSpacing: 0.2, lineHeight: 1.32, uppercase: false, textShadow: true, customCss: ""
      }, t.style),
      animation: {
        in: t.animIn || "slide-left",
        out: t.animOut || "fade",
        durationMs: 520,
        autoHideSec: 0
      }
    };
  }

  global.JVERA_CATALOG = {
    BUNDLED_FONTS,
    SERVICES,
    ANIMATIONS,
    ALL_TEMPLATES,
    TEMPLATES_BY_SERVICE,
    getService,
    getTemplatesForService,
    getTemplateById,
    defaultContentForService,
    defaultTransformForService,
    createNewOverlayItem
  };
})(typeof window !== "undefined" ? window : globalThis);
