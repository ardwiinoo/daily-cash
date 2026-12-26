// Stands in for the AI service in the end-to-end suite. Synthetic answers only; it listens on this machine only.
import { createServer } from "node:http";

const json = (res, status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

createServer((req, res) => {
  if (req.method === "GET") return json(res, 200, { data: ["rusak", "uji"].map((id) => ({ id, modalities: { input: ["text", "image"] } })) });
  const parts = [];
  req.on("data", (c) => parts.push(c)).on("end", () => {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (body.model === "rusak") return json(res, 500, { error: { message: "rusak" } });
    const url = body.messages[1].content[1].image_url.url;
    if (!url.startsWith("data:image/jpeg;base64,/9j/")) return json(res, 400, { error: { code: "bad_request" } });
    const answer = { total: "Rp 45.000,00", tanggal: "12/12/2026", toko: "Toko Uji", keyakinan: "tinggi" };
    setTimeout(() => json(res, 200, { choices: [{ message: { content: JSON.stringify(answer) }, finish_reason: "stop" }] }), 200);
  });
}).listen(3998, "127.0.0.1");
