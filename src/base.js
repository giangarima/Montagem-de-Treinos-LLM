import { readdir, readFile } from "node:fs/promises"

const DIRETORIO = new URL("../dados/", import.meta.url)
const cache = new Map()
const NIVEIS = ["iniciante", "intermediario", "avancado"]

export async function listarGrupos() {
  const arquivos = await readdir(DIRETORIO)
  return arquivos
    .filter((arquivo) => arquivo.endsWith(".md"))
    .map((arquivo) => arquivo.slice(0, -3))
    .sort()
}

export async function carregarGrupo(grupo) {
  const grupos = await listarGrupos()
  if (!grupos.includes(grupo)) {
    throw new Error(`Grupo muscular inválido: ${grupo}`)
  }
  if (cache.has(grupo)) return cache.get(grupo)

  const conteudo = await readFile(new URL(`${grupo}.md`, DIRETORIO), "utf8")
  const exercicios = conteudo
    .split(/\r?\n/)
    .filter((linha) => linha.startsWith("- "))
    .map((linha) => {
      const partes = linha.slice(2).split("|").map((parte) => parte.trim())
      if (partes.length !== 4 || !NIVEIS.includes(partes[2])) {
        throw new Error(`Formato inválido na base de exercícios de ${grupo}: ${linha}`)
      }
      return {
        nome: partes[0],
        equipamento: partes[1],
        nivel: partes[2],
        series: partes[3],
      }
    })

  cache.set(grupo, exercicios)
  return exercicios
}

export function filtrarPorNivel(exercicios, nivel) {
  let permitidos
  if (nivel === "intermediario") {
    permitidos = exercicios.filter((exercicio) =>
      ["iniciante", "intermediario"].includes(exercicio.nivel)
    )
  } else if (nivel === "avancado") {
    permitidos = exercicios
  } else {
    permitidos = exercicios.filter((exercicio) => exercicio.nivel === "iniciante")
  }

  return permitidos.length < 3 ? exercicios : permitidos
}

export async function montarBase(grupos, nivel) {
  const blocos = []
  const nomesValidos = []

  for (const grupo of grupos) {
    const exercicios = filtrarPorNivel(await carregarGrupo(grupo), nivel)
    const linhas = exercicios.map((exercicio) => {
      nomesValidos.push(exercicio.nome)
      return `- ${exercicio.nome} | ${exercicio.equipamento} | ${exercicio.nivel} | ${exercicio.series}`
    })
    const nomeGrupo = grupo.charAt(0).toUpperCase() + grupo.slice(1)
    blocos.push(`## ${nomeGrupo}\n${linhas.join("\n")}`)
  }

  return { texto: blocos.join("\n\n"), nomesValidos }
}