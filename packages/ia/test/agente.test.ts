/** O laço de agente funciona com qualquer provedor: aqui um provedor FALSO, determinístico, sem rede. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bancoTeste, semearFicticio } from "../../core/test/ajuda.ts";
import { criarAgente, FERRAMENTAS, provedorDoAmbiente, type Passo, type Provedor } from "../src/index.ts";

function provedorRoteiro(roteiro: ((ultimo: string) => Omit<Passo, "uso" | "modelo">)[]): Provedor & { vistos: string[] } {
  const vistos: string[] = [];
  return {
    nome: "falso", modelo: "roteiro-1", preco: { entrada_usd_m: 1, saida_usd_m: 2 }, vistos,
    novaSessao() {
      let i = 0;
      const passo = (ultimo: string): Passo => { vistos.push(ultimo); return { ...roteiro[i++]!(ultimo), uso: { entrada: 100, saida: 10 }, modelo: "roteiro-1" }; };
      return {
        async enviarMensagem(t) { return passo(t); },
        async enviarResultados(r) { return passo(r.map((x) => (x.erro ? "ERRO " : "") + x.conteudo).join("\n")); },
      };
    },
  };
}

test("nenhuma ferramenta do agente aprova, envia ou protocola", () => {
  const nomes = FERRAMENTAS.map((f) => f.nome).join(" ");
  assert.doesNotMatch(nomes, /aprovar|enviar|protocol|publicar|tarefa/);
});

test("laço: ferramenta → resultado → resposta; custo registrado; dono vem do servidor", async () => {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const p = provedorRoteiro([
    () => ({ texto: "", parada: "ferramentas", chamadas: [{ id: "c1", nome: "buscar_gastos", argumentos: { municipio_ibge: 4204608, palavras: ["show"], anos: [2025] } }] }),
    (r) => ({ texto: `Resposta: ${r.match(/Total pago: [^ ]+ [^ ]+/)?.[0]}`, parada: "fim", chamadas: [] }),
  ]);
  const conversar = criarAgente({ provedor: p, banco });
  const r = await conversar("u_alice", "quanto em shows 2025?");
  assert.match(r.texto, /Total pago: R\$ 65\.000,00/);
  assert.deepEqual(r.ferramentas_usadas, ["buscar_gastos"]);
  const [uso] = db.prepare("SELECT usuario_id, modelo, tokens_entrada, custo_micro_usd FROM uso_ia").all() as { usuario_id: string; modelo: string; tokens_entrada: number; custo_micro_usd: number }[];
  assert.equal(uso!.usuario_id, "u_alice");
  assert.equal(uso!.tokens_entrada, 200);
  assert.equal(uso!.custo_micro_usd, 200 * 1 + 20 * 2);
});

test("erro de ferramenta volta ao modelo como erro (não derruba a conversa)", async () => {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const p = provedorRoteiro([
    () => ({ texto: "", parada: "ferramentas", chamadas: [{ id: "c1", nome: "buscar_gastos", argumentos: { municipio_ibge: 3550308 } }] }),
    (r) => ({ texto: r.startsWith("ERRO") ? "Esse município não está coberto." : "?", parada: "fim", chamadas: [] }),
  ]);
  const r = await criarAgente({ provedor: p, banco })("u", "e São Paulo?");
  assert.equal(r.texto, "Esse município não está coberto.");
});

test("preparar_cobranca pelo agente cria só rascunho, com link de aprovação", async () => {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const p = provedorRoteiro([
    () => ({ texto: "", parada: "ferramentas", chamadas: [{ id: "c1", nome: "criar_investigacao", argumentos: { municipio_ibge: 4204608, pergunta: "shows 2025", anos: [2025] } }] }),
    (r) => ({ texto: "", parada: "ferramentas", chamadas: [{ id: "c2", nome: "preparar_cobranca", argumentos: {
      orgao_id: "4204608:prefeitura", cargo: "prefeito", motivo: "esclarecimento_gasto", investigacao_id: /Investigação (\S+)/.exec(r)![1] } }] }),
    (r) => ({ texto: r, parada: "fim", chamadas: [] }),
  ]);
  const r = await criarAgente({ provedor: p, banco })("u_alice", "quero cobrar o prefeito sobre os shows");
  assert.match(r.texto, /Rascunho de cobrança cob_\w+ criado/);
  assert.match(r.texto, /#\/cobrancas\/cob_/);
  const [c] = db.prepare("SELECT estado, dono_id FROM cobrancas").all() as { estado: string; dono_id: string }[];
  assert.deepEqual({ ...c }, { estado: "rascunho", dono_id: "u_alice" });
});

test("configuração por ambiente", () => {
  assert.equal(provedorDoAmbiente({}), null);
  assert.equal(provedorDoAmbiente({ SENTINELA_IA_PROVEDOR: "ollama", SENTINELA_IA_MODELO: "qwen2.5" })!.modelo, "qwen2.5");
  assert.equal(provedorDoAmbiente({ ANTHROPIC_API_KEY: "sk-teste" })!.modelo, "claude-opus-5-5");
  assert.throws(() => provedorDoAmbiente({ SENTINELA_IA_PROVEDOR: "openai-compativel" }), /SENTINELA_IA_URL/);
});
