// @ts-nocheck
/* Control en vivo: es el JavaScript del módulo "CONTROL EN VIVO" que armaron
   para el tablero (ITELSA_Control_en_vivo_codigo_para_programador.txt), casi
   sin tocar, envuelto para montarse dentro de una página de PayFlow.
   Cambios respecto al original:
   - window.DC → objeto local; store/user/onEvent los pasa control-client.tsx
     (Firestore "tablero-itelsa" en vivo, igual que el adaptador original).
   - Clientes y empleados salen de PayFlow (Comercial → Clientes, Finanzas →
     Empleados): sin los botones/ABM propios del tablero. "+ Nuevo cliente"
     lo da de alta en Clientes de PayFlow.
   - Íconos SVG (lucide) en vez del webfont Tabler; colores de PayFlow.
   - Fechas siempre dd/mm/aaaa (campoFecha), sin depender del idioma del
     navegador.
   - Listener global de teclado registrado para poder sacarlo (destroy). */
import { abrirCalendario, completarFecha, enmascararFecha, errorFecha, formatFechaISO, parseFecha } from "@/lib/fecha";
import { CONTROL_CSS } from "./control-assets";

const ICONS = {"ti-arrow-back-up":"<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>","ti-building":"<path d=\"M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z\"/><path d=\"M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2\"/><path d=\"M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2\"/><path d=\"M10 6h4\"/><path d=\"M10 10h4\"/><path d=\"M10 14h4\"/><path d=\"M10 18h4\"/>","ti-check":"<path d=\"M20 6 9 17l-5-5\"/>","ti-paperclip":"<path d=\"m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48\"/>","ti-pencil":"<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>","ti-player-skip-forward":"<polygon points=\"5 4 15 12 5 20 5 4\"/><line x1=\"19\" x2=\"19\" y1=\"5\" y2=\"19\"/>","ti-plus":"<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>","ti-route":"<circle cx=\"6\" cy=\"19\" r=\"3\"/><path d=\"M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15\"/><circle cx=\"18\" cy=\"5\" r=\"3\"/>","ti-trash":"<path d=\"M3 6h18\"/><path d=\"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6\"/><path d=\"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2\"/><line x1=\"10\" x2=\"10\" y1=\"11\" y2=\"17\"/><line x1=\"14\" x2=\"14\" y1=\"11\" y2=\"17\"/>","ti-truck":"<path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\"/><path d=\"M15 18H9\"/><path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14\"/><circle cx=\"17\" cy=\"18\" r=\"2\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/>","ti-users":"<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/>","ti-x":"<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>"};

export function initControlEnVivo(container, opts) {
"use strict";
var _listeners = [];
function docOn(ev, fn) { document.addEventListener(ev, fn); _listeners.push([ev, fn]); }
var styleEl = document.createElement("style"); styleEl.setAttribute("data-control-en-vivo", ""); styleEl.textContent = CONTROL_CSS; document.head.appendChild(styleEl);
var DC = { store: opts.store, user: opts.user, onEvent: opts.onEvent };
var COL = DC.COL = { proy: "ctlProyectos", obras: "ctlObras", adj: "ctlAdjuntos", cli: "clientes", emp: "empleados" };
DC.DIAS_ALERTA = DC.DIAS_ALERTA || 15;      // días en una misma etapa para marcar como demorado
var ADJ_MAX = 700 * 1024;                    // Firestore admite ~1 MB por documento
var C0 = [2, 21, 48], C1 = [29, 158, 117];  // color inicial (oscuro) → final (verde)

var root = null, host = null, pending = false, lastSig = "";
var ui = { tab: "proy", filtro: "activos", etapa: null, q: "", sel: null };

/* ---------------- utilidades ---------------- */
function S() { if (!DC.store) throw new Error("DC.store no está configurado"); return DC.store; }
function list(c) { return (S().list(c) || []).slice(); }
function put(c, o) { S().save(c, o); lastSig = sig(); }
function rm(c, id) { S().remove(c, id); lastSig = sig(); }
function me() { try { return (DC.user && DC.user()) || "Usuario"; } catch (e) { return "Usuario"; } }
function nid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function h(tag, props) {
  var e = document.createElement(tag); props = props || {};
  for (var k in props) {
    var v = props[k]; if (v == null || v === false) continue;
    if (k === "cls") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.slice(0, 2) === "on") e[k] = v;
    else if (k === "value" || k === "checked") e[k] = v;
    else e.setAttribute(k, v);
  }
  for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
  return e;
}
function add(e, c) {
  if (c == null || c === false) return;
  if (Array.isArray(c)) { c.forEach(function (x) { add(e, x); }); return; }
  e.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
}
function ic(n) { var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.setAttribute("class", "dc-ic"); s.innerHTML = ICONS[n] || ""; return s; }
function lerp(t) { return "rgb(" + C0.map(function (a, i) { return Math.round(a + (C1[i] - a) * t); }).join(",") + ")"; }
function pad(n) { return (n < 10 ? "0" : "") + n; }
function iso(d) { d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function fdate(s) { if (!s) return "—"; var p = String(s).slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0].slice(2) : String(s); }
function fts(ts) { if (!ts) return "—"; var d = new Date(ts); return fdate(iso(d)) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
function hace(ts) {
  var m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "recién"; if (m < 60) return "hace " + m + " min";
  var hh = Math.round(m / 60); if (hh < 24) return "hace " + hh + " h";
  var d = Math.round(hh / 24); return "hace " + d + (d === 1 ? " día" : " días");
}
function dias(ts) { return Math.max(0, Math.floor((Date.now() - ts) / 86400000)); }
function num(v) {
  if (v == null || v === "") return 0; if (typeof v === "number") return v;
  var s = String(v).replace(/[^\d,.\-]/g, "");
  if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{3}(\D|$)/.test(s)) s = s.replace(/\./g, "");
  var n = parseFloat(s); return isNaN(n) ? 0 : n;
}
function money(n, mon) { return (mon === "USD" ? "US$ " : "$ ") + Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 }); }
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + stable(v[k]); }).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
function sig() {
  try {
    return stable([COL.proy, COL.obras, COL.cli, COL.emp].map(function (c) {
      return list(c).sort(function (a, b) { return String(a.id) < String(b.id) ? -1 : 1; });
    }));
  } catch (e) { return String(Math.random()); }
}
function byNombre(a, b) { return String(a.nombre || "").localeCompare(String(b.nombre || ""), "es"); }
function cliente(id) { if (!id) return null; return list(COL.cli).filter(function (x) { return x.id === id; })[0] || null; }
function cliNombre(it) { var c = cliente(it.clienteId); return c ? c.nombre : (it.clienteNombre || "Sin cliente asignado"); }
function empById(id) { return list(COL.emp).filter(function (x) { return x.id === id; })[0] || null; }
function empNombre(e) { return ((e.nombre || "") + " " + (e.apellido || "")).trim(); }
function emitir(ev) { try { if (DC.onEvent) DC.onEvent(ev); } catch (e) { } }
function colName(kind) { return kind === "proy" ? COL.proy : COL.obras; }
function find(kind, id) { return list(colName(kind)).filter(function (x) { return x.id === id; })[0] || null; }
function kv(dl, k, v) { if (v == null || v === "") return; dl.appendChild(h("dt", { text: k })); dl.appendChild(typeof v === "object" ? h("dd", {}, v) : h("dd", { text: String(v) })); }

