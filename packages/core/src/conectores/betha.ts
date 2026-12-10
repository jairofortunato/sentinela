/**
 * Conector Betha (Portal da Transparência Betha Cloud) — porte de projeto antigo (privado)/betha.py.
 *
 * Usa o mesmo acesso anônimo de qualquer visitante (scope transparencia.public, token ~54 min).
 * Pegadinhas herdadas do legado (docs/fontes-municipais.md):
 *  - a API exige sortBy e pagina com ordem INSTÁVEL quando há empates → dividir a consulta por filtros
 *    (ano → entidade → ...) até cada pedaço caber em UMA chamada (≤ 2000 linhas);
 *  - sem allConfigs=true a lista de valores de um filtro vem truncada em 5;
 *  - campos usados só como filtro não voltam no registro → repor.
 * Só usa fetch: roda em Node (scripts/) e, no futuro, num Workflow.
 */
import { mascararCpf } from "../seguranca.ts";
import { centavos, documentoSeguro } from "./epublica.ts";

export const BETHA_VERSAO = "0.2.0";
const API = "https://api.transparencia.betha.cloud/transparencia/api";
const OAUTH = "https://plataforma-oauth.betha.cloud/auth/oauth2/authorize";
const CLIENT_ID = "91a97459-f1d8-4b29-b5fa-2e51d1692623"; // cliente público do portal
const REDIRECT = "https://transparencia.betha.cloud/auth-callback.html";
const UA = "Mozilla/5.0 (sentinela-dados-abertos)";
export const BETHA_PAGINA = 2000;

export const CONSULTA_EMPENHOS = 34845; // Execução Detalhada de Despesas (Criciúma)

