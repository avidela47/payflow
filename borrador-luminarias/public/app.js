const UNIDADES = ["UNIDAD","METRO","METRO_LINEAL","KILOGRAMO","GRAMO","LITRO","MILILITRO","ROLLO","PAR","JUEGO"];
const UNIDAD_LABEL = { UNIDAD:"Unidad", METRO:"Metro", METRO_LINEAL:"Metro lineal", KILOGRAMO:"Kilogramo", GRAMO:"Gramo", LITRO:"Litro", MILILITRO:"Mililitro", ROLLO:"Rollo", PAR:"Par", JUEGO:"Juego" };

let luminarias = [], componentes = [], recetas = [];

// ---------- Navegación de tabs ----------
document.querySelectorAll("nav button").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll("nav button").forEach((x) => x.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    document.getElementById("panel-" + b.dataset.tab).classList.add("active");
  });
});

function cerrarModal(id) { document.getElementById(id).classList.remove("show"); }

async function cargarTodo() {
  [luminarias, componentes, recetas] = await Promise.all([
    fetch("/api/luminarias").then((r) => r.json()),
    fetch("/api/componentes").then((r) => r.json()),
    fetch("/api/recetas").then((r) => r.json()),
  ]);
  renderLuminarias();
  renderComponentes();
  renderRecetas();
}

// ---------- Luminarias ----------
function renderLuminarias() {
  const tb = document.getElementById("tbody-luminarias");
  if (!luminarias.length) { tb.innerHTML = '<tr><td colspan="8" class="vacio">Sin luminarias cargadas todavía.</td></tr>'; return; }
  tb.innerHTML = luminarias.map((l) => `
    <tr>
      <td>${l.codigo}</td>
      <td>${esc(l.descripcion)}</td>
      <td><span class="badge-origen o-${l.origen}">${l.origen}</span></td>
      <td class="num">${l.stockActual}</td>
      <td class="num">${l.stockMinimo}</td>
      <td class="num">$${Number(l.precio).toLocaleString("es-AR")}</td>
      <td>${l.tieneReceta ? "Sí" : "No"}</td>
      <td class="acciones">
        <button onclick='abrirLuminaria(${JSON.stringify(l._id)})'>Editar</button>
        <button class="del" onclick="borrarLuminaria('${l._id}')">Borrar</button>
      </td>
    </tr>`).join("");
}

function abrirLuminaria(id) {
  const l = id ? luminarias.find((x) => x._id === id) : null;
  document.getElementById("lum-titulo").textContent = l ? "Editar luminaria" : "Nueva luminaria";
  document.getElementById("lum-id").value = l ? l._id : "";
  document.getElementById("lum-codigo").value = l ? l.codigo : "";
  document.getElementById("lum-origen").value = l ? l.origen : "FABRICADA";
  document.getElementById("lum-descripcion").value = l ? l.descripcion : "";
  document.getElementById("lum-stockActual").value = l ? l.stockActual : 0;
  document.getElementById("lum-stockMinimo").value = l ? l.stockMinimo : 0;
  document.getElementById("lum-precio").value = l ? l.precio : 0;
  document.getElementById("lum-proveedor").value = l ? l.proveedor || "" : "";
  document.getElementById("lum-notas").value = l ? l.notas || "" : "";
  document.getElementById("lum-tieneReceta").checked = l ? !!l.tieneReceta : false;
  document.getElementById("lum-error").textContent = "";
  document.getElementById("modal-luminaria").classList.add("show");
}