/* ---------------- definición de etapas: PROYECTO ---------------- */
var P_BASE = [
  { k: "ingenieria", t: "Ingreso / Ingeniería", short: "Ingeniería", esp: "En ingeniería",
    hint: "El proyecto aparece apenas ingresa. Esta etapa se completa cuando ingeniería lo finaliza.",
    fields: [{ k: "desc", l: "Alcance / observaciones", type: "textarea" }] },
  { k: "presupuesto", t: "Presupuesto enviado al cliente", short: "Presupuesto", esp: "Enviar presupuesto",
    fields: [{ k: "nro", l: "N° de presupuesto", req: 1 }, { k: "fecha", l: "Fecha de envío", type: "date", req: 1 }, { k: "monto", l: "Monto", type: "money" }] },
  { k: "oc", t: "Orden de compra del cliente", short: "OC cliente", esp: "Esperando OC",
    fields: [{ k: "nro", l: "N° de OC" }, { k: "fecha", l: "Fecha de recepción", type: "date", req: 1 }],
    adj: { l: "Orden de compra", req: 1 } },
  { k: "ot", t: "Orden de trabajo enviada a fábrica", short: "OT fábrica", esp: "Enviar OT a fábrica",
    hint: "Pedir a fábrica el tiempo estimado de fabricación y cargarlo acá.",
    fields: [{ k: "nro", l: "N° de OT" }, { k: "fecha", l: "Fecha de envío", type: "date", req: 1 },
             { k: "estimado", l: "Fecha estimada de fabricación", type: "date" }, { k: "plazo", l: "Plazo informado por fábrica", ph: "ej: 25 días hábiles" }] },
  { k: "listo", t: "Fábrica avisa: todo listo", short: "Listo fábrica", esp: "En fabricación",
    fields: [{ k: "fecha", l: "Fecha", type: "date", req: 1 }, { k: "remito", l: "N° de remito" }],
    adj: { l: "Remito", req: 1 } },
  { k: "coord", t: "Fecha coordinada (obra o despacho)", short: "Coordinación", esp: "Coordinar fecha",
    fields: [{ k: "tipo", l: "Modalidad", type: "select", opts: [["llave", "Llave en mano (instalamos)"], ["despacho", "Despacho"]], req: 1, rerender: 1 },
             { k: "fecha", l: "Fecha de obra / despacho", type: "date", req: 1 }] },
  null, // instalación / entrega (depende de la modalidad)
  { k: "factura", t: "Factura enviada al cliente", short: "Factura", esp: "Facturar",
    fields: [{ k: "nro", l: "N° de factura", req: 1 }, { k: "fecha", l: "Fecha", type: "date", req: 1 }, { k: "monto", l: "Monto", type: "money" }],
    adj: { l: "Factura" } },
  { k: "pago", t: "Pago recibido", short: "Cobrado", esp: "Esperando pago",
    fields: [{ k: "fecha", l: "Fecha de cobro", type: "date", req: 1 }, { k: "monto", l: "Monto cobrado", type: "money" }, { k: "obs", l: "Observaciones", type: "textarea" }] }
];
function ejecDef(tipo) {
  if (tipo === "llave") return { k: "ejec", t: "Instalación finalizada", short: "Instalación", esp: "En obra",
    fields: [{ k: "fecha", l: "Fecha de finalización", type: "date", req: 1 }, { k: "obs", l: "Observaciones", type: "textarea" }] };
  if (tipo === "despacho") return { k: "ejec", t: "Entregado al cliente", short: "Entrega", esp: "Por entregar",
    fields: [{ k: "fecha", l: "Fecha de entrega", type: "date", req: 1 }, { k: "remito", l: "N° de remito de entrega" }],
    adj: { l: "Remito de entrega firmado" } };
  return { k: "ejec", t: "Instalación / entrega", short: "Inst. / entrega", esp: "Instalación / entrega",
    hint: "Se define en la etapa anterior: llave en mano o despacho.",
    fields: [{ k: "fecha", l: "Fecha", type: "date", req: 1 }] };
}
function tipoDe(p) { var e = (p.etapas || {}).coord; return e && e.d ? e.d.tipo : null; }
function pStages(p) { return P_BASE.map(function (s) { return s || ejecDef(p ? tipoDe(p) : null); }); }

/* ---------------- definición de etapas: OBRA ---------------- */
var O_STAGES = [
  { k: "alta", t: "Obra a ejecutar", short: "Alta", esp: "Alta", fixed: 1,
    resumenIt: function (o) {
      var dl = h("dl", { cls: "dc-kv" }); kv(dl, "Cliente", cliNombre(o)); kv(dl, "Lugar", o.lugar);
      if (o.proyId) { var p = find("proy", o.proyId); kv(dl, "Proyecto", p ? p.nombre : "—"); }
      return dl;
    } },
  { k: "viaje", t: "Información de viaje", short: "Viaje", esp: "Organizar viaje",
    custom: viajeForm,
    validate: function (o) { var d = gd(o, "viaje"), m = []; if (!(d.personas || []).length) m.push("quiénes viajan"); if (!d.destino) m.push("destino"); if (!d.desde) m.push("fecha de salida"); if (!d.hasta) m.push("fecha de regreso"); return m; },
    resumen: function (e) {
      var d = e.d || {}, dl = h("dl", { cls: "dc-kv" });
      kv(dl, "Viajan", (d.personas || []).map(function (id) { var x = empById(id); return x ? empNombre(x) + " (DNI " + (x.dni || "—") + ")" : "(empleado eliminado)"; }).join(", "));
      kv(dl, "Destino", d.destino); kv(dl, "Fechas", fdate(d.desde) + " al " + fdate(d.hasta)); kv(dl, "Notas", d.notas); return dl;
    } },
  { k: "seguro", t: "Seguro", short: "Seguro", esp: "Gestionar seguro", noBtn: 1,
    hint: "Al tildar \"Seguro recibido\" y \"Enviado a empleados\" la etapa se completa y se avanza.",
    adj: { l: "Póliza / certificado" },
    custom: seguroForm,
    validate: function (o) {
      var d = gd(o, "seguro"), m = [], cid = d.clienteId || o.clienteId, c = cliente(cid);
      if (!cid) m.push("cliente asegurado"); if (!(d.cuit || (c && c.cuit))) m.push("CUIT");
      if (!d.noRep) m.push("cláusula de no repetición"); if (!d.recibido) m.push("seguro recibido"); if (!d.enviado) m.push("enviado a empleados"); return m;
    },
    resumen: function (e, o) {
      var d = e.d || {}, cid = d.clienteId || o.clienteId, c = cliente(cid), dl = h("dl", { cls: "dc-kv" });
      kv(dl, "Cliente asegurado", c ? c.nombre : "—"); kv(dl, "CUIT", d.cuit || (c && c.cuit));
      kv(dl, "No repetición", d.noRep === "si" ? "Sí" : d.noRep === "no" ? "No" : ""); kv(dl, "Aseguradora", d.aseg); kv(dl, "N° de póliza", d.poliza);
      if (e.adj) kv(dl, "Póliza", adjLink(e.adj)); kv(dl, "Estado", "Recibido y enviado a empleados"); return dl;
    } },
  { k: "remito", t: "Remito de elementos de obra", short: "Remito", esp: "Remito de elementos",
    fields: [{ k: "nro", l: "N° de remito" }, { k: "fecha", l: "Fecha", type: "date", req: 1 }, { k: "obs", l: "Detalle de elementos", type: "textarea" }],
    adj: { l: "Remito" },
    validate: function (o) { var e = ge(o, "remito"), d = e.d || {}, m = []; if (!d.fecha) m.push("fecha"); if (!d.nro && !e.adj) m.push("N° de remito o adjunto"); return m; } },
  { k: "fin", t: "Viaje finalizado", short: "Finalizado", esp: "En obra",
    fields: [{ k: "fecha", l: "Fecha de regreso", type: "date", req: 1 }, { k: "obs", l: "Observaciones", type: "textarea" }] }
];
function stagesOf(kind, it) { return kind === "proy" ? pStages(it) : O_STAGES; }

/* ---------------- motor de etapas ---------------- */
function ge(it, k) { var e = (it.etapas || {})[k]; return e || { d: {} }; }
function gd(it, k) { return ge(it, k).d || {}; }
function et(it, k) { it.etapas = it.etapas || {}; var e = it.etapas[k] || (it.etapas[k] = {}); e.d = e.d || {}; return e; }
function resolved(it, k) { var e = (it.etapas || {})[k]; return !!(e && (e.st === "hecho" || e.st === "no")); }
function curIdx(it, st) { for (var i = 0; i < st.length; i++) if (!resolved(it, st[i].k)) return i; return st.length; }
function lastResIdx(it, st) { var r = -1; st.forEach(function (s, i) { if (resolved(it, s.k)) r = i; }); return r; }
function isFin(kind, it) { var st = stagesOf(kind, it); return curIdx(it, st) >= st.length; }
function lastTs(it, st) { var t = it.creado || 0; st.forEach(function (s) { var e = (it.etapas || {})[s.k]; if (e && e.ts && e.ts > t) t = e.ts; }); return t; }
function missing(it, s) {
  if (s.validate) return s.validate(it);
  var e = ge(it, s.k), d = e.d || {}, m = [];
  (s.fields || []).forEach(function (f) { if (f.req && !String(d[f.k] || "").trim()) m.push(f.l.toLowerCase()); });
  if (s.adj && s.adj.req && !e.adj) m.push(s.adj.l.toLowerCase() + " (adjunto)");
  return m;
}
function setSt(kind, id, s, st) {
  var it = find(kind, id); if (!it) return;
  var e = et(it, s.k);
  if (st) { e.st = st; e.ts = Date.now(); e.por = me(); delete e.auto; }
  else { delete e.st; delete e.ts; delete e.por; delete e.auto; }
  it.finalizado = isFin(kind, it);
  it.actualizado = Date.now();
  put(colName(kind), it);
  emitir({ tipo: kind === "proy" ? "proyecto" : "obra", id: it.id, nombre: it.nombre, etapa: s.t,
           accion: st === "hecho" ? "completó" : st === "no" ? "marcó como 'no existió'" : "reabrió", por: me() });
  render();
}
function setD(kind, id, s, k, v, save) {
  var it = find(kind, id); if (!it) return; var e = et(it, s.k); e.d[k] = v;
  if (save) put(colName(kind), it);
}

