import { StrictMode, useEffect, useRef, useState } from "react";
import { CIDADES, SUGESTOES, cidadePorSlug, type Cidade } from "./cidades";
import { AsciiMapa, type Grupo } from "./ascii";
import MAPAS from "./mapas.json";
import { Md } from "./md";
import { Dados } from "./dados";
import { ProvedorConta, useConta, Entrar } from "./conta";

const GRUPOS_AMREC: Grupo[] = Object.entries(MAPAS.amrec).map(([id, aneis]) => ({ id, aneis }));
const grupoCidade = (ibge: number): Grupo[] => { const m = (MAPAS.cidades as Record<string, { aneis: number[][][] }>)[String(ibge)]; return m ? [{ id: String(ibge), aneis: m.aneis }] : []; };
const aspectoCidade = (ibge: number) => (MAPAS.cidades as Record<string, { aspecto: number }>)[String(ibge)]?.aspecto ?? 1;
import { createRoot } from "react-dom/client";
import "./estilo.css";
import { Acervo, Admin, MeusPedidos, api } from "./paginas";
import { Cobrancas, ConectarAgente } from "./cobranca";

type Municipio = { ibge: number; nome: string; uf: string; dados: boolean; anos?: number[] };
type Registro = { fonte_id: string; ano: number; numero: string | null; entidade: string; credor_nome: string | null; historico: string | null; pago: number };
type Investigacao = {
  investigacao_id: string;
  pedido_id: string | null;
  resumo: string;
  resultado: {
    totais: { pago: number; empenhado: number; liquidado: number; empenhos: number; saldo_a_pagar: number };
    por_ano: { ano: number; pago: number; empenhos: number }[];
    maiores_credores: { credor_nome: string; pago: number; empenhos: number }[];
    registros: Registro[];
    fontes: { origem: string; concluido_em: string | null; linhas: number | null; total_esperado: number | null; observacoes: string | null }[];
    consulta_sql: string;
    parametros: unknown[];
    avisos: string[];
  };
  lacunas: { codigo: string; descricao: string; documento_sugerido: string }[];
  rascunho: { assunto: string; texto: string } | null;
  proxima_etapa: string;
  interpretacao: { rotulo: string | null; palavras: string[]; anos: number[] };
};

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function useRota() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => { setH(location.hash); scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return h.replace(/^#\/?/, "").split("/");
}

function Bandeira({ c, tamanho = "m" }: { c: Cidade; tamanho?: "p" | "m" | "g" }) {
  const [falhou, setFalhou] = useState(false);
  if (c.bandeira && !falhou) return <img className={`bandeira ${tamanho}`} src={c.bandeira} alt={`Bandeira de ${c.nome}`} onError={() => setFalhou(true)} />;
  return (
    <span className={`bandeira ${tamanho} faixas`} role="img" aria-label={`Cores de ${c.nome}`}>
      {c.cores.map((cor, i) => <i key={i} style={{ background: cor }} />)}
    </span>
  );
}

const tema = (c: Cidade) => ({ "--c1": c.cores[0], "--c2": c.cores[1], "--c3": c.cores[2], "--c-texto": c.texto }) as React.CSSProperties;

function App() {
  const [municipios, setMunicipios] = useState<Municipio[]>([]);
  const rota = useRota();
  useEffect(() => { api<Municipio[]>("/api/municipios").then(setMunicipios).catch(() => {}); }, []);
  const cidade = rota[0] === "cidade" ? cidadePorSlug(rota[1]) : undefined;
  const capa = !rota[0] || !!cidade;

  return (
    <div className="app" style={cidade ? tema(cidade) : undefined}>
      <header className={`topo ${capa ? "sobre-capa" : ""}`}>
        <a className="marca" href="#/">Sentinela</a>
        <nav className="menu">
          <a href="#/pedidos" className={rota[0] === "pedidos" ? "ativo" : ""}>Pedidos</a>
          <a href="#/cobrancas" className={rota[0] === "cobrancas" ? "ativo" : ""}>Cobranças</a>
          <a href="#/acervo" className={rota[0] === "acervo" ? "ativo" : ""}>Acervo</a>
          <a href="#/dados" className={`em-casa ${rota[0] === "dados" ? "ativo" : ""}`}>Use no seu computador</a>
          <a href="#/agente" className={rota[0] === "agente" ? "ativo" : ""}>Agente</a>
          <BotaoConta />
        </nav>
      </header>
      <main className={capa ? "largo" : ""}>
        {rota[0] === "pedidos" && <MeusPedidos key={rota[1] ?? "lista"} abrir={rota[1]} />}
        {rota[0] === "acervo" && <Acervo />}
        {rota[0] === "cobrancas" && <Cobrancas key={rota.join("/")} rota={rota} />}
        {rota[0] === "agente" && <ConectarAgente />}
        {rota[0] === "dados" && <Dados />}
        {rota[0] === "admin" && <Admin />}
        {!rota[0] && <Inicio municipios={municipios} />}
        {rota[0] === "cidade" && (cidade
          ? <PaginaCidade key={cidade.slug} c={cidade} mun={municipios.find((m) => m.ibge === cidade.ibge)} />
          : <p className="alerta">Cidade não encontrada. <a href="#/">Voltar</a></p>)}
      </main>
      <footer><span>Dados oficiais dos portais de transparência · mapas: IBGE{cidade?.credito ? ` · ${cidade.credito}` : ""}</span><span><a href="#/dados">Pegue os dados da sua cidade</a> · <a href="#/admin">Admin</a></span></footer>
    </div>
  );
}

function Inicio({ municipios }: { municipios: Municipio[] }) {
  const [foco, setFoco] = useState<string | null>(null);
  const comDados = (c: Cidade) => municipios.find((m) => m.ibge === c.ibge)?.dados;
  return (
    <>
      <section className="capa">
        <AsciiMapa grupos={GRUPOS_AMREC} aspecto={MAPAS.amrec_aspecto} destaque={foco} />
        <div className="capa-conteudo">
          <p className="mono">Sul de SC · AMREC</p>
          <h1>Para onde vai o dinheiro da sua cidade<span className="cursor">_</span></h1>
        </div>
      </section>
      <section className="lista-cidades" onMouseLeave={() => setFoco(null)}>
        {CIDADES.map((c) => (
          <a key={c.slug} href={`#/cidade/${c.slug}`} className="linha-cidade" onMouseEnter={() => setFoco(String(c.ibge))} onFocus={() => setFoco(String(c.ibge))}>
            <Bandeira c={c} tamanho="p" />
            <span className="nome">{c.nome}</span>
            <span className="mono">{comDados(c) ? "dados" : "em breve"}</span>
          </a>
        ))}
      </section>
    </>
  );
}

function PaginaCidade({ c, mun }: { c: Cidade; mun?: Municipio }) {
  const [pergunta, setPergunta] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [res, setRes] = useState<Investigacao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { recursos } = useConta();
  const [modo, setModo] = useState<"direto" | "agente">("agente");
  useEffect(() => { if (!recursos.ia) setModo("direto"); }, [recursos.ia]);
  const [respostaAgente, setRespostaAgente] = useState<string | null>(null);
  const anos = mun?.anos?.length ? [...mun.anos].sort((a, b) => b - a) : [new Date().getFullYear()];
  const [ano, setAno] = useState<number>(anos[0] ?? new Date().getFullYear());
  useEffect(() => { if (!anos.includes(ano)) setAno(anos[0] ?? ano); }, [mun]); // eslint-disable-line
  const resultadoRef = useRef<HTMLDivElement>(null);

  async function investigar(p = pergunta) {
    if (!p.trim()) return;
    setPergunta(p); setCarregando(true); setErro(null); setRes(null); setAviso(null); setRespostaAgente(null);
    try {
      if (modo === "agente") {
        try {
          const r = await api<{ texto: string }>("/api/agente", { mensagem: `[Município: ${c.nome} (${c.ibge})] ${p}` });
          setRespostaAgente(r.texto);
          return;
        } catch (e) {
          if (!/Nenhum modelo de IA/.test((e as Error).message)) throw e;
          setModo("direto"); // servidor sem IA: cai para a consulta direta
        }
      }
      {
        const r = await api<Investigacao & { precisa_detalhar?: boolean; mensagem?: string }>("/api/investigar", { municipio_ibge: c.ibge, pergunta: p });
        if (r.precisa_detalhar) setAviso(r.mensagem ?? null); else setRes(r);
      }
    } catch (e) { setErro((e as Error).message); } finally {
      setCarregando(false);
      setTimeout(() => resultadoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  return (
    <>
      <section className="capa">
        <AsciiMapa grupos={grupoCidade(c.ibge)} aspecto={aspectoCidade(c.ibge)} />
        <div className="capa-conteudo">
          <div className="identidade"><Bandeira c={c} tamanho="g" /><span className="mono">{c.uf} · IBGE {c.ibge}</span></div>
          <h1>{c.nome}<span className="cursor">_</span></h1>
          <div className="busca">
            <div className="abas" role="tablist">
              <button type="button" role="tab" aria-selected={modo === "agente"} className={modo === "agente" ? "on" : ""} onClick={() => recursos.ia ? setModo("agente") : (location.hash = "#/dados")} title={recursos.ia ? "" : "IA no site: em breve. No seu computador já funciona."}>{recursos.ia ? "IA" : "IA · em breve"}</button>
              <button type="button" role="tab" aria-selected={modo === "direto"} className={modo === "direto" ? "on" : ""} onClick={() => setModo("direto")}>Dados</button>
              <span className="espaco" />
              {anos.length > 1 && anos.map((a) => (
                <button key={a} type="button" className={`ano ${a === ano ? "on" : ""}`} onClick={() => setAno(a)}>{a}</button>
              ))}
            </div>
            <div className="painel">
              <form onSubmit={(e) => { e.preventDefault(); investigar(); }} className="campo">
                <label className="sr" htmlFor="q">Pergunta</label>
                <input id="q" value={pergunta} onChange={(e) => setPergunta(e.target.value)} placeholder="Pergunte sobre os gastos" maxLength={500} autoComplete="off" />
                <button className="enviar" aria-label="Perguntar" disabled={carregando || !pergunta.trim()}>{carregando ? <span className="girando" /> : "↑"}</button>
              </form>
              <ul className="sugestoes">
                {SUGESTOES.slice(0, 6).map((s) => (
                  <li key={s.tema}>
                    <button type="button" disabled={carregando} onClick={() => investigar(s.pergunta(ano))}>
                      <span>{s.pergunta(ano)}</span><span className="mono">{s.tema}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {mun && !mun.dados && <p className="mono claro">dados em preparação</p>}
        </div>
      </section>

      <div ref={resultadoRef} className="ancora">
        {erro && <p className="alerta erro" role="alert">{erro}</p>}
        {aviso && <p className="alerta">{aviso}</p>}
        {carregando && <Carregando nome={c.nome} ia={modo === "agente"} />}
        {respostaAgente && <section className="cartao resposta-ia"><p className="mono">{pergunta}</p><Md texto={respostaAgente} />
          <AcoesResposta c={c} pergunta={pergunta} resposta={respostaAgente} /></section>}
        {res && <Resultado r={res} />}
      </div>
    </>
  );
}

function BotaoConta() {
  const { eu, recarregar } = useConta();
  const [abrir, setAbrir] = useState(false);
  if (eu?.identificado) return <a href="#/pedidos" title={eu.email ?? ""} onClick={(e) => { if (e.altKey) { e.preventDefault(); api("/api/sair", {}).then(() => { recarregar(); }); } }}>{(eu.nome ?? eu.email ?? "conta").split(" ")[0]}</a>;
  return <>
    <a href="#" onClick={(e) => { e.preventDefault(); setAbrir(true); }}>Entrar</a>
    {abrir && <Entrar fechar={() => { setAbrir(false); recarregar(); }} />}
  </>;
}

const ALVOS = [["prefeito", "Prefeito"], ["vereadores", "Vereadores"], ["ouvidoria", "Ouvidoria"], ["controle", "Controle interno"]] as const;

/** Depois da resposta: a IA prepara um pedido LAI ou uma cobrança, salva no usuário, e a pessoa revisa e aprova. */
function AcoesResposta({ c, pergunta, resposta }: { c: Cidade; pergunta: string; resposta: string }) {
  const { exigirLogin } = useConta();
  const [fazendo, setFazendo] = useState<null | "lai" | "cobranca">(null);
  const [escolher, setEscolher] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function acao(tipo: "lai" | "cobranca", alvo?: string) {
    setErro(null); setMsg(null);
    try {
      await exigirLogin();
      setFazendo(tipo); setEscolher(false);
      const r = await api<{ id: string | null; texto: string }>(`/api/acoes/${tipo}`, { municipio_ibge: c.ibge, municipio: c.nome, pergunta, resposta, alvo });
      if (r.id) location.hash = tipo === "lai" ? `#/pedidos/${r.id}` : `#/cobrancas/${r.id}`;
      else setMsg(r.texto);
    } catch (e) { if ((e as Error).message !== "Login cancelado.") setErro((e as Error).message); } finally { setFazendo(null); }
  }

  return (
    <div className="acoes-resposta">
      {fazendo ? <Carregando nome={c.nome} ia texto={fazendo === "lai" ? "preparando o pedido de acesso à informação" : "preparando a cobrança"} /> : <>
        <div className="acoes">
          <button onClick={() => acao("lai")}>Pedir informação (LAI)</button>
          <button className="sec" onClick={() => setEscolher((x) => !x)}>Cobrar representantes</button>
        </div>
        {escolher && <div className="alvos">{ALVOS.map(([id, rot]) => <button key={id} className="sec" onClick={() => acao("cobranca", id)}>{rot}</button>)}</div>}
      </>}
      {msg && <div className="alerta"><Md texto={msg} /></div>}
      {erro && <p className="alerta erro" role="alert">{erro}</p>}
    </div>
  );
}

function Carregando({ nome, ia, texto }: { nome: string; ia: boolean; texto?: string }) {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 120); return () => clearInterval(t); }, []);
  const barra = Array.from({ length: 24 }, (_, i) => ((i + n) % 24 < 6 ? "█" : "░")).join("");
  const etapas = ia ? ["lendo a pergunta", `consultando os empenhos de ${nome}`, "conferindo valores pagos", "escrevendo a resposta"] : [`consultando os empenhos de ${nome}`];
  return <div className="carregando mono"><span>{barra}</span> {texto ?? etapas[Math.min(etapas.length - 1, Math.floor(n / 40))]}…</div>;
}

function Resultado({ r }: { r: Investigacao }) {
  const t = r.resultado.totais;
  const max = Math.max(1, ...r.resultado.por_ano.map((a) => a.pago));
  return (
    <div className="resultado">
      <section className="cartao destaque">
        <p className="rotulo">{r.interpretacao.rotulo ?? "Busca"} · palavras: {r.interpretacao.palavras.slice(0, 6).join(", ") || "—"}{r.interpretacao.anos.length ? ` · ${r.interpretacao.anos.join(", ")}` : ""}</p>
        <p className="numero">{brl(t.pago)}</p>
        <p>pagos em {t.empenhos.toLocaleString("pt-BR")} empenhos. Empenhado: {brl(t.empenhado)} · Liquidado: {brl(t.liquidado)}{t.saldo_a_pagar ? ` · A pagar: ${brl(t.saldo_a_pagar)}` : ""}</p>
        <p className="nota">“Gasto” aqui é o valor efetivamente <strong>pago</strong>. Empenhado é reserva de orçamento e pode ser anulado.</p>
      </section>

      {r.resultado.avisos.length > 0 && <section className="cartao"><h2>Limitações</h2><ul>{r.resultado.avisos.map((a) => <li key={a}>{a}</li>)}</ul></section>}

      {r.resultado.por_ano.length > 0 && (
        <section className="cartao"><h2>Por ano</h2>
          <div className="barras">{r.resultado.por_ano.map((a) => (
            <div key={a.ano} className="barra"><span>{a.ano}</span><div><i style={{ width: `${(a.pago / max) * 100}%` }} /></div><b>{brl(a.pago)}</b></div>
          ))}</div>
        </section>
      )}

      {r.resultado.maiores_credores.length > 0 && (
        <section className="cartao"><h2>Quem recebeu</h2>
          <table><thead><tr><th>Credor</th><th>Pago</th><th>Empenhos</th></tr></thead>
            <tbody>{r.resultado.maiores_credores.map((c) => <tr key={c.credor_nome}><td>{c.credor_nome}</td><td>{brl(c.pago)}</td><td>{c.empenhos}</td></tr>)}</tbody></table>
        </section>
      )}

      <section className="cartao"><h2>Evidências</h2>
        <table><thead><tr><th>Empenho</th><th>Entidade</th><th>Credor</th><th>Histórico</th><th>Pago</th></tr></thead>
          <tbody>{r.resultado.registros.map((x) => (
            <tr key={x.fonte_id}><td>{x.numero}/{x.ano}</td><td>{x.entidade}</td><td>{x.credor_nome}</td><td className="hist">{x.historico}</td><td>{brl(x.pago)}</td></tr>
          ))}</tbody></table>
        <details><summary>Fonte e consulta reproduzível</summary>
          <ul>{r.resultado.fontes.map((f) => <li key={f.origem}>{f.origem} — sincronizado em {f.concluido_em} — {f.linhas}/{f.total_esperado} registros{f.observacoes ? ` (${f.observacoes})` : ""}</li>)}</ul>
          <pre>{r.resultado.consulta_sql}{"\n-- parâmetros: "}{JSON.stringify(r.resultado.parametros)}</pre>
        </details>
      </section>

      {r.lacunas.length > 0 && (
        <section className="cartao"><h2>O que ainda falta saber</h2>
          <ul>{r.lacunas.map((l) => <li key={l.codigo}><strong>{l.descricao}</strong><br /><span className="nota">Documento a pedir: {l.documento_sugerido}</span></li>)}</ul>
        </section>
      )}

      {r.rascunho && (
        <section className="cartao"><h2>Rascunho do pedido de acesso à informação</h2>
          <p className="nota">Investigação {r.investigacao_id} · pedido {r.pedido_id} · estado: rascunho (não enviado)</p>
          <pre className="lai">{r.rascunho.texto}</pre>
          {r.pedido_id && <p><a className="botao" href={`#/pedidos/${r.pedido_id}`}>Revisar, aprovar e acompanhar este pedido →</a></p>}
        </section>
      )}
      <section className="cartao proxima"><h2>Próxima etapa</h2><p>{r.proxima_etapa}</p>
        <p><a className="botao" href={`#/cobrancas/nova/inv:${r.investigacao_id}`}>Cobrar explicação de uma autoridade →</a></p></section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><ProvedorConta><App /></ProvedorConta></StrictMode>);