async function guardarLuminaria() {
  const id = document.getElementById("lum-id").value;
  const body = {
    codigo: document.getElementById("lum-codigo").value,
    origen: document.getElementById("lum-origen").value,
    descripcion: document.getElementById("lum-descripcion").value,
    stockActual: document.getElementById("lum-stockActual").value,
    stockMinimo: document.getElementById("lum-stockMinimo").value,
    precio: document.getElementById("lum-precio").value,
    proveedor: document.getElementById("lum-proveedor").value,
    notas: document.getElementById("lum-notas").value,
    tieneReceta: document.getElementById("lum-tieneReceta").checked,
  };
  const r = await fetch(id ? `/api/luminarias/${id}` : "/api/luminarias", {
    method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) { document.getElementById("lum-error").textContent = data.error; return; }
  cerrarModal("modal-luminaria");
  cargarTodo();
}

async function borrarLuminaria(id) {
  if (!confirm("¿Borrar esta luminaria?")) return;
  await fetch(`/api/luminarias/${id}`, { method: "DELETE" });
  cargarTodo();
}

// ---------- Componentes ----------
function renderComponentes() {
  const sel = document.getElementById("comp-unidad");
  if (sel && !sel.dataset.filled) {
    sel.innerHTML = UNIDADES.map((u) => `<option value="${u}">${UNIDAD_LABEL[u]}</option>`).join("");
    sel.dataset.filled = "1";
  }
  const tb = document.getElementById("tbody-componentes");
  if (!componentes.length) { tb.innerHTML = '<tr><td colspan="7" class="vacio">Sin componentes todavía.</td></tr>'; return; }
  tb.innerHTML = componentes.map((c) => `
    <tr>
      <td>${c.codigo}</td>
      <td>${esc(c.descripcion)}</td>
      <td>${UNIDAD_LABEL[c.unidad] || c.unidad}</td>
      <td class="num">${c.stockActual}</td>
      <td class="num">${c.stockMinimo}</td>
      <td class="num">$${Number(c.precio).toLocaleString("es-AR")}</td>
      <td>${esc(c.ubicacion || "")}</td>
      <td class="acciones">
        <button onclick='abrirComponente(${JSON.stringify(c._id)})'>Editar</button>
        <button class="del" onclick="borrarComponente('${c._id}')">Borrar</button>
      </td>
    </tr>`).join("");
}

function abrirComponente(id) {
  const c = id ? componentes.find((x) => x._id === id) : null;
  document.getElementById("comp-titulo").textContent = c ? "Editar componente" : "Nuevo componente";
  document.getElementById("comp-id").value = c ? c._id : "";
  document.getElementById("comp-codigo").value = c ? c.codigo : "";
  document.getElementById("comp-unidad").value = c ? c.unidad : "UNIDAD";
  document.getElementById("comp-descripcion").value = c ? c.descripcion : "";
  document.getElementById("comp-stockActual").value = c ? c.stockActual : 0;
  document.getElementById("comp-stockMinimo").value = c ? c.stockMinimo : 0;
  document.getElementById("comp-precio").value = c ? c.precio : 0;
  document.getElementById("comp-proveedor").value = c ? c.proveedor || "" : "";
  document.getElementById("comp-ubicacion").value = c ? c.ubicacion || "" : "";
  document.getElementById("comp-notas").value = c ? c.notas || "" : "";
  document.getElementById("comp-error").textContent = "";
  document.getElementById("modal-componente").classList.add("show");
}

async function guardarComponente() {
  const id = document.getElementById("comp-id").value;
  const body = {
    codigo: document.getElementById("comp-codigo").value,
    unidad: document.getElementById("comp-unidad").value,
    descripcion: document.getElementById("comp-descripcion").value,
    stockActual: document.getElementById("comp-stockActual").value,
    stockMinimo: document.getElementById("comp-stockMinimo").value,
    precio: document.getElementById("comp-precio").value,
    proveedor: document.getElementById("comp-proveedor").value,
    ubicacion: document.getElementById("comp-ubicacion").value,
    notas: document.getElementById("comp-notas").value,
  };
  const r = await fetch(id ? `/api/componentes/${id}` : "/api/componentes", {
    method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) { document.getElementById("comp-error").textContent = data.error; return; }
  cerrarModal("modal-componente");
  cargarTodo();
}

async function borrarComponente(id) {
  if (!confirm("¿Borrar este componente?")) return;
  await fetch(`/api/componentes/${id}`, { method: "DELETE" });
  cargarTodo();
}

// ---------- Recetas ----------
function renderRecetas() {
  const tb = document.getElementById("tbody-recetas");
  if (!recetas.length) { tb.innerHTML = '<tr><td colspan="5" class="vacio">Sin recetas todavía.</td></tr>'; return; }
  tb.innerHTML = recetas.map((r) => `
    <tr>
      <td>${r.codigo}</td>
      <td>${esc(r.nombre)}</td>
      <td>${r.activa ? "Sí" : "No"}</td>
      <td>${(r.componentes || []).map((c) => `${c.codigoComponente} x${c.cantidad}`).join(", ") || "—"}</td>
      <td class="acciones">
        <button onclick='abrirReceta(${JSON.stringify(r._id)})'>Editar</button>
        <button class="del" onclick="borrarReceta('${r._id}')">Borrar</button>
      </td>
    </tr>`).join("");
}

function filaComponenteHTML(seleccionId, cantidad) {
  const opciones = componentes.map((c) => `<option value="${c._id}" data-codigo="${c.codigo}" data-desc="${esc(c.descripcion)}" ${c._id === seleccionId ? "selected" : ""}>${c.codigo} — ${esc(c.descripcion)}</option>`).join("");
  return `<div class="comp-row">
    <select class="rec-comp-select">${opciones}</select>
    <input class="rec-comp-cant" type="number" min="1" value="${cantidad || 1}" placeholder="cant." />
    <button onclick="this.parentElement.remove()">×</button>
  </div>`;
}

function agregarFilaComponente() {
  if (!componentes.length) { alert("Cargá componentes primero."); return; }
  document.getElementById("rec-componentes-lista").insertAdjacentHTML("beforeend", filaComponenteHTML());
}

function abrirReceta(id) {
  const r = id ? recetas.find((x) => x._id === id) : null;
  document.getElementById("rec-titulo").textContent = r ? "Editar receta" : "Nueva receta";
  document.getElementById("rec-id").value = r ? r._id : "";
  document.getElementById("rec-codigo").value = r ? r.codigo : "";
  document.getElementById("rec-nombre").value = r ? r.nombre : "";
  document.getElementById("rec-activa").value = r ? String(r.activa) : "true";
  document.getElementById("rec-notas").value = r ? r.notas || "" : "";
  document.getElementById("rec-error").textContent = "";
  const lista = document.getElementById("rec-componentes-lista");
  lista.innerHTML = "";
  if (r && r.componentes && r.componentes.length) {
    r.componentes.forEach((c) => lista.insertAdjacentHTML("beforeend", filaComponenteHTML(c.componenteId, c.cantidad)));
  }
  document.getElementById("modal-receta").classList.add("show");
}

async function guardarReceta() {
  const id = document.getElementById("rec-id").value;
  const filas = [...document.querySelectorAll("#rec-componentes-lista .comp-row")];
  const comps = filas.map((fila) => {
    const sel = fila.querySelector(".rec-comp-select");
    const opt = sel.options[sel.selectedIndex];
    return {
      componenteId: sel.value,
      codigoComponente: opt.dataset.codigo,
      descripcionComponente: opt.dataset.desc,
      cantidad: Number(fila.querySelector(".rec-comp-cant").value) || 0,
    };
  });
  const body = {
    codigo: document.getElementById("rec-codigo").value,
    nombre: document.getElementById("rec-nombre").value,
    activa: document.getElementById("rec-activa").value === "true",
    notas: document.getElementById("rec-notas").value,
    componentes: comps,
  };
  const r = await fetch(id ? `/api/recetas/${id}` : "/api/recetas", {
    method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) { document.getElementById("rec-error").textContent = data.error; return; }
  cerrarModal("modal-receta");
  cargarTodo();
}

async function borrarReceta(id) {
  if (!confirm("¿Borrar esta receta?")) return;
  await fetch(`/api/recetas/${id}`, { method: "DELETE" });
  cargarTodo();
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }

cargarTodo();
