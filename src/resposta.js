import { chamarLLM } from "./llm.js"
import { listarGrupos, montarBase } from "./base.js"

const conversas = new Map()
const MAX_MENSAGENS = 12
const ultimosTreinos = new Map()

export function obterContexto(sessao) {
  return { historico: [...(conversas.get(sessao) ?? [])], anterior: ultimosTreinos.get(sessao) ?? null }
}

function nomeGrupo(grupo) {
  const nomes = {
    abdomen: "abdômen",
    biceps: "bíceps",
    gluteos: "glúteos",
    triceps: "tríceps",
  }
  return nomes[grupo] ?? grupo
}

function listaGrupos(grupos) {
  return grupos.map(nomeGrupo).join(", ")
}

function guardarTroca(sessao, usuario, assistente) {
  const historico = conversas.get(sessao) ?? []
  historico.push(
    { role: "user", content: usuario },
    { role: "assistant", content: assistente }
  )
  while (historico.length > MAX_MENSAGENS) historico.splice(0, 2)
  conversas.set(sessao, historico)
}

function montarFallback(grupos, exercicios) {
  const blocos = grupos.map((grupo) => {
    const titulo = nomeGrupo(grupo)
    const selecionados = exercicios
      .filter((exercicio) => exercicio.grupo === grupo)
      .slice(0, 3)
    const linhas = selecionados.map(
      (exercicio, indice) => `${indice + 1}. ${exercicio.nome}: ${exercicio.series}`
    )
    return `${titulo}:\n${linhas.join("\n")}`
  })
  return `Treino de ${listaGrupos(grupos)}\n\n${blocos.join("\n\n")}\n\nSugestões gerais ajuste as cargas com orientação profissional.`
}

const AVISO_NIVEL = "Nível não informado: mostrei exercícios para iniciantes. Diga se você é intermediário ou avançado para ajustar."

export function validarSaida(resposta, nomesValidos) {
  const nomes = new Set(nomesValidos.map(normalizarNome))
  const linhas = resposta.match(/^\s*\d+\.\s*(.+?):/gm) ?? []
  return linhas.length > 0 && linhas.every((linha) => {
    const exercicio = linha.match(/^\s*\d+\.\s*(.+?):/)
    return exercicio && nomes.has(normalizarNome(exercicio[1]))
  })
}

function normalizarNome(nome) {
  return nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\*/g, "")
    .trim()
}

export async function responder(sessao, texto, triagem) {
  const gruposDisponiveis = await listarGrupos()
  let textoUsuario = texto
  let resposta
  let origem

  if (triagem.intencao === "fora_do_escopo") {
    resposta = `Posso ajudar somente a montar treinos por grupo muscular. Grupos disponíveis: ${listaGrupos(gruposDisponiveis)}. Se sua pergunta envolve dor ou lesão, procure um profissional qualificado.`
    origem = "fixa"
  } else if (triagem.intencao === "montar_treino" && triagem.grupos.length === 0) {
    resposta = `Qual grupo muscular você quer treinar? Disponíveis: ${listaGrupos(gruposDisponiveis)}.`
    origem = "fixa"
  } else if (triagem.intencao === "duvida_geral" && triagem.grupos.length === 0) {
    resposta = `Sou um assistente que monta sugestões de treino usando exercícios cadastrados por grupo muscular. Você pode pedir, por exemplo, treino de peito. Grupos disponíveis: ${listaGrupos(gruposDisponiveis)}.`
    origem = "fixa"
  } else {
    const { texto: base, nomesValidos } = await montarBase(triagem.grupos, triagem.nivel)
    const SISTEMA = `Você é um assistente de treino de academia.
Monte o treino SOMENTE com exercícios da BASE abaixo.
Escolha de 3 a 4 exercícios por grupo muscular pedido.
Copie o nome do exercício e as séries x repetições exatamente como estão na base.
Respeite o nível do aluno. Comece pelo grupo maior e pelos exercícios compostos.
Se pedirem um exercício que não está na base, diga que não tem.
Se o aluno mencionar dor ou lesão, recomende procurar um profissional.
Não use markdown (sem **, #, ##). Responda curto em texto simples: primeira linha "Treino de X", depois uma linha por grupo no formato "Grupo:", lista numerada "N. Nome: séries" e uma observação final de uma linha.
Exemplo de linha: 1. Puxada frontal na polia: 3 x 10-12
Use sempre dois pontos entre o nome e as séries, nunca travessão.

### BASE
${base}`
    textoUsuario = `[${triagem.intencao} | ${listaGrupos(triagem.grupos)} | ${triagem.nivel}] ${texto}`
    resposta = await chamarLLM(
      [
        { role: "system", content: SISTEMA },
        ...(conversas.get(sessao) ?? []),
        { role: "user", content: textoUsuario },
      ],
      { temperatura: 0.3, maxTokens: 500 }
    )

    if (validarSaida(resposta, nomesValidos)) {
      origem = "llm"
    } else {
      console.warn("[validação] resposta fora da base")
      const exercicios = []
      for (const grupo of triagem.grupos) {
        const { texto: textoGrupo } = await montarBase([grupo], triagem.nivel)
        for (const linha of textoGrupo.split(/\r?\n/)) {
          const partes = linha.match(/^- (.+?) \| .+? \| .+? \| (.+)$/)
          if (partes) exercicios.push({ grupo, nome: partes[1], series: partes[2] })
        }
      }
      resposta = montarFallback(triagem.grupos, exercicios)
      origem = "fallback"
    }
  }

  if ((origem === "llm" || origem === "fallback") && triagem.nivel === "nao_informado") {
    resposta += `\n\n${AVISO_NIVEL}`
  }

  if ((origem === "llm" || origem === "fallback") && triagem.grupos.length > 0) {
    ultimosTreinos.set(sessao, { ...triagem, grupos: [...triagem.grupos] })
  }
  guardarTroca(sessao, textoUsuario, resposta)
  return { texto: resposta, origem }
}