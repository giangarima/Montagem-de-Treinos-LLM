const URL = process.env.LLM_URL ?? "https://openrouter.ai/api/v1/chat/completions"
const MODELO = process.env.LLM_MODELO ?? "nvidia/nemotron-3-ultra-550b-a55b:free"
const CHAVE = process.env.OPENROUTER_API_KEY ?? ""
const RACIOCINIO = process.env.LLM_RACIOCINIO ?? "desligado"

function configRaciocinio() {
  if (RACIOCINIO === "desligado") return { enabled: false }
  if (RACIOCINIO === "baixo") return { effort: "low" }
  if (RACIOCINIO === "ligado") return { enabled: true }
  throw new Error("LLM_RACIOCINIO deve ser desligado, baixo ou ligado.")
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function tempoRetryAfter(valor) {
  if (!valor) return null
  const segundos = Number(valor)
  if (Number.isFinite(segundos)) return Math.max(0, segundos * 1000)
  const data = Date.parse(valor)
  return Number.isNaN(data) ? null : Math.max(0, data - Date.now())
}

export async function chamarLLM(
  mensagens,
  { temperatura = 0.7, maxTokens = 400, seed } = {}
) {
  const usaOpenRouter = URL.includes("openrouter.ai")
  const raciocinioAtivo = RACIOCINIO !== "desligado"
  const corpo = {
    model: MODELO,
    messages: mensagens,
    temperature: temperatura,
    max_tokens: maxTokens + (usaOpenRouter && raciocinioAtivo ? 1500 : 0),
  }
  if (seed !== undefined) corpo.seed = seed
  if (usaOpenRouter) corpo.reasoning = configRaciocinio()

  let dados
  for (let tentativa = 0; tentativa <= 2; tentativa++) {
    const resposta = await fetch(URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CHAVE}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(60_000),
    })

    if (resposta.ok) {
      dados = await resposta.json()
      break
    }

    const deveTentarNovamente = resposta.status === 429 || resposta.status >= 500
    const detalhe = await resposta.text()
    if (!deveTentarNovamente || tentativa === 2) {
      throw new Error(`LLM respondeu ${resposta.status}: ${detalhe}`)
    }

    const aguardo =
      tempoRetryAfter(resposta.headers.get("retry-after")) ?? 2000 * (tentativa + 1)
    console.warn(`[llm] resposta ${resposta.status} nova tentativa em ${aguardo} ms.`)
    await esperar(aguardo)
  }

  const uso = dados.usage ?? {}
  console.log(
    `[tokens] entrada ${uso.prompt_tokens ?? "?"} | saída ${uso.completion_tokens ?? "?"} | modelo ${dados.model ?? MODELO}`
  )

  const texto = dados.choices?.[0]?.message?.content?.trim()
  if (!texto) {
    throw new Error("Resposta vazia do modelo. Use LLM_RACIOCINIO=desligado ou aumente maxTokens.")
  }
  return texto
}