/* ---------------- adjuntos ---------------- */
function adjLink(a) { return h("span", { cls: "dc-adj", onclick: function (ev) { ev.stopPropagation(); abrirAdj(a); } }, ic("ti-paperclip"), a.nombre || "Adjunto"); }
function abrirAdj(a) {
  if (a.url) { window.open(/^https?:\/\//.test(a.url) ? a.url : "https://" + a.url, "_blank", "noopener"); return; }
  var w = window.open("", "_blank");
  Promise.resolve(S().get(COL.adj, a.id)).then(function (d) {
    if (!d || !d.data) { if (w) w.close(); return; }
    return fetch(d.data).then(function (r) { return r.blob(); }).then(function (b) {
      var u = URL.createObjectURL(b); if (w) w.location.href = u; else window.open(u, "_blank");
    });
  });
}
function adjBlock(kind, id, s, e) {
  var wrap = h("div", { cls: "dc-fi full" }, h("label", {}, s.adj.l, s.adj.req ? h("i", { cls: "req", text: " *" }) : null));
  if (e.adj) {
    wrap.appendChild(h("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap" }, adjLink(e.adj),
      h("button", { cls: "dc-btn ghost", onclick: function () {
        var it = find(kind, id), ee = et(it, s.k);
        if (ee.adj && ee.adj.id) rm(COL.adj, ee.adj.id);
        delete ee.adj; put(colName(kind), it); render();
      } }, ic("ti-x"), "Quitar")));
    return wrap;
  }
  var msg = h("div", { cls: "dc-miss" });
  var file = h("input", { type: "file", accept: ".pdf,image/*,.doc,.docx,.xls,.xlsx" });
  file.onchange = function () {
    var f = this.files[0]; if (!f) return;
    if (f.size > ADJ_MAX) { msg.textContent = "El archivo pesa más de 700 KB: subilo a Dropbox/Drive y pegá el link abajo."; this.value = ""; return; }
    var r = new FileReader();
    r.onload = function () {
      var aid = nid("adj");
      put(COL.adj, { id: aid, nombre: f.name, tipo: f.type, data: r.result, ts: Date.now(), por: me() });
      var it = find(kind, id); et(it, s.k).adj = { id: aid, nombre: f.name }; put(colName(kind), it); render();
    };
    r.readAsDataURL(f);
  };
  var link = h("input", { type: "text", placeholder: "…o pegá un link (Dropbox / Drive)" });
  link.onchange = function () {
    var u = this.value.trim(); if (!u) return;
    var it = find(kind, id); et(it, s.k).adj = { url: u, nombre: u.replace(/^https?:\/\//, "").slice(0, 48) }; put(colName(kind), it); render();
  };
  wrap.appendChild(h("div", { style: "display:flex;flex-direction:column;gap:6px" }, file, link, msg));
  return wrap;
}

/* ---------------- campos ---------------- */
// Envuelve un <input type="date">: se escribe dd/mm/aaaa en un campo de texto y
// el nativo queda oculto con el valor ISO, sus oninput/onchange y el calendario.
function campoFecha(nat) {
  var previo = formatFechaISO(nat.value, ""), guardado = nat.value;
  var txt = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "dd/mm/aaaa", value: previo, style: "padding-right:26px" });
  function aplicar(v) {
    txt.value = previo = v; txt.setCustomValidity(errorFecha(v));
    var n = parseFecha(v); if (nat.value === n) return;
    nat.value = n; nat.dispatchEvent(new Event("input"));
  }
  function confirmar() {
    aplicar(completarFecha(txt.value));
    if (nat.value !== guardado) nat.dispatchEvent(new Event("change"));
  }
  txt.oninput = function () {
    var v = txt.value, pos = txt.selectionStart, fin = pos === v.length;
    aplicar(enmascararFecha(v, previo, fin));
    if (!fin) txt.setSelectionRange(pos, pos);
  };
  txt.onblur = confirmar;
  txt.onkeydown = function (ev) { if (ev.key === "Enter") confirmar(); };
  nat.addEventListener("change", function () {
    guardado = nat.value;
    if (parseFecha(txt.value) !== nat.value) { txt.value = previo = formatFechaISO(nat.value, ""); txt.setCustomValidity(""); }
  });
  nat.tabIndex = -1; nat.setAttribute("aria-hidden", "true");
  nat.style.cssText = "position:absolute;right:0;bottom:0;width:26px;height:100%;padding:0;border:0;opacity:0;pointer-events:none";
  return h("div", { style: "position:relative" }, txt, nat,
    h("button", { type: "button", "aria-label": "Abrir calendario", style: "position:absolute;right:6px;top:50%;transform:translateY(-50%);padding:0;border:0;background:none;color:inherit;opacity:.65;cursor:pointer;line-height:0",
      onclick: function () { abrirCalendario(nat); } }, ic("ti-calendar")));
}
function fieldInput(kind, id, s, f, e, upd) {
  var d = (e && e.d) || {}, v = d[f.k], inp;
  if (f.type === "textarea") inp = h("textarea", { value: v || "", placeholder: f.ph || "" });
  else if (f.type === "select") {
    inp = h("select", {}, h("option", { value: "", text: "Elegir…" }), f.opts.map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    inp.value = v || "";
  } else inp = h("input", { type: f.type === "date" ? "date" : "text", value: v || "", placeholder: f.ph || "", inputmode: f.type === "money" ? "decimal" : null });
  inp.oninput = function () { setD(kind, id, s, f.k, this.value, false); if (upd) upd(); };
  inp.onchange = function () { setD(kind, id, s, f.k, this.value, true); if (upd) upd(); if (f.rerender) render(); };
  return h("div", { cls: "dc-fi" + (f.full || f.type === "textarea" ? " full" : "") },
    h("label", {}, f.l, f.req ? h("i", { cls: "req", text: " *" }) : null), f.type === "date" ? campoFecha(inp) : inp);
}
function clienteSelect(val) {
  var sel = h("select", {}, h("option", { value: "", text: "Elegir cliente…" }),
    list(COL.cli).sort(byNombre).map(function (c) { return h("option", { value: c.id, text: c.nombre + (c.cuit ? " · " + c.cuit : "") }); }));
  sel.value = val || ""; return sel;
}
function clientePicker(val) {
  var sel = clienteSelect(val); sel.appendChild(h("option", { value: "__new", text: "+ Nuevo cliente…" }));
  var nn = h("input", { type: "text", placeholder: "Nombre / razón social" }), nc = h("input", { type: "text", placeholder: "CUIT" });
  var box = h("div", { cls: "dc-f", style: "display:none;margin-top:6px" }, nn, nc);
  sel.onchange = function () { box.style.display = sel.value === "__new" ? "grid" : "none"; if (sel.value === "__new") nn.focus(); };
  return {
    el: h("div", {}, sel, box),
    check: function () {
      if (sel.value !== "__new") return "";
      var nom = nn.value.trim().toUpperCase();
      if (!nom) return "Escribí el nombre del cliente nuevo.";
      if (list(COL.cli).some(function (c) { return String(c.nombre || "").toUpperCase() === nom; })) return "Ya existe un cliente con ese nombre: elegilo de la lista.";
      return "";
    },
    get: function () {
      if (sel.value === "__new") {
        // Se da de alta en Clientes de PayFlow (ver control-client.tsx). El id
        // es un ObjectId generado acá para poder usarlo ya mismo en el proyecto.
        var c = { id: opts.newClientId(), nombre: nn.value.trim().toUpperCase(), cuit: nc.value.trim(), creado: Date.now() };
        put(COL.cli, c); return c.id;
      }
      return sel.value || null;
    },
    filled: function () { return !!sel.value; }
  };
}

/* ---------------- formularios especiales de obra ---------------- */
function viajeForm(kind, it, s, e, upd) {
  var d = e.d || {}, sel = (d.personas || []).slice(), wrap = h("div", {});
  wrap.appendChild(h("div", { cls: "dc-fi full", style: "margin-bottom:4px" }, h("label", {}, "Quiénes viajan", h("i", { cls: "req", text: " *" }))));
  var emps = list(COL.emp).sort(function (a, b) { return empNombre(a).localeCompare(empNombre(b), "es"); });
  if (!emps.length) wrap.appendChild(h("div", { cls: "dc-miss", style: "margin-bottom:6px" }, "No hay empleados activos en PayFlow. Se cargan en Finanzas → Empleados."));
  emps.forEach(function (emp) {
    var on = sel.indexOf(emp.id) >= 0;
    var cb = h("input", { type: "checkbox", checked: on, style: "pointer-events:none" });
    var row = h("div", { cls: "dc-emp" + (on ? " on" : ""), onclick: function () {
      var x = find(kind, it.id), ee = et(x, s.k), arr = (ee.d.personas || []).slice(), k = arr.indexOf(emp.id);
      if (k >= 0) arr.splice(k, 1); else arr.push(emp.id);
      ee.d.personas = arr; put(colName(kind), x);
      row.classList.toggle("on", arr.indexOf(emp.id) >= 0); cb.checked = arr.indexOf(emp.id) >= 0; upd();
    } }, cb, h("div", { style: "flex:1;min-width:0" }, h("div", { style: "font-weight:600", text: empNombre(emp) }),
      h("small", { text: "DNI " + (emp.dni || "—") + " · CUIT " + (emp.cuit || "—") })));
    wrap.appendChild(row);
  });
  var f = h("div", { cls: "dc-f", style: "margin-top:8px" });
  [{ k: "destino", l: "Destino", req: 1, full: 1, ph: "Ciudad / dirección de la obra" },
   { k: "desde", l: "Fecha de salida", type: "date", req: 1 }, { k: "hasta", l: "Fecha de regreso", type: "date", req: 1 },
   { k: "notas", l: "Transporte, alojamiento, viáticos", type: "textarea" }].forEach(function (fd) { f.appendChild(fieldInput(kind, it.id, s, fd, e, upd)); });
  wrap.appendChild(f); return wrap;
}
function seguroForm(kind, it, s, e, upd) {
  var d = e.d || {}, cid = d.clienteId || it.clienteId, c = cliente(cid), wrap = h("div", {}), f = h("div", { cls: "dc-f" });
  var sel = clienteSelect(cid);
  sel.onchange = function () {
    var x = find(kind, it.id), ee = et(x, s.k), cc = cliente(sel.value);
    ee.d.clienteId = sel.value; if (cc && cc.cuit) ee.d.cuit = cc.cuit; put(colName(kind), x); render();
  };
  f.appendChild(h("div", { cls: "dc-fi full" }, h("label", {}, "Cliente asegurado (base de clientes)", h("i", { cls: "req", text: " *" })), sel));
  var eCuit = { d: { cuit: d.cuit || (c && c.cuit) || "" } };
  f.appendChild(fieldInput(kind, it.id, s, { k: "cuit", l: "CUIT del cliente", req: 1, ph: "30-00000000-0" }, eCuit, upd));
  f.appendChild(fieldInput(kind, it.id, s, { k: "noRep", l: "Cláusula de no repetición", type: "select", opts: [["si", "Sí"], ["no", "No"]], req: 1 }, e, upd));
  f.appendChild(fieldInput(kind, it.id, s, { k: "aseg", l: "Aseguradora" }, e, upd));
  f.appendChild(fieldInput(kind, it.id, s, { k: "poliza", l: "N° de póliza" }, e, upd));
  f.appendChild(adjBlock(kind, it.id, s, e));
  wrap.appendChild(f);
  var chk = h("div", { cls: "dc-checks", style: "margin-top:8px;padding-top:6px;border-top:1px solid #f3f4f6" });
  [["recibido", "Seguro recibido"], ["enviado", "Enviado a los empleados"]].forEach(function (cc) {
    var cb = h("input", { type: "checkbox", checked: !!d[cc[0]] });
    cb.onchange = function () {
      var x = find(kind, it.id), ee = et(x, s.k); ee.d[cc[0]] = this.checked;
      if (!ee.d.cuit && cliente(ee.d.clienteId || x.clienteId)) ee.d.cuit = cliente(ee.d.clienteId || x.clienteId).cuit || "";
      put(colName(kind), x);
      if (!missing(x, s).length) setSt(kind, x.id, s, "hecho"); else upd();
    };
    chk.appendChild(h("label", {}, cb, cc[1]));
  });
  wrap.appendChild(chk); return wrap;
}

/* ---------------- línea de tiempo ---------------- */
function lineStyle(it, st, j) {
  var e = (it.etapas || {})[st[j].k] || {};
  if (e.st === "hecho") return "background:" + lerp(j / (st.length - 1));
  if (e.st === "no") return "background:repeating-linear-gradient(90deg,#b8bdc6 0 4px,transparent 4px 8px)";
  return "";
}
function timeline(it, st, labels) {
  var n = st.length, ci = curIdx(it, st), tl = h("div", { cls: "dc-tl" });
  st.forEach(function (s, i) {
    var e = (it.etapas || {})[s.k] || {}, state = e.st === "hecho" ? "ok" : e.st === "no" ? "no" : i === ci ? "cur" : "";
    var c = h("div", { cls: "dc-c", title: s.t + (e.st === "hecho" ? " · completada " + fts(e.ts) : e.st === "no" ? " · no existió" : i === ci ? " · en curso" : "") });
    c.appendChild(h("i", { cls: "l a", style: lineStyle(it, st, i) }));
    c.appendChild(h("i", { cls: "l b", style: i + 1 < n ? lineStyle(it, st, i + 1) : "" }));
    var col = lerp(i / (n - 1));
    var node = h("span", { cls: "n " + state, style: state === "ok" ? "background:" + col + ";border-color:" + col : "" });
    if (state === "ok") node.appendChild(ic("ti-check"));
    c.appendChild(node);
    if (labels) c.appendChild(h("small", { cls: i === ci ? "cur" : "", text: s.short }));
    tl.appendChild(c);
  });
  return tl;
}
function labelsOnly(st) {
  var tl = h("div", { cls: "dc-tl" });
  st.forEach(function (s) { tl.appendChild(h("div", { cls: "dc-c" }, h("small", { style: "margin-top:0", text: s.short }))); });
  return tl;
}

/* ---------------- tarjeta de etapa (desglose) ---------------- */
function stageCard(kind, it, st, i) {
  var s = st[i], e = ge(it, s.k), ci = curIdx(it, st);
  var state = e.st === "hecho" ? "hecho" : e.st === "no" ? "no" : i === ci ? "cur" : "lock";
  var card = h("div", { cls: "dc-stg " + state });
  card.appendChild(h("div", { cls: "dc-stgh" },
    h("div", { cls: "dc-num", style: state === "hecho" ? "background:" + lerp(i / (st.length - 1)) + ";color:#fff" : "", text: String(i + 1) }),
    h("div", { cls: "dc-stgt", text: s.t }),
    h("span", { cls: "dc-pill " + state, text: { hecho: "Completada", no: "No existió", cur: "En curso", lock: "Bloqueada" }[state] })));
  var body = h("div", { cls: "dc-stgb" });
  if (state === "lock") { body.appendChild(h("div", { cls: "dc-sub", text: "Se habilita cuando se resuelve la etapa anterior." })); card.appendChild(body); return card; }
  if (state === "hecho" || state === "no") {
    if (state === "hecho") body.appendChild(s.resumenIt ? s.resumenIt(it) : s.resumen ? s.resumen(e, it) : resumen(s, e));
    body.appendChild(h("div", { cls: "dc-meta", text: (state === "no" ? (e.auto ? "Salteada al ingresar el proyecto" : "Marcada como no existió") : "Completada") + " por " + (e.por || "—") + " · " + fts(e.ts) }));
    if (i === lastResIdx(it, st) && !s.fixed)
      body.appendChild(h("div", { cls: "dc-act" }, h("button", { cls: "dc-btn ghost", onclick: function () {
        confirmar("¿Reabrir \"" + s.t + "\"?", "La etapa vuelve a quedar en curso. Los datos cargados se conservan.", "Reabrir", function () { setSt(kind, it.id, s, null); });
      } }, ic("ti-arrow-back-up"), "Reabrir etapa")));
    card.appendChild(body); return card;
  }
  if (s.hint) body.appendChild(h("div", { cls: "dc-sub", style: "margin-bottom:9px;white-space:normal", text: s.hint }));
  var miss = h("div", { cls: "dc-miss" });
  var upd = function () { var x = find(kind, it.id) || it, m = missing(x, s); miss.textContent = m.length ? "Falta: " + m.join(", ") : "Lista para completar"; miss.style.color = m.length ? "" : "#1D6B54"; };
  if (s.custom) body.appendChild(s.custom(kind, it, s, e, upd));
  else {
    var f = h("div", { cls: "dc-f" });
    (s.fields || []).forEach(function (fd) { f.appendChild(fieldInput(kind, it.id, s, fd, e, upd)); });
    if (s.adj) f.appendChild(adjBlock(kind, it.id, s, e));
    body.appendChild(f);
  }
  var acts = h("div", { cls: "dc-act" });
  if (!s.noBtn) acts.appendChild(h("button", { cls: "dc-btn pri", onclick: function () {
    var x = find(kind, it.id), m = missing(x, s);
    if (m.length) { miss.textContent = "Para completar falta: " + m.join(", "); miss.style.fontWeight = "700"; return; }
    setSt(kind, it.id, s, "hecho");
  } }, ic("ti-check"), "Completar etapa"));
  acts.appendChild(h("button", { cls: "dc-btn warn", onclick: function () {
    confirmar("¿\"" + s.t + "\" no existió?", "La etapa queda registrada como salteada y se habilita la siguiente.", "Sí, no existió", function () { setSt(kind, it.id, s, "no"); });
  } }, ic("ti-player-skip-forward"), "No existió esta etapa"));
  acts.appendChild(miss); body.appendChild(acts); upd();
  card.appendChild(body); return card;
}
function resumen(s, e) {
  var d = e.d || {}, dl = h("dl", { cls: "dc-kv" });
  (s.fields || []).forEach(function (f) {
    var v = d[f.k]; if (v == null || v === "") return;
    if (f.type === "date") v = fdate(v);
    else if (f.type === "money") v = money(num(v));
    else if (f.type === "select") f.opts.forEach(function (o) { if (o[0] === v) v = o[1]; });
    kv(dl, f.l, v);
  });
  if (e.adj) kv(dl, s.adj ? s.adj.l : "Adjunto", adjLink(e.adj));
  if (!dl.children.length) dl.appendChild(h("dd", { style: "grid-column:1/-1;font-weight:400;color:#6b7280", text: "Sin datos cargados" }));
  return dl;
}

/* ---------------- facturación (compartida proyecto ↔ obra) ----------------
   Una sola fuente de datos: si un proyecto tiene obra(s) vinculada(s)
   (obra.proyId), la facturación vive en la obra y el proyecto muestra ESA
   misma facturación. Si el proyecto no tiene obra, vive en el proyecto.
   Así lo que se carga en "Proceso de proyectos" o en "Ejecución de obra"
   es el mismo documento y se ve igual en las dos solapas, en vivo. */
function factOf(o) { var f = o.fact || {}; return { total: f.total || "", moneda: f.moneda || "ARS", cobros: f.cobros || [] }; }
function factVacia(f) { return !f || (!f.total && !(f.cobros || []).length); }
function factSum(o) {
  var f = factOf(o), r = { total: num(f.total), cob: 0, prev: 0, moneda: f.moneda };
  f.cobros.forEach(function (c) { if (c.estado === "cobrado") r.cob += num(c.monto); else r.prev += num(c.monto); });
  r.saldo = Math.max(r.total - r.cob, 0); return r;
}
function obrasDe(proyId) { return list(COL.obras).filter(function (o) { return o.proyId === proyId; }).sort(byNombre); }
/* Dónde se guarda la facturación de un ítem: lista de {kind, it} */
function factHosts(kind, it) {
  if (kind === "obra") return [{ kind: "obra", it: it }];
  var obs = obrasDe(it.id);
  return obs.length ? obs.map(function (o) { return { kind: "obra", it: o }; }) : [{ kind: "proy", it: it }];
}
/* Resumen sumado (para la fila de la lista de proyectos) */
function factSumHosts(kind, it) {
  var hs = factHosts(kind, it), r = { total: 0, cob: 0, prev: 0, saldo: 0, moneda: null, mixta: false };
  hs.forEach(function (x) { var q = factSum(x.it); if (!q.total && !q.cob && !q.prev) return; if (r.moneda && r.moneda !== q.moneda) r.mixta = true; r.moneda = r.moneda || q.moneda; r.total += q.total; r.cob += q.cob; r.prev += q.prev; r.saldo += q.saldo; });
  r.moneda = r.moneda || "ARS"; return r;
}
/* Al vincular una obra a un proyecto: si la obra no tiene facturación y el proyecto sí, se pasa a la obra (no se duplica). */
function adoptarFactProyecto(o) {
  if (!o || !o.proyId || !factVacia(o.fact)) return;
  var p = find("proy", o.proyId); if (!p || factVacia(p.fact)) return;
  o.fact = factOf(p); delete p.fact; p.actualizado = Date.now(); put(COL.proy, p);
}
function updFact(kind, id, fn) { var o = find(kind, id); if (!o) return; o.fact = factOf(o); fn(o.fact); o.actualizado = Date.now(); put(colName(kind), o); }
function factBlock(kind, o, viewKind) {
  function cur() { return find(kind, o.id) || o; }
  var box = h("div", { cls: "dc-fact" });
  var cap = kind === "obra" ? (viewKind === "proy" ? "Facturación · obra " + o.nombre : "Facturación de la obra") : "Facturación del proyecto";
  var nota = null;
  if (kind === "obra" && viewKind === "obra" && o.proyId) { var pp = find("proy", o.proyId); if (pp) nota = "Compartida con el proyecto \"" + pp.nombre + "\""; }
  if (kind === "obra" && viewKind === "proy") nota = "Compartida con Ejecución de obra";
  var head = h("div", {}), bar = h("div", { cls: "dc-bar" });
  function paint() {
    var x = cur(), r = factSum(x); head.innerHTML = ""; bar.innerHTML = "";
    head.appendChild(h("div", { cls: "row" },
      h("div", {}, h("div", { cls: "cap", text: cap }), h("div", { cls: "big", text: money(r.cob, r.moneda) + " cobrado" })),
      h("div", { style: "text-align:right;font-size:12px;line-height:1.5" }, "Total: ", h("b", { text: r.total ? money(r.total, r.moneda) : "sin definir" }), h("br"),
        "Saldo: ", h("b", { text: money(r.saldo, r.moneda) }))));
    if (nota) head.appendChild(h("div", { style: "font-size:11px;opacity:.7;margin-top:2px", text: "↔ " + nota }));
    if (r.total > 0) {
      var pc = Math.min(100, r.cob / r.total * 100), pp2 = Math.min(100 - pc, r.prev / r.total * 100);
      bar.appendChild(h("i", { style: "width:" + pc + "%;background:#34d399" }));
      bar.appendChild(h("i", { style: "width:" + pp2 + "%;background:rgba(52,211,153,.35)" }));
    }
  }
  paint();
  box.appendChild(head); box.appendChild(bar);
  box.appendChild(h("div", { cls: "dc-leg" }, h("span", {}, h("i", { style: "background:#34d399" }), "Cobrado"),
    h("span", {}, h("i", { style: "background:rgba(52,211,153,.35)" }), "Previsto / a cobrar"), h("span", {}, h("i", { style: "background:rgba(255,255,255,.14)" }), "Sin planificar")));
  var f = factOf(o);
  var tIn = h("input", { type: "text", inputmode: "decimal", value: f.total, placeholder: kind === "obra" ? "Monto total de la obra" : "Monto total del proyecto" });
  tIn.onchange = function () { var v = tIn.value; updFact(kind, o.id, function (ff) { ff.total = v; }); paint(); };
  var mSel = h("select", {}, h("option", { value: "ARS", text: "ARS" }), h("option", { value: "USD", text: "USD" })); mSel.value = f.moneda;
  mSel.onchange = function () { var v = mSel.value; updFact(kind, o.id, function (ff) { ff.moneda = v; }); render(); };
  box.appendChild(h("div", { cls: "cfg" }, h("div", { cls: "cap", text: kind === "obra" ? "Total de la obra" : "Total del proyecto" }), h("div", { cls: "cap", text: "Moneda" }), tIn, mSel));
  var tb = h("table", {}, h("tr", {}, h("th", { text: "Fecha" }), h("th", { text: "Concepto" }), h("th", { text: "Monto" }), h("th", { text: "Estado" }), h("th", {})));
  f.cobros.forEach(function (c, idx) {
    function inp(k, type, ph) {
      var x = h("input", { type: type, value: c[k] || "", placeholder: ph || "", inputmode: k === "monto" ? "decimal" : null });
      x.onchange = function () { var v = x.value; updFact(kind, o.id, function (ff) { if (ff.cobros[idx]) ff.cobros[idx][k] = v; }); paint(); };
      return type === "date" ? campoFecha(x) : x;
    }
    var es = h("select", {}, h("option", { value: "previsto", text: "A cobrar" }), h("option", { value: "cobrado", text: "Cobrado" })); es.value = c.estado || "previsto";
    es.onchange = function () { var v = es.value; updFact(kind, o.id, function (ff) { if (!ff.cobros[idx]) return; ff.cobros[idx].estado = v; if (v === "cobrado" && !ff.cobros[idx].fecha) ff.cobros[idx].fecha = iso(); }); render(); };
    tb.appendChild(h("tr", {}, h("td", { style: "width:118px" }, inp("fecha", "date")), h("td", {}, inp("concepto", "text", "Ej: Anticipo 50%")),
      h("td", { style: "width:120px" }, inp("monto", "text", "Monto")), h("td", { style: "width:98px" }, es),
      h("td", { style: "width:30px" }, h("button", { cls: "dc-btn", style: "padding:5px 7px", title: "Quitar", onclick: function () { updFact(kind, o.id, function (ff) { ff.cobros.splice(idx, 1); }); render(); } }, ic("ti-x")))));
  });
  if (f.cobros.length) box.appendChild(tb);
  var acts = h("div", { cls: "dc-act" });
  acts.appendChild(h("button", { cls: "dc-btn", onclick: function () { updFact(kind, o.id, function (ff) { ff.cobros.push({ id: nid("cb"), fecha: "", concepto: "", monto: "", estado: "previsto" }); }); render(); } }, ic("ti-plus"), "Agregar cobro"));
  if (!f.cobros.length) {
    acts.appendChild(h("button", { cls: "dc-btn", onclick: function () {
      var t = num(factOf(cur()).total), half = t ? String(Math.round(t / 2 * 100) / 100) : "";
      updFact(kind, o.id, function (ff) { ff.cobros.push({ id: nid("cb"), fecha: "", concepto: "Anticipo 50%", monto: half, estado: "previsto" }, { id: nid("cb"), fecha: "", concepto: "Saldo 50%", monto: half, estado: "previsto" }); }); render();
    } }, "Plan 50% + 50%"));
    acts.appendChild(h("button", { cls: "dc-btn", onclick: function () {
      var t = num(factOf(cur()).total);
      updFact(kind, o.id, function (ff) { ff.cobros.push({ id: nid("cb"), fecha: "", concepto: "Pago total", monto: t ? String(t) : "", estado: "previsto" }); }); render();
    } }, "Pago único"));
  }
  box.appendChild(acts);
  return box;
}

/* ---------------- modales ---------------- */
function modal(title, content, okTxt, onOk, cancelTxt) {
  var ov = h("div", { cls: "dc-mo" }), err = h("div", { cls: "dc-miss", style: "margin-top:8px;font-weight:700" });
  function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); document.removeEventListener("keydown", esc); }
  function esc(ev) { if (ev.key === "Escape") close(); }
  var box = h("div", { cls: "dc-mob" }, h("h3", { text: title }), content, err,
    h("div", { cls: "dc-act", style: "justify-content:flex-end;margin-top:14px" },
      h("button", { cls: "dc-btn", text: cancelTxt || "Cancelar", onclick: close }),
      okTxt ? h("button", { cls: "dc-btn pri", text: okTxt, onclick: function () { var r = onOk(); if (typeof r === "string" && r) { err.textContent = r; return; } close(); } }) : null));
  ov.appendChild(box); ov.onmousedown = function (ev) { if (ev.target === ov) close(); };
  document.body.appendChild(ov); document.addEventListener("keydown", esc);
  var fi = box.querySelector("input[type=text],select,textarea"); if (fi) fi.focus();
  return { close: close, box: box };
}
function confirmar(t, sub, ok, fn) { modal(t, h("div", { style: "font-size:13px;color:#4b5563;line-height:1.45", text: sub }), ok, function () { fn(); }); }
function fi(label, input, req) { return h("div", { cls: "dc-fi" }, h("label", {}, label, req ? h("i", { cls: "req", text: " *" }) : null), input); }

