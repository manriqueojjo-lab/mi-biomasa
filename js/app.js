// ============================================================
// app.js -> Simulación interactiva de un biodigestor.
// Flujo: desechos -> tolva -> (palanca) -> reactor -> biogás + biol
// ============================================================

// ---------- Datos y constantes ----------
const MAX_TOLVA = 5;        // unidades que caben en la tolva
const MAX_REACTOR = 100;    // capacidad del reactor (%)
const UNIDAD = 20;          // cada unidad de desecho ocupa 20 % del reactor
const DURACION = 40;        // segundos simulados que dura un ciclo completo
const GAS_K = 3.5;          // factor de producción de biogás (ajuste del juego)
const CONSUMO_GAS = 6;      // % de gasómetro que gasta la estufa por segundo

// "rendimiento" es relativo (no son datos reales de laboratorio):
// los residuos con más materia fácil de digerir producen más biogás.
const RESIDUOS = {
  comida:   { nombre: "Restos de comida",    emoji: "🍌", color: "#d9a441", rendimiento: 1.5 },
  estiercol:{ nombre: "Estiércol",           emoji: "🐄", color: "#7a5230", rendimiento: 1.0 },
  hojas:    { nombre: "Hojas y pasto",       emoji: "🌿", color: "#5f9e45", rendimiento: 0.8 },
  cosecha:  { nombre: "Residuos de cosecha", emoji: "🌽", color: "#c9b04a", rendimiento: 1.2 },
};

const ETAPAS = [
  {
    nombre: "Hidrólisis", hasta: 0.25, factorGas: 0, color: "#8b6a43",
    texto: "Bacterias rompen las moléculas grandes (carbohidratos, proteínas y grasas) en azúcares, aminoácidos y ácidos grasos más pequeños.",
  },
  {
    nombre: "Acidogénesis", hasta: 0.5, factorGas: 0.1, color: "#9a7a3a",
    texto: "Esos compuestos se transforman en ácidos orgánicos, alcoholes, hidrógeno y dióxido de carbono.",
  },
  {
    nombre: "Acetogénesis", hasta: 0.7, factorGas: 0.3, color: "#7d8a3c",
    texto: "Los ácidos y alcoholes se convierten sobre todo en ácido acético, además de hidrógeno y CO₂.",
  },
  {
    nombre: "Metanogénesis", hasta: 1.01, factorGas: 1, color: "#4f8a3a",
    texto: "Microorganismos llamados arqueas metanogénicas producen metano y CO₂: es el biogás. Aquí se genera la mayor parte.",
  },
];

// ---------- Estado ----------
const estado = {
  tolva: [],          // lista de claves de residuos, p. ej. ["comida", "hojas"]
  carga: 0,           // % del reactor ocupado
  progreso: 0,        // 0 a 1 dentro del ciclo
  sumaRendimiento: 0, // para promediar el rendimiento de la mezcla
  gas: 0,             // % del gasómetro
  valvula: false,
  biol: 0,
  velocidad: 1,
  vaciando: false,
  cocinado: 0,        // segundos reales cocinando
  palancaOcupada: false,
};

// ---------- Elementos ----------
const $ = (id) => document.getElementById(id);
const el = {
  desechos: $("desechos"), capasTolva: $("capas-tolva"), liquido: $("liquido"),
  gas: $("gas"), biol: $("biol"), burbujas: $("burbujas"), llama: $("llama"),
  palanca: $("palanca"), brazo: $("brazo"), compuerta: $("compuerta"),
  valvula: $("valvula"), valvulaCentro: $("valvula-centro"), flujo: $("flujo-gas"),
  mensaje: $("mensaje"), tarjetas: $("tarjetas"),
  velocidad: $("velocidad"), velocidadValor: $("velocidad-valor"),
  dCarga: $("d-carga"), dProgreso: $("d-progreso"), dGas: $("d-gas"),
  dBiol: $("d-biol"), dCocina: $("d-cocina"),
};
const NS = "http://www.w3.org/2000/svg";