type Filtros = Record<string, string[]>;
const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ClienteBetha {
  private token: string | null = null;
  private expira = 0;
  private readonly ctx: string;
  private camposCache = new Map<number, { key: string; type: string }[]>();
  private valoresCache = new Map<string, string[] | null>();
  chamadas = 0;

  readonly portal: string;
  private readonly pausaMs: number;
  private readonly log: (s: string) => void;

  constructor(portal: string, pausaMs = 300, log: (s: string) => void = () => {}) {
    this.portal = portal;
    this.pausaMs = pausaMs;
    this.log = log;
    this.ctx = btoa(JSON.stringify({ portal }));
  }

  private async novoToken(): Promise<void> {
    const qs = new URLSearchParams({
      client_id: CLIENT_ID, response_type: "token", redirect_uri: REDIRECT, scope: "transparencia.public", access_mode: "anonymous",
    });
    const r = await fetch(`${OAUTH}?${qs}`, { redirect: "manual", headers: { "User-Agent": UA } });
    const loc = r.headers.get("location") ?? "";
    const frag = new URLSearchParams(loc.split("#")[1] ?? "");
    const t = frag.get("access_token");
    if (!t) throw new Error(`não consegui token anônimo da Betha (HTTP ${r.status})`);
    this.token = t;
    this.expira = Date.now() + (Number(frag.get("expires_in") ?? 3000) - 120) * 1000;
  }

  async req(metodo: "GET" | "POST", caminho: string, corpo?: unknown, params?: Record<string, string | number>): Promise<any> {
    const url = `${API}/${caminho}${params ? `?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}` : ""}`;
    let ultimo = "?";
    for (let i = 0; i < 5; i++) {
      if (!this.token || Date.now() > this.expira) await this.novoToken();
      try {
        this.chamadas++;
        const r = await fetch(url, {
          method: metodo, signal: AbortSignal.timeout(120_000),
          body: metodo === "POST" ? JSON.stringify(corpo ?? {}) : undefined,
          headers: {
            Authorization: `Bearer ${this.token}`, "App-Context": this.ctx, Accept: "application/json", "User-Agent": UA,
            ...(metodo === "POST" ? { "Content-Type": "application/json" } : {}),
          },
        });
        if (r.ok) { await dorme(this.pausaMs); return await r.json(); }
        ultimo = `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`;
        if (r.status === 401) this.token = null;
        else if ([429, 500, 502, 503, 504].includes(r.status)) await dorme(3000 * (i + 1));
        else throw new Error(`${metodo} ${caminho}: ${ultimo}`);
      } catch (e) {
        if ((e as Error).message.startsWith(`${metodo} ${caminho}`)) throw e;
        ultimo = String(e);
        await dorme(3000 * (i + 1));
      }
    }
    throw new Error(`falhou 5x: ${metodo} ${caminho} (${ultimo})`);
  }

  /** Todas as consultas do menu do portal (o número da consulta de empenhos muda de portal para portal). */
  async catalogo(): Promise<{ id: number; titulo: string; caminho: string }[]> {
    const out: { id: number; titulo: string; caminho: string }[] = [];
    const andar = (m: any, cam: string[]) => {
      const p = [...cam, m?.nome ?? ""];
      for (const c of m?.consultas ?? []) out.push({ id: c.id, titulo: c.titulo ?? "", caminho: p.filter(Boolean).join(" > ") });
      for (const s of m?.subMenus ?? []) andar(s, p);
    };
    for (const m of (await this.req("GET", "menu")) ?? []) andar(m, []);
    return out;
  }

  async campos(consulta: number) {
    if (!this.camposCache.has(consulta)) {
      const fs: any[] = await this.req("GET", `consulta/${consulta}/filtros`);
      this.camposCache.set(consulta, fs.map((f) => ({ key: f.key, type: f.type })).filter((f) => f.key));
    }
    return this.camposCache.get(consulta)!;
  }

  async atualizadoEm(consulta: number): Promise<string | null> {
    try { return await this.req("GET", `data-hora-atualizacao-consulta/${consulta}`); } catch { return null; }
  }

  private async busca(consulta: number, filtros: Filtros, offset: number, limit: number, sort: string) {
    return this.req("POST", `busca-textual/${consulta}`, filtros, { sortBy: sort, sortDirection: "ASC", offset, limit, hiperlink: "false" });
  }

  async contar(consulta: number, filtros: Filtros, sort: string): Promise<number> {
    return (await this.busca(consulta, filtros, 0, 1, sort)).totalHits ?? 0;
  }

  async valores(consulta: number, campo: string): Promise<string[] | null> {
    const chave = `${consulta}:${campo}`;
    if (!this.valoresCache.has(chave)) {
      try {
        const base = `busca-textual/${consulta}/filtro/${campo}`;
        let r = await this.req("GET", `${base}/MIN`, undefined, { allConfigs: "true", limit: 1000 });
        let vals: string[] = (r.buckets ?? []).map((b: any) => b.id);
        const total = r.count || vals.length;
        while (r.hasNext && r.afterKey && vals.length < total) {
          r = await this.req("POST", `${base}/mais`, { query: null, ignore: vals, afterKey: [r.afterKey] });
          const novos = (r.buckets ?? []).map((b: any) => b.id).filter((v: string) => !vals.includes(v));
          if (!novos.length) break;
          vals = vals.concat(novos);
        }
        this.valoresCache.set(chave, vals.length < total ? null : vals);
      } catch (e) {
        this.log(`aviso: não consegui listar valores de ${campo}: ${(e as Error).message}`);
        this.valoresCache.set(chave, null);
      }
    }
    return this.valoresCache.get(chave)!;
  }

  /**
   * Todos os registros de um ano, sem perder nem repetir linhas. Devolve também a contagem que a
   * própria API informa para o ano inteiro, para validar a coleta.
   */
  async registrosDoAno(consulta: number, ano: number, particao = ["nomeEntidade"]): Promise<{ linhas: Record<string, unknown>[]; esperado: number; avisos: string[] }> {
    const cs = await this.campos(consulta);
    const keys = new Set(cs.map((c) => c.key));
    const campoAno = ["ano", "anoExercicio"].find((k) => keys.has(k));
    if (!campoAno) throw new Error(`consulta ${consulta} não tem campo de ano (ano/anoExercicio)`);
    return this.registros(consulta, { [campoAno]: [String(ano)] }, particao, campoAno);
  }

  /**
   * Todos os registros que casam com um filtro base (ex.: { competencia: ["03/2025"] }), sem perder nem repetir linhas.
   * `ordem` precisa ser um campo existente; `particao` lista campos usados para dividir pedaços grandes.
   */
  async registros(consulta: number, base: Filtros, particao: string[], ordem?: string): Promise<{ linhas: Record<string, unknown>[]; esperado: number; avisos: string[] }> {
    const cs = await this.campos(consulta);
    const keys = new Set(cs.map((c) => c.key));
    const sort = ordem ?? Object.keys(base)[0] ?? cs[0]!.key;
    const fina = cs.find((c) => c.type === "String" && !particao.includes(c.key) && !(c.key in base) && !/cpf|cnpj/i.test(c.key))?.key;
    const resto0 = particao.filter((k) => keys.has(k));
    const vistos = new Set<string>();
    const linhas: Record<string, unknown>[] = [];
    const avisos: string[] = [];
    const esperado = await this.contar(consulta, base, sort);

    const adiciona = (hits: any[], filtros: Filtros) => {
      for (const h of hits) {
        if (vistos.has(h.id)) continue;
        vistos.add(h.id);
        const row: Record<string, unknown> = { _id: h.id, ...achatar(h.sourceAsMap ?? {}) };
        for (const [k, v] of Object.entries(filtros)) if (v.length === 1 && row[k] == null) row[k] = v[0];
        linhas.push(row);
      }
    };
    // Dividir por valores perde linhas com o campo vazio ou grafia que o filtro não casa. O complemento
    // pagina o bloco inteiro por várias ordenações e une por id até a contagem fechar.
    const complemento = async (filtros: Filtros, n: number, antes: number) => {
      const ordens = [...new Set([fina, "numeroEmpenho", "dataEmpenho", "valorEmpenho", "credor.nomeCredor", "nomeServidor", "objeto", "numero", sort].filter((k): k is string => !!k && keys.has(k)))];
      for (const ord of ordens) {
        if (linhas.length - antes >= n) return;
        for (let off = 0; off < n; off += BETHA_PAGINA) adiciona((await this.busca(consulta, filtros, off, BETHA_PAGINA, ord)).hits ?? [], {});
        this.log(`  complemento ${JSON.stringify(filtros)} por ${ord}: ${linhas.length - antes}/${n}`);
      }
    };

    const particiona = async (filtros: Filtros, resto: string[]): Promise<void> => {
      const n = await this.contar(consulta, filtros, sort);
      if (n === 0) return;
      const antes = linhas.length;
      let hits: any[] | null = null;
      if (n <= BETHA_PAGINA) hits = (await this.busca(consulta, filtros, 0, n, sort)).hits ?? [];
      // atalho por ordenação fina só no último nível: campos de partição (ex.: nomeEntidade) não voltam no registro
      else if (n <= BETHA_PAGINA * 10 && fina && !resto.length) {
        const tent: any[] = [];
        for (let off = 0; off < n; off += BETHA_PAGINA) tent.push(...((await this.busca(consulta, filtros, off, BETHA_PAGINA, fina)).hits ?? []));
        if (new Set(tent.map((h) => h.id)).size === n) hits = tent;
      }
      if (!hits) {
        const vals = resto.length ? await this.valores(consulta, resto[0]!) : null;
        if (vals) {
          for (const v of vals) await particiona({ ...filtros, [resto[0]!]: [v] }, resto.slice(1));
          if (linhas.length - antes < n) await complemento(filtros, n, antes);
          return;
        }
        avisos.push(`pedaço ${JSON.stringify(filtros)} com ${n} linhas não pôde ser dividido; paginado (pode haver falhas)`);
        hits = [];
        for (let off = 0; off < n; off += BETHA_PAGINA) hits.push(...((await this.busca(consulta, filtros, off, BETHA_PAGINA, fina ?? sort)).hits ?? []));
      }
      adiciona(hits, filtros);
      this.log(`  ${JSON.stringify(filtros)}: ${n} → acumulado ${linhas.length}/${esperado}`);
    };
    await particiona(base, resto0);
    return { linhas, esperado, avisos };
  }
}