function nuevoProyecto() {
  var nom = h("input", { type: "text", placeholder: "Ej: Iluminación cancha principal" });
  var cp = clientePicker(null);
  var ini = h("select", {}, pStages(null).map(function (s, i) { return h("option", { value: String(i), text: (i + 1) + ". " + s.t }); }));
  var note = h("div", { cls: "dc-sub", style: "white-space:normal;margin-top:4px" });
  ini.onchange = function () { var i = +ini.value; note.textContent = i ? "Las etapas 1 a " + i + " quedan registradas como \"no existió\" y el proyecto arranca en: " + pStages(null)[i].t + "." : "Ingreso normal: el proyecto arranca en ingeniería."; };
  ini.onchange();
  modal("Nuevo proyecto", h("div", {}, fi("Nombre del proyecto", nom, 1), fi("Cliente", cp.el, 1),
    fi("Etapa en la que ingresa", ini), note,
    h("div", { cls: "dc-sub", style: "white-space:normal;margin-top:10px" }, "Para proyectos que no pasaron por ingeniería (por ejemplo, directo a fábrica), elegí la etapa en la que entran.")),
    "Crear proyecto", function () {
      if (!nom.value.trim()) return "Falta el nombre del proyecto.";
      if (!cp.filled()) return "Elegí un cliente (o creá uno nuevo)."; var ce = cp.check(); if (ce) return ce;
      var i = +ini.value, now = Date.now();
      var p = { id: nid("cp"), nombre: nom.value.trim(), clienteId: cp.get(), origen: i ? "manual" : "ingenieria", ingresoEn: pStages(null)[i].k,
                creado: now, creadoPor: me(), actualizado: now, etapas: {}, finalizado: false };
      for (var j = 0; j < i; j++) p.etapas[P_BASE[j].k] = { st: "no", ts: now, por: me(), auto: true, d: {} };
      put(COL.proy, p);
      emitir({ tipo: "proyecto", id: p.id, nombre: p.nombre, etapa: "", accion: "ingresó el proyecto", por: me() });
      ui.tab = "proy"; ui.sel = p.id; render();
    });
}
function nuevaObra() {
  var nom = h("input", { type: "text", placeholder: "Ej: Obra estadio — montaje de proyectores" });
  var cp = clientePicker(null);
  var lugar = h("input", { type: "text", placeholder: "Localidad / dirección" });
  var pr = h("select", {}, h("option", { value: "", text: "(sin vincular)" }),
    list(COL.proy).sort(byNombre).map(function (p) { return h("option", { value: p.id, text: p.nombre + " · " + cliNombre(p) }); }));
  modal("Nueva obra a ejecutar", h("div", {}, fi("Nombre de la obra", nom, 1), fi("Cliente", cp.el, 1), fi("Lugar", lugar), fi("Proyecto vinculado (opcional)", pr)),
    "Crear obra", function () {
      if (!nom.value.trim()) return "Falta el nombre de la obra.";
      if (!cp.filled()) return "La obra tiene que estar vinculada a un cliente."; var ce = cp.check(); if (ce) return ce;
      var now = Date.now();
      var o = { id: nid("ob"), nombre: nom.value.trim(), clienteId: cp.get(), lugar: lugar.value.trim(), proyId: pr.value || null,
                creado: now, creadoPor: me(), actualizado: now, finalizado: false,
                etapas: { alta: { st: "hecho", ts: now, por: me(), d: {} } }, fact: { total: "", moneda: "ARS", cobros: [] } };
      adoptarFactProyecto(o);
      put(COL.obras, o);
      emitir({ tipo: "obra", id: o.id, nombre: o.nombre, etapa: "Obra a ejecutar", accion: "cargó la obra", por: me() });
      ui.tab = "obra"; ui.sel = o.id; render();
    });
}
function editarItem(kind, id) {
  var it = find(kind, id); if (!it) return;
  var nom = h("input", { type: "text", value: it.nombre || "" }), cp = clientePicker(it.clienteId);
  var extra = kind === "obra" ? h("input", { type: "text", value: it.lugar || "" }) : null;
  var pr = null;
  if (kind === "obra") {
    pr = h("select", {}, h("option", { value: "", text: "(sin vincular)" }),
      list(COL.proy).sort(byNombre).map(function (p) { return h("option", { value: p.id, text: p.nombre + " · " + cliNombre(p) }); }));
    pr.value = it.proyId || "";
  }
  modal(kind === "proy" ? "Editar proyecto" : "Editar obra", h("div", {}, fi("Nombre", nom, 1), fi("Cliente", cp.el, 1), extra ? fi("Lugar", extra) : null,
    pr ? fi("Proyecto vinculado (comparten la facturación)", pr) : null), "Guardar", function () {
    if (!nom.value.trim()) return "Falta el nombre."; if (!cp.filled()) return "Elegí un cliente."; var ce = cp.check(); if (ce) return ce;
    var x = find(kind, id); x.nombre = nom.value.trim(); x.clienteId = cp.get(); if (extra) x.lugar = extra.value.trim(); x.actualizado = Date.now();
    if (pr) { var np = pr.value || null; if (np !== (x.proyId || null)) { x.proyId = np; adoptarFactProyecto(x); } }
    put(colName(kind), x); render();
  });
}
function eliminarItem(kind, id) {
  var it = find(kind, id); if (!it) return;
  confirmar("¿Eliminar \"" + it.nombre + "\"?", "Se borra del dashboard con todas sus etapas y adjuntos. No se puede deshacer.", "Eliminar", function () {
    Object.keys(it.etapas || {}).forEach(function (k) { var a = it.etapas[k].adj; if (a && a.id) rm(COL.adj, a.id); });
    rm(colName(kind), id); ui.sel = null; render();
  });
}
function abmModal(title, col, cols, mk) {
  var cont = h("div", {});
  function fill() {
    cont.innerHTML = "";
    var rows = list(col).sort(function (a, b) { return (a.apellido || a.nombre || "").localeCompare(b.apellido || b.nombre || "", "es"); });
    var tb = h("table", { cls: "dc-tbl" }, h("tr", {}, cols.map(function (c) { return h("th", { text: c[1] }); }), h("th", {})));
    rows.forEach(function (r) {
      tb.appendChild(h("tr", {}, cols.map(function (c) {
        var x = h("input", { type: "text", value: r[c[0]] || "" });
        x.onchange = function () { var o = list(col).filter(function (y) { return y.id === r.id; })[0]; if (!o) return; o[c[0]] = x.value.trim(); put(col, o); };
        return h("td", {}, x);
      }), h("td", { style: "width:34px" }, h("button", { cls: "dc-btn del", style: "padding:5px 7px", title: "Eliminar", onclick: function () { rm(col, r.id); fill(); } }, ic("ti-trash")))));
    });
    var news = cols.map(function (c) { return h("input", { type: "text", placeholder: c[1] }); });
    tb.appendChild(h("tr", {}, news.map(function (x) { return h("td", {}, x); }), h("td", {}, h("button", { cls: "dc-btn pri", style: "padding:5px 8px", title: "Agregar", onclick: function () {
      if (!news[0].value.trim()) { news[0].focus(); return; }
      var o = mk(); cols.forEach(function (c, i) { o[c[0]] = news[i].value.trim(); }); put(col, o); fill();
      var first = cont.querySelector("tr:last-child input"); if (first) first.focus();
    } }, ic("ti-plus")))));
    if (!rows.length) cont.appendChild(h("div", { cls: "dc-sub", style: "margin-bottom:8px", text: "Todavía no hay registros. Completá la última fila y tocá +." }));
    cont.appendChild(tb);
  }
  fill();
  var m = modal(title, cont, null, null, "Listo");
  var obs = m.box.querySelector(".dc-act button"); obs.onclick = function () { m.close(); render(); };
}
function clientesModal() { abmModal("Base de clientes", COL.cli, [["nombre", "Nombre / razón social"], ["cuit", "CUIT"]], function () { return { id: nid("cli"), creado: Date.now() }; }); }
function empleadosModal() { abmModal("Empleados (para viajes y seguros)", COL.emp, [["nombre", "Nombre"], ["apellido", "Apellido"], ["dni", "DNI"], ["cuit", "CUIL / CUIT"]], function () { return { id: nid("emp"), creado: Date.now() }; }); }

