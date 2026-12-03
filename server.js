import http from "node:http"
import { readFile } from "node:fs/promises"
import { classificar } from "./src/classificacao.js"
import { responder, obterContexto } from "./src/resposta.js"

const PORTA = process.env.PORTA ?? 3000
const LIMITE_TEXTO = 1000

if (!process.env.OPENROUTER_API_KEY && !process.env.LLM_URL?.includes("localhost")) {
  console.warn("Aviso: OPENROUTER_API_KEY não definida. Copie .env.example para .env.")
}

const pagina = await readFile(new URL("./public/index.html", import.meta.url))

const servidor = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    return res.end(pagina)
  }

  if (req.method === "POST" && req.url === "/api/chamado") {
    let dados
    try {
      dados = JSON.parse(await lerCorpo(req))
    } catch (erro) {
      return enviarJSON(res, 400, { erro: "Envie um corpo JSON válido." })
    }

    const { sessao, texto } = dados ?? {}
    if (typeof sessao !== "string" || !sessao.trim() || typeof texto !== "string" || !texto.trim()) {
      return enviarJSON(res, 400, { erro: "Envie sessao e texto." })
    }
    if (texto.length > LIMITE_TEXTO) {
      return enviarJSON(res, 400, { erro: `Texto acima de ${LIMITE_TEXTO} caracteres.` })
    }

    try {
      const contexto = obterContexto(sessao)
      const triagem = await classificar(texto, contexto)
      console.log(`[memória] anterior: ${contexto.anterior?.grupos.join(",") || "nenhum"} | atual: ${triagem.grupos.join(",") || "nenhum"} | nível: ${triagem.nivel}`)
      const resultado = await responder(sessao, texto, triagem)
      console.log(`[pedido] ${triagem.intencao}/${triagem.grupos.join(",")}: ${triagem.resumo}`)
      return enviarJSON(res, 200, {
        triagem,
        resposta: resultado.texto,
        origem: resultado.origem,
      })
    } catch (erro) {
      console.error(erro.message)
      return enviarJSON(res, 502, { erro: "Não consegui concluir o pedido agora. Tente novamente em instantes." })
    }
  }

  res.writeHead(404).end()
})

servidor.listen(PORTA, () => {
  console.log(`Personal Virtual rodando em http://localhost:${PORTA}`)
})

function lerCorpo(req) {
  return new Promise((ok, falha) => {
    let corpo = ""
    req.on("data", (parte) => (corpo += parte))
    req.on("end", () => ok(corpo))
    req.on("error", falha)
  })
}

function enviarJSON(res, status, objeto) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" })
  res.end(JSON.stringify(objeto))
}