/** {credor:{nomeCredor:"X"}} → {"credor.nomeCredor":"X"} (mesmo formato das tabelas do legado). */
export function achatar(o: Record<string, unknown>, p = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(out, achatar(v as Record<string, unknown>, `${p}${k}.`));
    else out[`${p}${k}`] = v;
  }
  return out;
}

const txt = (v: unknown): string | null => (v == null || v === "" ? null : String(v).trim() || null);

/** Linha da consulta 34845 → modelo prata (mesmo mapeamento do importador do projeto antigo (privado)). */
export function mapearEmpenhoBetha(r: Record<string, unknown>) {
  const data = txt(r["dataEmpenho"]);
  const nome = txt(r["credor.nomeCredor"]);
  return {
    fonte_id: String(r["_id"]),
    entidade: txt(r["nomeEntidade"]) ?? "(não informada na fonte)",
    ano: Number(r["anoExercicio"] ?? r["ano"]) || (data ? Number(data.slice(0, 4)) : 0),
    numero: txt(r["numeroEmpenho"]),
    data_empenho: data,
    credor_nome: nome ? mascararCpf(nome) : null,
    credor_doc: documentoSeguro(r["credor.cnpjCpfCredor"]),
    historico: txt(r["historicoEmpenho"]),
    elemento: txt(r["descricaoElemento"]),
    funcao: txt(r["descricaoFuncao"]),
    subfuncao: txt(r["descricaoSubfuncao"]),
    programa: txt(r["descricaoPrograma"]),
    recurso: txt(r["descricaoRecurso"]),
    numero_licitacao: txt(r["licitacao.numeroLicitacao"]),
    numero_contrato: txt(r["contrato.numero"]),
    valor_empenhado: centavos(r["valorEmpenho"]),
    valor_liquidado: centavos(r["valorLiquidadoEmpenho"]),
    valor_pago: centavos(r["valorPagoEmpenho"]),
    saldo_a_pagar: centavos(r["saldoAPagar"]),
  };
}
export type EmpenhoBetha = ReturnType<typeof mapearEmpenhoBetha>;