/* ---------------- vistas ---------------- */
function kpi(label, val, sub, color) { return h("div", { cls: "dc-kpi", style: color ? "border-left-color:" + color : "" }, h("span", { text: label }), h("b", { text: String(val) }), sub ? h("small", { text: sub }) : null); }
function feed() {
  var ev = [];
  function push(kind, it) {
    if (it.creado) ev.push({ ts: it.creado, por: it.creadoPor, txt: kind === "proy" ? "ingresó el proyecto" : "cargó la obra", it: it, kind: kind });
    stagesOf(kind, it).forEach(function (s) {
      var e = (it.etapas || {})[s.k];
      if (e && e.ts && e.st && !e.auto && !(kind === "obra" && s.k === "alta")) ev.push({ ts: e.ts, por: e.por, txt: (e.st === "no" ? "marcó como no existió: " : "completó: ") + s.t, it: it, kind: kind });
    });
  }
  list(COL.proy).forEach(function (p) { push("proy", p); });
  list(COL.obras).forEach(function (o) { push("obra", o); });
  ev.sort(function (a, b) { return b.ts - a.ts; });
  var box = h("div", { cls: "dc-feed" });
  ev.slice(0, 12).forEach(function (x) {
    box.appendChild(h("div", { style: "cursor:pointer", onclick: function () { ui.tab = x.kind === "proy" ? "proy" : "obra"; ui.sel = x.it.id; render(); } },
      h("b", { text: x.por || "—" }), " " + x.txt, h("small", { text: x.it.nombre + " · " + hace(x.ts) })));
  });
  if (!ev.length) box.appendChild(h("div", { cls: "dc-sub", text: "Sin movimientos todavía." }));
  return box;
}
function alertas(kind) {
  var out = [], hoy = iso();
  list(colName(kind)).forEach(function (it) {
    var st = stagesOf(kind, it), ci = curIdx(it, st); if (ci >= st.length) return;
    var d = dias(lastTs(it, st));
    if (kind === "proy" && st[ci].k === "listo") { var est = gd(it, "ot").estimado; if (est && est < hoy) { out.push({ it: it, t: "Fabricación vencida", s: "Estimado " + fdate(est) }); return; } }
    if (kind === "obra" && st[ci].k !== "fin" && st[ci].k !== "alta") { var v = gd(it, "viaje"); if (resolved(it, "viaje") && v.desde && v.desde <= hoy && !resolved(it, "seguro")) { out.push({ it: it, t: "Viaje iniciado sin seguro completo", s: "Salida " + fdate(v.desde) }); return; } }
    if (d >= DC.DIAS_ALERTA) out.push({ it: it, t: d + " días en: " + st[ci].esp, s: "" });
  });
  return out;
}
function stageStrip(kind, items, st) {
  var n = st.length, counts = st.map(function () { return 0; });
  items.forEach(function (it) { var s2 = stagesOf(kind, it), ci = curIdx(it, s2); if (ci < n) counts[ci]++; });
  var vis = st.filter(function (s) { return !s.fixed; }).length;
  var strip = h("div", { cls: "dc-strip", style: "grid-template-columns:repeat(" + vis + ",minmax(0,1fr))" });
  st.forEach(function (s, i) {
    if (s.fixed) return;
    strip.appendChild(h("div", { cls: "dc-sc" + (ui.etapa === s.k ? " on" : "") + (counts[i] ? "" : " zero"), style: "border-top-color:" + lerp(i / (n - 1)),
      title: "Ver proyectos en: " + s.t, onclick: function () { ui.etapa = ui.etapa === s.k ? null : s.k; ui.filtro = "activos"; render(); } },
      h("b", { text: String(counts[i]) }), h("span", { text: s.esp })));
  });
  return strip;
}
function rowStatus(kind, it, st) {
  var ci = curIdx(it, st), box = h("div", { cls: "dc-st" });
  if (ci >= st.length) { box.appendChild(h("b", { cls: "okt", text: kind === "proy" ? "Cobrado" : "Obra finalizada" })); box.appendChild(h("span", { text: fdate(iso(new Date(lastTs(it, st)))) })); return box; }
  var s = st[ci], d = dias(lastTs(it, st)), sub = d === 0 ? "desde hoy" : d + (d === 1 ? " día" : " días") + " en esta etapa";
  box.appendChild(h("b", { text: s.esp }));
  if (kind === "proy" && s.k === "listo" && gd(it, "ot").estimado) sub = "Estimado fábrica: " + fdate(gd(it, "ot").estimado);
  box.appendChild(h("span", { cls: d >= DC.DIAS_ALERTA ? "late" : "", text: sub }));
  {
    var r = factSumHosts(kind, it);
    if (r.total && !r.mixta) {
      box.appendChild(h("div", { cls: "dc-mini" }, h("i", { style: "width:" + Math.min(100, r.cob / r.total * 100) + "%;background:#1D9E75" })));
      box.appendChild(h("span", { style: "font-size:10.5px", text: money(r.cob, r.moneda) + " de " + money(r.total, r.moneda) }));
    }
  }
  return box;
}
function itemRow(kind, it) {
  var st = stagesOf(kind, it), fin = curIdx(it, st) >= st.length;
  var left = h("div", { style: "min-width:0" }, h("div", { cls: "dc-nm", text: it.nombre }), h("div", { cls: "dc-sub", text: cliNombre(it) + (kind === "obra" && it.lugar ? " · " + it.lugar : "") }));
  if (kind === "proy") {
    if (it.origen === "manual") left.appendChild(h("span", { cls: "dc-tag man", text: "Ingreso manual" }));
    var t = tipoDe(it); if (t) left.appendChild(h("span", { cls: "dc-tag llave", style: "margin-left:4px", text: t === "llave" ? "Llave en mano" : "Despacho" }));
  }
  return h("div", { cls: "dc-row" + (ui.sel === it.id ? " sel" : "") + (fin ? " done" : ""), onclick: function () { ui.sel = it.id; render(); } },
    left, timeline(it, st, false), rowStatus(kind, it, st));
}
function listCard(kind, items, st) {
  var card = h("div", { cls: "dc-card" });
  var q = h("input", { type: "search", cls: "dc-search", placeholder: kind === "proy" ? "Buscar proyecto o cliente…" : "Buscar obra o cliente…", value: ui.q });
  q.oninput = function () { ui.q = q.value; paintList(); };
  var chips = h("div", { cls: "dc-filters" });
  [["activos", "En curso"], ["fin", kind === "proy" ? "Cobrados" : "Finalizadas"], ["todos", "Todos"]].forEach(function (c) {
    chips.appendChild(h("button", { cls: "dc-chip" + (ui.filtro === c[0] ? " on" : ""), text: c[1], onclick: function () { ui.filtro = c[0]; if (c[0] !== "activos") ui.etapa = null; render(); } }));
  });
  if (ui.etapa) chips.appendChild(h("button", { cls: "dc-chip on", onclick: function () { ui.etapa = null; render(); } }, "Etapa: " + (st.filter(function (s) { return s.k === ui.etapa; })[0] || {}).esp + " ✕"));
  chips.appendChild(q);
  card.appendChild(h("div", { cls: "dc-h" }, h("span", { text: kind === "proy" ? "Proyectos" : "Obras" }), chips));
  card.appendChild(h("div", { cls: "dc-row hd" }, h("div"), labelsOnly(st), h("div", { cls: "dc-st" }, h("span", { text: "Estado actual" }))));
  var body = h("div", {}); card.appendChild(body);
  function paintList() {
    body.innerHTML = "";
    var qq = ui.q.trim().toLowerCase();
    var rows = items.filter(function (it) {
      var s2 = stagesOf(kind, it), ci = curIdx(it, s2), fin = ci >= s2.length;
      if (ui.filtro === "activos" && fin) return false;
      if (ui.filtro === "fin" && !fin) return false;
      if (ui.etapa && (fin || s2[ci].k !== ui.etapa)) return false;
      if (qq && (it.nombre + " " + cliNombre(it) + " " + (it.lugar || "")).toLowerCase().indexOf(qq) < 0) return false;
      return true;
    }).sort(function (a, b) { return lastTs(b, stagesOf(kind, b)) - lastTs(a, stagesOf(kind, a)); });
    rows.forEach(function (it) { body.appendChild(itemRow(kind, it)); });
    if (!rows.length) body.appendChild(h("div", { cls: "dc-empty", text: items.length ? "No hay resultados con este filtro." : (kind === "proy" ? "Todavía no hay proyectos. Usá \"Nuevo proyecto\"." : "Todavía no hay obras. Usá \"Nueva obra\".") }));
  }
  paintList();
  return card;
}
function sideCol(kind) {
  var col = h("div", {});
  var al = alertas(kind);
  var ca = h("div", { cls: "dc-card" }, h("div", { cls: "dc-h" }, h("span", {}, "Requiere atención"), h("span", { style: "color:" + (al.length ? "#b91c1c" : "#1D6B54"), text: String(al.length) })));
  al.slice(0, 8).forEach(function (a) { ca.appendChild(h("div", { cls: "dc-alert", onclick: function () { ui.sel = a.it.id; render(); } }, h("b", { text: a.it.nombre }), h("small", { text: a.t + (a.s ? " · " + a.s : "") }))); });
  if (!al.length) ca.appendChild(h("div", { cls: "dc-sub", text: "Nada demorado." }));
  col.appendChild(ca);
  col.appendChild(h("div", { cls: "dc-card" }, h("div", { cls: "dc-h" }, h("span", {}, "Últimos movimientos")), feed()));
  return col;
}
function viewProy() {
  var items = list(COL.proy), st = pStages(null);
  var act = items.filter(function (p) { return !isFin("proy", p); });
  function cnt(keys) { return act.filter(function (p) { var s2 = pStages(p); return keys.indexOf(s2[curIdx(p, s2)].k) >= 0; }).length; }
  var porCobrar = act.filter(function (p) { return resolved(p, "factura"); });
  var montoPC = porCobrar.reduce(function (a, p) { return a + num(gd(p, "factura").monto); }, 0);
  var wrap = h("div", {});
  wrap.appendChild(h("div", { cls: "dc-kpis" },
    kpi("Proyectos en curso", act.length, items.length - act.length + " cobrados en total", "#1E2A44"),
    kpi("Comercial", cnt(["ingenieria", "presupuesto", "oc"]), "Ingeniería, presupuesto y OC", lerp(0.15)),
    kpi("En fábrica", cnt(["ot", "listo"]), "OT enviada / fabricando", lerp(0.45)),
    kpi("Obra o despacho", cnt(["coord", "ejec"]), "Coordinando o ejecutando", lerp(0.7)),
    kpi("Facturado, por cobrar", porCobrar.length, montoPC ? money(montoPC) + " facturado" : "—", "#1D9E75")));
  wrap.appendChild(stageStrip("proy", act, st));
  wrap.appendChild(h("div", { cls: "dc-grid" }, listCard("proy", items, st), sideCol("proy")));
  return wrap;
}
function viewObras() {
  var items = list(COL.obras), act = items.filter(function (o) { return !isFin("obra", o); }), hoy = iso();
  var viajando = {};
  act.forEach(function (o) { var v = gd(o, "viaje"); if (resolved(o, "viaje") && v.desde && v.hasta && v.desde <= hoy && hoy <= v.hasta) (v.personas || []).forEach(function (p) { viajando[p] = 1; }); });
  var segPend = act.filter(function (o) { return !resolved(o, "seguro"); }).length;
  var saldo = { ARS: 0, USD: 0 };
  items.forEach(function (o) { var r = factSum(o); saldo[r.moneda] = (saldo[r.moneda] || 0) + r.saldo; });
  var wrap = h("div", {});
  wrap.appendChild(h("div", { cls: "dc-kpis" },
    kpi("Obras en curso", act.length, items.length - act.length + " finalizadas", "#1E2A44"),
    kpi("Personas de viaje hoy", Object.keys(viajando).length, Object.keys(viajando).map(function (id) { var e = empById(id); return e ? e.nombre : ""; }).filter(Boolean).join(", ") || "Nadie viajando", lerp(0.35)),
    kpi("Seguros pendientes", segPend, "Obras sin seguro completo", segPend ? "#b45309" : lerp(0.6)),
    kpi("Saldo por cobrar", money(saldo.ARS), saldo.USD ? "+ " + money(saldo.USD, "USD") : "Suma de saldos de obras", "#1D9E75")));
  wrap.appendChild(stageStrip("obra", act, O_STAGES));
  wrap.appendChild(h("div", { cls: "dc-grid" }, listCard("obra", items, O_STAGES), sideCol("obra")));
  return wrap;
}
function drawer() {
  if (!ui.sel) return null;
  var kind = ui.tab === "proy" ? "proy" : "obra", it = find(kind, ui.sel);
  if (!it) { ui.sel = null; return null; }
  var st = stagesOf(kind, it), ci = curIdx(it, st);
  var dr = h("div", { cls: "dc-dr" });
  var tags = h("div", {});
  if (kind === "proy") tags.appendChild(h("span", { cls: "dc-tag" + (it.origen === "manual" ? " man" : ""), text: it.origen === "manual" ? "Ingreso manual" : "Ingresó por ingeniería" }));
  if (kind === "proy") obrasDe(it.id).forEach(function (o) { tags.appendChild(h("span", { cls: "dc-tag llave", style: "margin-left:4px", text: "Obra: " + o.nombre })); });
  dr.appendChild(h("div", { cls: "dc-drh" },
    h("div", { style: "min-width:0" }, h("div", { cls: "dc-sub", style: "text-transform:uppercase;letter-spacing:.07em;font-weight:700;font-size:10px", text: kind === "proy" ? "Desglose del proyecto" : "Desglose de la obra" }),
      h("h3", { text: it.nombre }), h("div", { cls: "dc-sub", text: cliNombre(it) + (it.lugar ? " · " + it.lugar : "") + " · cargado por " + (it.creadoPor || "—") + " el " + fts(it.creado) }), tags),
    h("div", { style: "display:flex;gap:6px" },
      h("button", { cls: "dc-x", title: "Editar", onclick: function () { editarItem(kind, it.id); } }, ic("ti-pencil")),
      h("button", { cls: "dc-x", title: "Eliminar", onclick: function () { eliminarItem(kind, it.id); } }, ic("ti-trash")),
      h("button", { cls: "dc-x", title: "Cerrar (Esc)", onclick: function () { ui.sel = null; render(); } }, ic("ti-x")))));
  factHosts(kind, it).forEach(function (x) { dr.appendChild(factBlock(x.kind, x.it, kind)); });
  dr.appendChild(h("div", { cls: "dc-card", style: "margin-bottom:10px;padding:14px 10px" }, timeline(it, st, true),
    h("div", { cls: "dc-sub", style: "text-align:center;margin-top:10px;white-space:normal", text: ci >= st.length ? (kind === "proy" ? "Proceso completo: cobrado." : "Obra finalizada.") : "Etapa actual: " + st[ci].t + " · " + (function (n) { return n === 0 ? "desde hoy" : n === 1 ? "1 día" : n + " días"; })(dias(lastTs(it, st))) })));
  st.forEach(function (s, i) { dr.appendChild(stageCard(kind, it, st, i)); });
  return dr;
}
function top() {
  var tabs = h("div", { cls: "dc-tabs" },
    h("button", { cls: "dc-tab" + (ui.tab === "proy" ? " on" : ""), onclick: function () { if (ui.tab !== "proy") { ui.tab = "proy"; ui.sel = null; ui.etapa = null; ui.q = ""; render(); } } }, ic("ti-route"), "Proceso de proyectos"),
    h("button", { cls: "dc-tab" + (ui.tab === "obra" ? " on" : ""), onclick: function () { if (ui.tab !== "obra") { ui.tab = "obra"; ui.sel = null; ui.etapa = null; ui.q = ""; render(); } } }, ic("ti-truck"), "Ejecución de obra"));
  var btns = h("div", { cls: "dc-btns" },
    ui.tab === "proy" ? h("button", { cls: "dc-btn pri", onclick: nuevoProyecto }, ic("ti-plus"), "Nuevo proyecto")
                      : h("button", { cls: "dc-btn pri", onclick: nuevaObra }, ic("ti-plus"), "Nueva obra"));
  return h("div", { cls: "dc-top" }, h("div", { cls: "dc-topl" }, tabs, h("span", { cls: "dc-live" }, h("span", { cls: "dc-dot" }), "En vivo")), btns);
}
function render() {
  if (!root) return;
  pending = false;
  var prevDr = root.querySelector(".dc-dr"), sc = prevDr ? prevDr.scrollTop : 0, prevSel = root.getAttribute("data-sel");
  root.style.minHeight = root.offsetHeight + "px";
  root.innerHTML = "";
  root.appendChild(top());
  root.appendChild(ui.tab === "proy" ? viewProy() : viewObras());
  var dr = drawer();
  if (dr) {
    root.appendChild(h("div", { cls: "dc-back", onclick: function () { ui.sel = null; render(); } }));
    root.appendChild(dr);
    if (prevSel === ui.sel) dr.scrollTop = sc;
  }
  root.setAttribute("data-sel", ui.sel || "");
  root.style.minHeight = "";
  lastSig = sig();
}

