// Uso único: copia los Componentes reales de producción (base "payflow")
// a la base de este borrador ("payflow_borrador"), para arrancar con los
// mismos que ya estaban bien. Luminarias y Recetas quedan vacías a
// propósito — eso se carga de cero acá.
require("dotenv").config({ path: __dirname + "/config.env" });
const { MongoClient } = require("mongodb");

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();

  const origen = client.db("payflow");
  const destino = client.db("payflow_borrador");

  const existentes = await destino.collection("componentes").countDocuments();
  if (existentes > 0) {
    console.log(`Borrando ${existentes} componentes viejos en payflow_borrador...`);
    await destino.collection("componentes").deleteMany({});
  }

  const docs = await origen.collection("componentes").find({}).toArray();
  if (docs.length === 0) {
    console.log("No encontré componentes en la base 'payflow' de producción. Revisá el nombre de la base.");
  } else {
    await destino.collection("componentes").insertMany(docs);
    console.log(`Listo: copié ${docs.length} componentes a payflow_borrador.`);
  }

  await client.close();
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