function mensaje(texto) { el.mensaje.textContent = texto; }

// ---------- Construcción de la interfaz ----------
function crearBotonesDeDesechos() {
  Object.entries(RESIDUOS).forEach(([clave, r]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<span class="punto" style="background:${r.color}"></span>${r.emoji} ${r.nombre}`;
    b.addEventListener("click", () => agregarATolva(clave));
    el.desechos.appendChild(b);
  });
}

function crearTarjetas() {
  ETAPAS.forEach((e, i) => {
    const d = document.createElement("div");
    d.className = "tarjeta";
    d.id = "etapa-" + i;
    d.innerHTML = `<h3><span class="num">${i + 1}</span>${e.nombre}</h3><p>${e.texto}</p>`;
    el.tarjetas.appendChild(d);
  });
}

// ---------- Acciones del usuario ----------
function agregarATolva(clave) {
  if (estado.tolva.length >= MAX_TOLVA) {
    mensaje("La tolva está llena. ¡Jala la palanca para cargar el reactor!");
    return;
  }
  estado.tolva.push(clave);
  dibujarTolva();
  const r = RESIDUOS[clave];
  mensaje(
    estado.tolva.length === 1
      ? `Agregaste ${r.nombre.toLowerCase()}. Puedes mezclar varios tipos. Cuando quieras, jala la palanca.`
      : `Tolva: ${estado.tolva.length} de ${MAX_TOLVA}. Mezclar residuos suele ayudar a que el proceso sea más estable.`
  );
}

function jalarPalanca() {
  if (estado.palancaOcupada) return;
  if (estado.vaciando) {
    mensaje("El reactor está descargando el biol del ciclo anterior. Espera un momento.");
    return;
  }
  if (estado.tolva.length === 0) {
    mensaje("La tolva está vacía. Primero agrega desechos.");
    return;
  }
  const espacio = Math.floor((MAX_REACTOR - estado.carga) / UNIDAD);
  if (espacio <= 0) {
    mensaje("El reactor está lleno. Espera a que termine el ciclo de digestión.");
    return;
  }

  const n = Math.min(espacio, estado.tolva.length);
  const movidos = estado.tolva.splice(0, n);
  estado.palancaOcupada = true;

  el.brazo.classList.add("jalada");
  el.compuerta.classList.add("abierta");
  dibujarTolva();
  mensaje("¡Compuerta abierta! Los desechos caen al reactor.");

  movidos.forEach((clave, i) => soltarParticula(RESIDUOS[clave].color, i * 160));

  setTimeout(() => {
    const cargaAnterior = estado.carga;
    estado.carga += n * UNIDAD;
    // Al mezclar material nuevo, el avance promedio baja
    estado.progreso = (estado.progreso * cargaAnterior) / estado.carga;
    movidos.forEach((c) => (estado.sumaRendimiento += RESIDUOS[c].rendimiento));
    mensaje(
      estado.tolva.length > 0
        ? "Se cargó lo que cabía; el resto sigue en la tolva. Las bacterias empiezan a trabajar."
        : "Reactor cargado. Observa cómo avanzan las etapas de la digestión."
    );
  }, 700 + n * 160);

  setTimeout(() => {
    el.brazo.classList.remove("jalada");
    el.compuerta.classList.remove("abierta");
    estado.palancaOcupada = false;
  }, 1300 + n * 160);
}

function alternarValvula() {
  estado.valvula = !estado.valvula;
  el.valvulaCentro.classList.toggle("abierta", estado.valvula);
  if (estado.valvula) {
    mensaje(estado.gas > 0
      ? "Válvula abierta: el biogás llega a la estufa."
      : "Válvula abierta, pero todavía no hay biogás almacenado. Espera a la metanogénesis.");
  } else {
    mensaje("Válvula cerrada. El biogás se guarda en el gasómetro.");
  }
}

function reiniciar() {
  Object.assign(estado, {
    tolva: [], carga: 0, progreso: 0, sumaRendimiento: 0, gas: 0, valvula: false,
    biol: 0, vaciando: false, cocinado: 0, palancaOcupada: false,
  });
  el.valvulaCentro.classList.remove("abierta");
  el.brazo.classList.remove("jalada");
  el.compuerta.classList.remove("abierta");
  el.burbujas.innerHTML = "";
  dibujarTolva();
  mensaje("Simulación reiniciada. Elige un desecho para empezar.");
}

// ---------- Animaciones ----------
function soltarParticula(color, retraso) {
  const c = document.createElementNS(NS, "circle");
  c.setAttribute("cx", 140);
  c.setAttribute("cy", 150);
  c.setAttribute("r", 7);
  c.setAttribute("fill", color);
  c.setAttribute("opacity", 0);
  $("escena").appendChild(c);
  const anim = c.animate(
    [
      { transform: "translate(0px,0px)", opacity: 1 },
      { transform: "translate(0px,110px)", opacity: 1, offset: 0.45 },
      { transform: "translate(190px,110px)", opacity: 1, offset: 0.9 },
      { transform: "translate(200px,110px)", opacity: 0 },
    ],
    { duration: 1100, delay: retraso, easing: "ease-in", fill: "both" }
  );
  anim.onfinish = () => c.remove();
}

function crearBurbuja(nivelLiquido) {
  const x = 320 + Math.random() * 220;
  const y = 425 - Math.random() * Math.max(10, nivelLiquido - 20);
  const top = 430 - nivelLiquido;
  const c = document.createElementNS(NS, "circle");
  c.setAttribute("cx", x);
  c.setAttribute("cy", y);
  c.setAttribute("r", 2 + Math.random() * 4);
  c.setAttribute("fill", "rgba(255,255,255,0.65)");
  el.burbujas.appendChild(c);
  const anim = c.animate(
    [{ transform: "translateY(0)", opacity: 0.9 }, { transform: `translateY(${-(y - top)}px)`, opacity: 0 }],
    { duration: 1400 + Math.random() * 1200, easing: "ease-out" }
  );
  anim.onfinish = () => c.remove();
}

// ---------- Dibujo ----------
function dibujarTolva() {
  el.capasTolva.innerHTML = "";
  const alto = 90 / MAX_TOLVA;
  estado.tolva.forEach((clave, i) => {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", 60);
    r.setAttribute("width", 160);
    r.setAttribute("height", alto + 0.5);
    r.setAttribute("y", 150 - (i + 1) * alto);
    r.setAttribute("fill", RESIDUOS[clave].color);
    r.setAttribute("stroke", "rgba(0,0,0,0.25)");
    el.capasTolva.appendChild(r);
  });
}

function etapaActual() {
  if (estado.carga <= 0) return -1;
  return ETAPAS.findIndex((e) => estado.progreso < e.hasta);
}

function dibujar() {
  const idx = etapaActual();

  // Reactor
  const nivel = (estado.carga / MAX_REACTOR) * 230;
  el.liquido.setAttribute("y", 430 - nivel);
  el.liquido.setAttribute("height", nivel);
  if (idx >= 0) el.liquido.style.fill = ETAPAS[idx].color;

  // Gasómetro y biol
  const altoGas = (estado.gas / 100) * 160;
  el.gas.setAttribute("y", 230 - altoGas);
  el.gas.setAttribute("height", altoGas);
  const altoBiol = (Math.min(estado.biol, 100) / 100) * 80;
  el.biol.setAttribute("y", 430 - altoBiol);
  el.biol.setAttribute("height", altoBiol);

  // Estufa
  el.llama.style.display = estado.valvula && estado.gas > 0 ? "" : "none";
  el.flujo.classList.toggle("activo", idx >= 1 && !estado.vaciando);

  // Datos
  el.dCarga.textContent = Math.round(estado.carga) + " %";
  el.dProgreso.textContent = estado.carga > 0 ? Math.round(estado.progreso * 100) + " %" : "0 %";
  el.dGas.textContent = Math.round(estado.gas) + " %";
  el.dBiol.textContent = Math.round(estado.biol);
  el.dCocina.textContent = Math.round(estado.cocinado) + " s";

  // Tarjetas de etapas
  ETAPAS.forEach((_, i) => {
    const t = $("etapa-" + i);
    t.classList.toggle("activa", i === idx);
    t.classList.toggle("hecha", idx === -1 ? false : i < idx);
  });
}

// ---------- Bucle principal ----------
let ultimo = performance.now();
let temporizadorBurbujas = 0;
let avisoGasLleno = false;

function actualizar(ahora) {
  const dt = Math.min((ahora - ultimo) / 1000, 0.1);
  ultimo = ahora;
  const sim = dt * estado.velocidad;

  if (estado.carga > 0 && !estado.vaciando) {
    const unidades = estado.carga / UNIDAD;
    const promedio = estado.sumaRendimiento / unidades;
    const antes = etapaActual();

    estado.progreso += sim / DURACION;
    const factor = ETAPAS[Math.max(0, Math.min(etapaActual(), ETAPAS.length - 1))].factorGas;
    estado.gas += (estado.carga / 100) * promedio * factor * GAS_K * sim;

    const despues = etapaActual();
    if (despues !== antes && despues >= 0) {
      mensaje(`Etapa ${despues + 1}: ${ETAPAS[despues].nombre}. ${ETAPAS[despues].texto}`);
    }

    if (estado.progreso >= 1) {
      estado.progreso = 1;
      estado.vaciando = true;
      mensaje("¡Ciclo completo! El material digerido sale del reactor como biol, un abono líquido.");
    }

    // Burbujas cuando ya hay actividad
    temporizadorBurbujas += dt * estado.velocidad;
    if (idx0() >= 1 && temporizadorBurbujas > 0.18) {
      temporizadorBurbujas = 0;
      crearBurbuja((estado.carga / MAX_REACTOR) * 230);
    }
  }

  if (estado.vaciando) {
    const d = Math.min(estado.carga, 40 * dt);
    estado.carga -= d;
    estado.biol += d;
    if (estado.carga <= 0) {
      estado.carga = 0;
      estado.progreso = 0;
      estado.sumaRendimiento = 0;
      estado.vaciando = false;
    }
  }

  if (estado.valvula && estado.gas > 0) {
    estado.gas = Math.max(0, estado.gas - CONSUMO_GAS * dt);
    estado.cocinado += dt;
    if (estado.gas === 0) mensaje("Se acabó el biogás almacenado. ¡Carga más desechos para producir más!");
  }

  if (estado.gas >= 100) {
    estado.gas = 100;
    if (!avisoGasLleno) {
      avisoGasLleno = true;
      mensaje("El gasómetro está lleno. Abre la válvula para usar el biogás en la estufa.");
    }
  } else if (estado.gas < 90) {
    avisoGasLleno = false;
  }

  dibujar();
  requestAnimationFrame(actualizar);
}

function idx0() { return etapaActual(); }

// ---------- Eventos ----------
function hacerPulsable(nodo, accion) {
  nodo.addEventListener("click", accion);
  nodo.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      accion();
    }
  });
}

hacerPulsable(el.palanca, jalarPalanca);
hacerPulsable(el.valvula, alternarValvula);
$("reiniciar").addEventListener("click", reiniciar);
el.velocidad.addEventListener("input", () => {
  estado.velocidad = Number(el.velocidad.value);
  el.velocidadValor.textContent = estado.velocidad + "×";
});

// ---------- Inicio ----------
crearBotonesDeDesechos();
crearTarjetas();
dibujarTolva();
requestAnimationFrame(actualizar);