/* ---------------- API pública ---------------- */
DC.mount = function (container) {
  if (!container) return;
  if (!root || root.parentNode !== container) {
    container.innerHTML = "";
    root = h("div", { cls: "dc" });
    container.appendChild(root);
    root.addEventListener("focusout", function (ev) {
      if (!pending) return;
      var to = ev.relatedTarget;
      if (to && root.contains(to)) return;
      setTimeout(function () { if (pending) render(); }, 0);
    });
  }
  render();
};
DC.refresh = function () {
  if (!root || !document.body.contains(root)) return;
  if (sig() === lastSig) return;
  var ae = document.activeElement;
  if (ae && root.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.type !== "checkbox") { pending = true; return; }
  render();
};
DC.render = render;
/* Crea la ficha del proceso cuando se da de alta un proyecto en la solapa PROYECTOS del tablero */
DC.crearDesdeTablero = function (tp) {
  if (!tp || !tp.id || !DC.store) return;
  if (list(COL.proy).some(function (p) { return p.origenId === tp.id; })) return;
  var now = Date.now();
  put(COL.proy, { id: nid("cp"), nombre: tp.name || "Proyecto", clienteId: null, clienteNombre: tp.cliente || "", origen: "ingenieria", origenId: tp.id,
                  ingresoEn: "ingenieria", creado: now, creadoPor: me(), actualizado: now, etapas: {}, finalizado: false });
  DC.refresh();
};
docOn("keydown", function (ev) {
  if (ev.key === "Escape" && ui.sel && root && document.body.contains(root) && !document.querySelector(".dc-mo")) { ui.sel = null; render(); }
});

DC.DIAS_ALERTA = 15;
DC.mount(container);
return {
  refresh: function () { DC.refresh(); },
  destroy: function () {
    _listeners.forEach(function (l) { document.removeEventListener(l[0], l[1]); });
    document.querySelectorAll(".dc-mo").forEach(function (m) { m.remove(); });
    styleEl.remove(); container.innerHTML = ""; root = null;
  }
};
}
