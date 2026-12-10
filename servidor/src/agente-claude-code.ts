/**
 * "IA = Claude Code": usa o `claude` instalado na máquina (login da assinatura do próprio usuário, sem chave de API)
 * como agente do Sentinela. Cada mensagem roda `claude -p` com o servidor MCP do Sentinela (mcp/) e NENHUMA outra
 * ferramenta: sem terminal, sem arquivos, sem web. O MCP fala com esta mesma API usando um token do cidadão
 * com escopos `ler` e `preparar` (nunca `executar`; aprovar nunca é de agente).
 *
 * Ativar: SENTINELA_IA_PROVEDOR=claude-code (opcional: SENTINELA_IA_MODELO=opus|sonnet|haiku, CLAUDE_BIN=/caminho/claude).
 * Só faz sentido rodando LOCALMENTE para você mesmo: cada pergunta gasta da SUA assinatura do Claude.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COMO_PESQUISAR, criarTokenAgente, perfil, type Banco } from "@sentinela/core";

const INSTRUCOES = `Você é a IA do Sentinela, site de fiscalização de gastos públicos de municípios de Santa Catarina.
Responda em português do Brasil, curto e direto, para um cidadão comum.
- Use SEMPRE as ferramentas do Sentinela para buscar números; nunca invente valores. "Gasto" = valor PAGO.
- Cite a fonte (portal, ano, número do empenho) e diga o que não foi possível saber.
- Uma anomalia é pista, nunca acusação: escreva "a explicar", nunca "crime" ou "desvio".
- Não mostre CPF nem dado pessoal de ninguém.
- Você não aprova nem envia nada: só prepara rascunhos, e o cidadão decide na tela.
- A mensagem começa com [Município: nome (código IBGE)]; use esse código nas ferramentas.

${COMO_PESQUISAR}`;

export function criarAgenteClaudeCode(opts: { banco: Banco; urlBase: string; raiz: string; modelo?: string; bin?: string }) {
  const tokens = new Map<string, string>();
  const sessoes = new Map<string, string>();
  const pasta = mkdtempSync(join(tmpdir(), "sentinela-claude-")); // cwd neutro: nenhum CLAUDE.md de projeto
  const bin = opts.bin ?? "claude";

  async function configMcp(usuarioId: string, executar = false) {
    const chave = `${usuarioId}:${executar ? "x" : "p"}`;
    let token = tokens.get(chave);
    if (!token) {
      token = (await criarTokenAgente(opts.banco, usuarioId, executar ? "Claude Code (formulário no Chrome)" : "Claude Code (IA do site, local)",
        executar ? ["ler", "preparar", "executar"] : ["ler", "preparar"])).token;
      tokens.set(chave, token);
    }
    const arq = join(pasta, `mcp-${chave.replace(/[^\w-]/g, "")}.json`);
    writeFileSync(arq, JSON.stringify({ mcpServers: { sentinela: {
      command: process.execPath, args: [join(opts.raiz, "mcp/src/main.ts")],
      env: { SENTINELA_URL: opts.urlBase, SENTINELA_TOKEN: token },
    } } }), { mode: 0o600 });
    return arq;
  }

  function rodar(args: string[], timeout = 240_000) {
    return new Promise<string>((ok, falha) => {
      execFile(bin, args, { cwd: pasta, timeout, maxBuffer: 8 * 1024 * 1024, env: { ...process.env } },
        (erro, stdout, stderr) => (stdout?.trim() ? ok(stdout) : falha(new Error((stderr || erro?.message || "sem saída").slice(0, 400)))));
    });
  }

  /**
   * Abre o formulário oficial no Chrome do cidadão (Claude in Chrome) e preenche nome, e-mail, assunto e texto de um pedido
   * JÁ APROVADO. Não digita CPF, não resolve captcha e NÃO envia: deixa a aba pronta para o cidadão conferir e enviar.
   */
  async function preencher(usuarioId: string, pedidoId: string) {
    const eu = await perfil(opts.banco, usuarioId);
    const tarefa = `Pedido LAI ${pedidoId}, já aprovado pelo cidadão ${eu.nome ?? ""} <${eu.email ?? ""}>.
1. Chame pegar_tarefa_protocolo_lai com pedido_id "${pedidoId}" e leia canal_url, assunto, texto e execucao_id.
2. No Chrome, abra canal_url numa ABA NOVA. Se a página for uma lista/menu, ache o formulário de "pedido de acesso à informação" (e-SIC/SIC) do mesmo site oficial.
3. Preencha: nome = "${eu.nome ?? ""}", e-mail = "${eu.email ?? ""}", assunto e texto do pedido EXATAMENTE como vieram (sem mudar nada). Tipo de manifestação: pedido de informação.
4. NÃO preencha CPF, RG, endereço, senha nem código; NÃO resolva captcha; NÃO clique em Enviar/Registrar. Deixe a aba aberta e pronta.
5. Chame informar_protocolo_lai com o execucao_id e resultado "intervencao", observacao: "Formulário preenchido na aba do Chrome; falta o cidadão digitar CPF/dados, resolver o captcha e clicar em Enviar." Se não conseguir preencher, resultado "falhou" com o motivo.
Responda com uma frase dizendo o que foi preenchido e o que falta.`;
    const args = ["-p", tarefa, "--output-format", "json", "--chrome",
      "--mcp-config", await configMcp(usuarioId, true), "--strict-mcp-config", "--tools", "",
      "--allowedTools", "mcp__sentinela", "mcp__claude-in-chrome", "--setting-sources", "project", "--append-system-prompt", INSTRUCOES];
    if (opts.modelo) args.push("--model", opts.modelo);
    const saida = await rodar(args, 600_000);
    console.log("preencher:", saida.slice(0, 600));
  }

  async function conversar(usuarioId: string, mensagem: string) {
    const args = ["-p", mensagem.slice(0, 20_000), "--output-format", "json",
      "--mcp-config", await configMcp(usuarioId), "--strict-mcp-config",
      "--tools", "WebFetch,WebSearch", "--allowedTools", "mcp__sentinela", "WebFetch", "WebSearch",
      "--setting-sources", "project", "--append-system-prompt", INSTRUCOES];
    if (opts.modelo) args.push("--model", opts.modelo);
    const sid = sessoes.get(usuarioId);
    if (sid) args.push("--resume", sid);

    const saida = await rodar(args).catch((e: Error) => { console.error("claude-code:", e.message); return null; });

    if (!saida) {
      sessoes.delete(usuarioId);
      return { texto: "O Claude Code não respondeu. Confira se o comando `claude` está instalado e logado nesta máquina. A consulta direta aos dados continua funcionando.", status: "erro_ia", custo_usd: 0 };
    }
    try {
      const j = JSON.parse(saida) as { result?: string; session_id?: string; is_error?: boolean; total_cost_usd?: number };
      if (j.session_id) sessoes.set(usuarioId, j.session_id);
      return { texto: j.result || "(sem resposta)", status: j.is_error ? "erro_ia" : "fim", custo_usd: 0 };
    } catch {
      return { texto: saida.slice(0, 4000), status: "fim", custo_usd: 0 };
    }
  }

  return { conversar, preencher };
}
