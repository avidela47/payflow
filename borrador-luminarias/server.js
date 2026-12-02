// Herramienta chica y descartable para cargar/limpiar de cero Luminarias,
// Componentes y Recetas, con los MISMOS nombres de campo que PayFlow
// (src/models/Luminaria.ts, Componente.ts, Receta.ts) para que después
// migrar a PayFlow sea copiar estas 3 colecciones tal cual.
//
// Corre local, sin login, sin Next.js. Apunta a la base "payflow_borrador"
// (mismo cluster de Mongo que PayFlow, base separada) — ahí ya están los
// Componentes clonados de producción.
require("dotenv").config({ path: __dirname + "/config.env" });
const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");

const PORT = process.env.PORT || 4000;
const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Falta MONGODB_URI en .env");
  process.exit(1);
}

const LUMINARIA_ORIGENES = ["FABRICADA", "IMPORTADA", "NACIONAL"];
const COMPONENTE_UNIDADES = [
  "UNIDAD", "METRO", "METRO_LINEAL", "KILOGRAMO", "GRAMO",
  "LITRO", "MILILITRO", "ROLLO", "PAR", "JUEGO",
];

const app = express();
app.use(express.json());
app.use(express.static(__dirname + "/public"));

let db;

async function start() {
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  db = client.db(); // usa la base que viene en la URI (payflow_borrador)
  console.log("Conectado a:", db.databaseName);

  // ---------- Luminarias ----------
  app.get("/api/luminarias", async (req, res) => {
    const docs = await db.collection("luminarias").find({}).sort({ codigo: 1, origen: 1 }).toArray();
    res.json(docs);
  });
  app.post("/api/luminarias", async (req, res) => {
    const b = req.body;
    if (!b.codigo || !b.descripcion || !LUMINARIA_ORIGENES.includes(b.origen)) {
      return res.status(400).json({ error: "Faltan campos obligatorios (código, descripción, origen)." });
    }
    const doc = {
      codigo: String(b.codigo).trim().toUpperCase(),
      descripcion: String(b.descripcion).trim(),
      origen: b.origen,
      stockActual: Number(b.stockActual) || 0,
      stockMinimo: Number(b.stockMinimo) || 0,
      precio: Number(b.precio) || 0,
      proveedor: b.proveedor || "",
      notas: b.notas || "",
      tieneReceta: !!b.tieneReceta,
      createdAt: new Date(),
    };
    try {
      const r = await db.collection("luminarias").insertOne(doc);
      res.json({ ...doc, _id: r.insertedId });
    } catch (e) {
      if (e.code === 11000) return res.status(400).json({ error: "Ya existe ese código con ese origen." });
      res.status(500).json({ error: String(e.message || e) });
    }
  });
  app.put("/api/luminarias/:id", async (req, res) => {
    const b = req.body;
    const set = {
      codigo: String(b.codigo).trim().toUpperCase(),
      descripcion: String(b.descripcion).trim(),
      origen: b.origen,
      stockActual: Number(b.stockActual) || 0,
      stockMinimo: Number(b.stockMinimo) || 0,
      precio: Number(b.precio) || 0,
      proveedor: b.proveedor || "",
      notas: b.notas || "",
      tieneReceta: !!b.tieneReceta,
    };
    await db.collection("luminarias").updateOne({ _id: new ObjectId(req.params.id) }, { $set: set });
    res.json({ ok: true });
  });
  app.delete("/api/luminarias/:id", async (req, res) => {
    await db.collection("luminarias").deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  });

  // ---------- Componentes ----------
  app.get("/api/componentes", async (req, res) => {
    const docs = await db.collection("componentes").find({}).sort({ codigo: 1 }).toArray();
    res.json(docs);
  });
  app.post("/api/componentes", async (req, res) => {
    const b = req.body;
    if (!b.codigo || !b.descripcion) {
      return res.status(400).json({ error: "Faltan campos obligatorios (código, descripción)." });
    }
    const doc = {
      codigo: String(b.codigo).trim().toUpperCase(),
      descripcion: String(b.descripcion).trim(),
      unidad: COMPONENTE_UNIDADES.includes(b.unidad) ? b.unidad : "UNIDAD",
      stockActual: Number(b.stockActual) || 0,
      stockMinimo: Number(b.stockMinimo) || 0,
      proveedor: b.proveedor || "",
      precio: Number(b.precio) || 0,
      ubicacion: b.ubicacion || "",
      notas: b.notas || "",
      foto: b.foto || "",
      createdAt: new Date(),
    };
    try {
      const r = await db.collection("componentes").insertOne(doc);
      res.json({ ...doc, _id: r.insertedId });
    } catch (e) {
      if (e.code === 11000) return res.status(400).json({ error: "Ya existe ese código." });
      res.status(500).json({ error: String(e.message || e) });
    }
  });
  app.put("/api/componentes/:id", async (req, res) => {
    const b = req.body;
    const set = {
      codigo: String(b.codigo).trim().toUpperCase(),
      descripcion: String(b.descripcion).trim(),
      unidad: COMPONENTE_UNIDADES.includes(b.unidad) ? b.unidad : "UNIDAD",
      stockActual: Number(b.stockActual) || 0,
      stockMinimo: Number(b.stockMinimo) || 0,
      proveedor: b.proveedor || "",
      precio: Number(b.precio) || 0,
      ubicacion: b.ubicacion || "",
      notas: b.notas || "",
    };
    await db.collection("componentes").updateOne({ _id: new ObjectId(req.params.id) }, { $set: set });
    res.json({ ok: true });
  });
  app.delete("/api/componentes/:id", async (req, res) => {
    await db.collection("componentes").deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  });

  // ---------- Recetas ----------
  app.get("/api/recetas", async (req, res) => {
    const docs = await db.collection("recetas").find({}).sort({ codigo: 1 }).toArray();
    res.json(docs);
  });
  app.post("/api/recetas", async (req, res) => {
    const b = req.body;
    if (!b.codigo || !b.nombre) {
      return res.status(400).json({ error: "Faltan campos obligatorios (código, nombre)." });
    }
    const componentes = Array.isArray(b.componentes)
      ? b.componentes
          .filter((c) => c.componenteId && c.cantidad > 0)
          .map((c) => ({
            componenteId: new ObjectId(c.componenteId),
            codigoComponente: c.codigoComponente,
            descripcionComponente: c.descripcionComponente,
            cantidad: Number(c.cantidad),
          }))
      : [];
    const doc = {
      codigo: String(b.codigo).trim().toUpperCase(),
      nombre: String(b.nombre).trim(),
      version: 1,
      fechaVersion: new Date(),
      activa: b.activa !== false,
      componentes,
      notas: b.notas || "",
      foto: b.foto || "",
      createdAt: new Date(),
    };
    try {
      const r = await db.collection("recetas").insertOne(doc);
      res.json({ ...doc, _id: r.insertedId });
    } catch (e) {
      if (e.code === 11000) return res.status(400).json({ error: "Ya existe esa receta (código)." });
      res.status(500).json({ error: String(e.message || e) });
    }
  });
  app.put("/api/recetas/:id", async (req, res) => {
    const b = req.body;
    const componentes = Array.isArray(b.componentes)
      ? b.componentes
          .filter((c) => c.componenteId && c.cantidad > 0)
          .map((c) => ({
            componenteId: new ObjectId(c.componenteId),
            codigoComponente: c.codigoComponente,
            descripcionComponente: c.descripcionComponente,
            cantidad: Number(c.cantidad),
          }))
      : [];
    const set = {
      codigo: String(b.codigo).trim().toUpperCase(),
      nombre: String(b.nombre).trim(),
      activa: b.activa !== false,
      componentes,
      notas: b.notas || "",
      $inc_version: true,
    };
    delete set.$inc_version;
    await db.collection("recetas").updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: set, $inc: { version: 1 }, $currentDate: { fechaVersion: true } }
    );
    res.json({ ok: true });
  });
  app.delete("/api/recetas/:id", async (req, res) => {
    await db.collection("recetas").deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  });

  app.listen(PORT, () => console.log(`Abrí http://localhost:${PORT}`));
}

start().catch((e) => {
  console.error(e);
  process.exit(1);
});
