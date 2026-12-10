import { useEffect, useState } from "react";
import { useConta } from "./conta";

export async function api<T>(caminho: string, corpo?: unknown, token?: string): Promise<T> {
  const h: Record<string, string> = {};
  if (corpo) h["content-type"] = "application/json";
  if (token) h["authorization"] = `Bearer ${token}`;
  const r = await fetch(caminho, { method: corpo ? "POST" : "GET", headers: h, body: corpo ? JSON.stringify(corpo) : undefined, credentials: "same-origin" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { erro?: string }).erro ?? `Erro ${r.status}`);
  return j as T;
}

const ESTADO: Record<string, string> = {
  rascunho: "Rascunho", aguardando_revisao: "Em revisão", aprovado: "Aprovado (falta protocolar)", aguardando_envio: "Aguardando envio",
  preenchendo_formulario: "Seu agente está preenchendo", aguardando_intervencao_humana: "O agente precisa de você",
  protocolo_pendente_confirmacao: "Confirme o protocolo",
  protocolado: "Protocolado", aguardando_resposta: "Aguardando resposta", prazo_prorrogado: "Prazo prorrogado",
  respondido_integralmente: "Respondido", respondido_parcialmente: "Respondido em parte", indeferido: "Negado",
  prazo_vencido: "Prazo vencido", recurso_em_preparacao: "Recurso em preparação", recurso_protocolado: "Recurso protocolado", encerrado: "Encerrado",
};
const AVAL: Record<string, string> = {
  atendido: "Atendido", parcial: "Parcial", nao_atendido: "Não atendido", indeferido: "Negado", ilegivel: "Ilegível", contraditorio: "Contraditório", revisar: "Conferir",
};
const hoje = () => new Date().toLocaleDateString("sv-SE");

type PedidoResumo = { id: string; estado: string; assunto: string; protocolo: string | null; prazo_em: string | null; orgao: string; atualizado_em: string };
type Pedido = PedidoResumo & {
  texto: string; canal_lai_url: string | null; recurso_texto: string | null;
  protocolo_informado: string | null; data_informada: string | null; executor: string | null; canal_usado: string | null;
  itens: { id: string; ordem: number; texto: string; avaliacao: string | null; referencia_resposta: string | null }[];
  eventos: { de_estado: string | null; para_estado: string; ator: string; nota: string | null; criado_em: string }[];
  respostas: { id: string; recebida_em: string; texto: string }[];
  acervo: { id: string; estado: string; motivo_revisao: string | null }[];
};

export function MeusPedidos({ abrir }: { abrir?: string }) {
  const [lista, setLista] = useState<PedidoResumo[]>([]);
  const [sel, setSel] = useState<string | null>(abrir ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = () => api<PedidoResumo[]>("/api/pedidos").then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { recarregar(); }, []);
  if (sel) return <DetalhePedido id={sel} voltar={() => { setSel(null); recarregar(); }} />;
  return (
    <section className="cartao">
      <h2>Meus pedidos de acesso à informação</h2>
      {erro && <p className="alerta erro">{erro}</p>}
      {!lista.length && <p className="nota">Nenhum pedido ainda. Faça uma investigação: o Sentinela prepara o rascunho do pedido para você revisar.</p>}
      {lista.length > 0 && (
        <table><thead><tr><th>Assunto</th><th>Órgão</th><th>Situação</th><th>Prazo</th></tr></thead>
          <tbody>{lista.map((p) => (
            <tr key={p.id} className="clicavel" onClick={() => setSel(p.id)}>
              <td><a href={`#/pedidos/${p.id}`} onClick={(e) => { e.preventDefault(); setSel(p.id); }}>{p.assunto}</a></td>
              <td>{p.orgao}</td><td><span className={`selo ${p.estado}`}>{ESTADO[p.estado] ?? p.estado}</span></td><td>{p.prazo_em ?? "—"}</td>
            </tr>
          ))}</tbody></table>
      )}
    </section>
  );
}

function DetalhePedido({ id, voltar }: { id: string; voltar: () => void }) {
  const { recursos } = useConta();
  const [p, setP] = useState<Pedido | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [texto, setTexto] = useState("");
  const [editando, setEditando] = useState(false);
  const [protocolo, setProtocolo] = useState("");
  const [dataProt, setDataProt] = useState(hoje());
  const [resposta, setResposta] = useState("");
  const [dataResp, setDataResp] = useState(hoje());
  const [recurso, setRecurso] = useState<string | null>(null);
  const [previa, setPrevia] = useState<{ remocoes: Record<string, number> } | null>(null);

  const carregar = () => api<Pedido>(`/api/pedidos/${id}`).then((x) => { setP(x); setTexto(x.texto); setRecurso(x.recurso_texto); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [id]);
  async function agir(f: () => Promise<unknown>, msg: string) {
    setOcupado(true); setErro(null); setOk(null);
    try { await f(); setOk(msg); await carregar(); } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  if (!p) return <section className="cartao">{erro ? <p className="alerta erro">{erro}</p> : "Carregando…"}</section>;
  const antesDoProtocolo = ["rascunho", "aguardando_revisao", "aprovado", "aguardando_envio"].includes(p.estado);
  const esperandoResposta = ["aguardando_resposta", "prazo_prorrogado", "prazo_vencido", "recurso_protocolado"].includes(p.estado);
  const pedidoAgente = `Use o Sentinela (MCP) para protocolar o pedido ${p.id}: pegue a tarefa de protocolo, abra o formulário oficial no meu navegador, preencha assunto e texto, deixe login, dados pessoais e captcha comigo, me mostre antes de enviar e informe o protocolo.`;
  const respondido = ["respondido_integralmente", "respondido_parcialmente", "indeferido", "prazo_vencido"].includes(p.estado);

  return (
    <div className="resultado">
      <button className="link" onClick={voltar}>← Meus pedidos</button>
      <section className="cartao">
        <p className="rotulo">{p.orgao} · <span className={`selo ${p.estado}`}>{ESTADO[p.estado] ?? p.estado}</span>{p.protocolo ? ` · protocolo ${p.protocolo}` : ""}{p.prazo_em ? ` · prazo ${p.prazo_em}` : ""}</p>
        <h2 className="titulo">{p.assunto}</h2>
        {["aguardando_resposta", "prazo_prorrogado", "prazo_vencido", "indeferido", "respondido_parcialmente"].includes(p.estado) &&
          <p><a href={`#/cobrancas/nova/ped:${p.id}`}>Cobrar uma autoridade sobre este pedido →</a></p>}
        {erro && <p className="alerta erro" role="alert">{erro}</p>}
        {ok && <p className="alerta ok" role="status">{ok}</p>}
        {editando ? <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={18} /> : <pre className="lai">{p.texto}</pre>}
        {antesDoProtocolo && p.estado !== "aguardando_envio" && (
          <div className="acoes">
            {editando
              ? <button disabled={ocupado} onClick={() => agir(() => api(`/api/pedidos/${id}/decisao`, { acao: "editar", texto }).then(() => setEditando(false)), "Texto salvo. O pedido voltou para rascunho.")}>Salvar texto</button>
              : <button className="sec" onClick={() => setEditando(true)}>Editar texto</button>}
            {p.estado !== "aprovado" && !editando && <button disabled={ocupado} onClick={() => agir(() => api(`/api/pedidos/${id}/decisao`, { acao: "aprovar" }), "Pedido aprovado. Protocole você mesmo ou peça ao seu agente.")}>Revisei e aprovo</button>}
            <button className="perigo" disabled={ocupado} onClick={() => agir(() => api(`/api/pedidos/${id}/decisao`, { acao: "descartar" }), "Pedido descartado.")}>Descartar</button>
          </div>
        )}
      </section>

      {(p.estado === "aprovado" || p.estado === "aguardando_envio") && (
        <section className="cartao proxima"><h2>Protocolar</h2>
          <div className="acoes">
            {recursos.navegador ? <button disabled={ocupado} onClick={() => agir(() => api(`/api/pedidos/${id}/preencher`, {}).then(() => setTimeout(carregar, 4000)),
              "O Claude está abrindo o formulário oficial no seu Chrome e preenchendo nome, e-mail, assunto e texto. Depois é com você: CPF, captcha e Enviar.")}>Preencher no meu Chrome</button>
              : <a className="botao sec" href="#/dados" title="O Claude preenche o formulário oficial no seu Chrome quando você roda o Sentinela no seu computador.">Preencher no meu Chrome · no seu computador</a>}
            <button className="sec" onClick={() => navigator.clipboard.writeText(`${p.assunto}\n\n${p.texto}`).then(() => { if (p.canal_lai_url) window.open(p.canal_lai_url, "_blank", "noopener"); setOk("Texto copiado. Cole no formulário oficial que abriu."); })}>Copiar texto e abrir formulário</button>
          </div>
          <p className="nota">O Claude preenche e para antes de enviar. <strong>CPF, captcha e o clique em Enviar são seus.</strong> Depois informe o número do protocolo aqui.</p>
          <details><summary className="nota">Usar outro agente</summary><pre>{pedidoAgente}</pre>
            <div className="acoes"><button className="sec" onClick={() => navigator.clipboard.writeText(pedidoAgente).then(() => setOk("Pedido copiado. Cole no seu agente."))}>Copiar pedido para o agente</button></div></details>
          <h3>Protocolo</h3>
          <p>Formulário oficial:{" "}
            {p.canal_lai_url ? <a href={p.canal_lai_url} target="_blank" rel="noreferrer noopener">{p.canal_lai_url}</a> : "o canal oficial do órgão"}. Depois de enviar, informe o número:</p>
          <div className="linha">
            <input value={protocolo} onChange={(e) => setProtocolo(e.target.value)} placeholder="Número do protocolo" maxLength={100} />
            <input type="date" value={dataProt} max={hoje()} onChange={(e) => setDataProt(e.target.value)} />
            <button disabled={ocupado || !protocolo.trim()} onClick={() => agir(() => api(`/api/pedidos/${id}/protocolo`, { protocolo, data: dataProt }), "Protocolo registrado. O prazo legal começou a contar.")}>Registrar protocolo</button>
          </div>
        </section>
      )}

      {(p.estado === "preenchendo_formulario" || p.estado === "aguardando_intervencao_humana") && (
        <section className="cartao proxima"><h2>{p.estado === "preenchendo_formulario" ? "Seu agente está preenchendo o formulário" : "O agente precisa de você"}</h2>
          <p>Executor: {p.executor ?? "—"} · formulário: {p.canal_usado ? <a href={p.canal_usado} target="_blank" rel="noreferrer noopener">{p.canal_usado}</a> : "—"}</p>
          {p.estado === "aguardando_intervencao_humana" && <p className="alerta">{p.eventos.at(-1)?.nota ?? "Faça o login, preencha seus dados ou resolva o captcha na aba do formulário e avise o agente para continuar."}</p>}
          <p className="nota">Se você mesmo terminou o envio, informe o número abaixo. Se desistiu, marque que não foi registrado.</p>
          <div className="linha">
            <input value={protocolo} onChange={(e) => setProtocolo(e.target.value)} placeholder="Número do protocolo" maxLength={100} />
            <input type="date" value={dataProt} max={hoje()} onChange={(e) => setDataProt(e.target.value)} />
            <button disabled={ocupado || !protocolo.trim()} onClick={() => agir(() => api(`/api/pedidos/${id}/protocolo`, { protocolo, data: dataProt }), "Protocolo registrado.")}>Registrar protocolo</button>
            <button className="sec" disabled={ocupado} onClick={() => agir(() => api(`/api/pedidos/${id}/nao-registrado`, {}), "Ok: o pedido voltou para aguardando envio.")}>Não foi registrado</button>
          </div>
        </section>
      )}

      {p.estado === "protocolo_pendente_confirmacao" && (
        <section className="cartao proxima"><h2>Confirme o protocolo</h2>
          {p.protocolo_informado
            ? <p>Seu agente informou o protocolo <strong>{p.protocolo_informado}</strong> em {p.data_informada}. Confira no comprovante/e-mail do órgão.</p>
            : <p className="alerta">O agente <strong>não teve certeza</strong> se o pedido foi registrado. Confira no site ou no seu e-mail antes de tentar de novo.</p>}
          <div className="linha">
            <input value={protocolo || p.protocolo_informado || ""} onChange={(e) => setProtocolo(e.target.value)} placeholder="Número do protocolo" maxLength={100} />
            <input type="date" value={p.data_informada && !protocolo ? p.data_informada : dataProt} max={hoje()} onChange={(e) => setDataProt(e.target.value)} />
            <button disabled={ocupado || !(protocolo || p.protocolo_informado)} onClick={() => agir(() => api(`/api/pedidos/${id}/protocolo`, {
              protocolo: protocolo || p.protocolo_informado, data: protocolo ? dataProt : (p.data_informada ?? dataProt) }), "Protocolo confirmado. O prazo legal começou a contar.")}>Confirmar protocolo</button>
            <button className="sec" disabled={ocupado} onClick={() => agir(() => api(`/api/pedidos/${id}/nao-registrado`, {}), "Ok: o pedido voltou para aguardando envio.")}>Não foi registrado</button>
          </div>
        </section>
      )}

      {esperandoResposta && (
        <section className="cartao"><h2>Chegou a resposta?</h2>
          <p className="nota">Cole o texto da resposta (e-mail ou página). Ela fica privada, só sua. Anexos em PDF: por enquanto, cole o texto.</p>
          <textarea value={resposta} onChange={(e) => setResposta(e.target.value)} rows={10} placeholder="Texto da resposta do órgão" maxLength={200000} />
          <div className="linha">
            <label>Recebida em <input type="date" value={dataResp} max={hoje()} onChange={(e) => setDataResp(e.target.value)} /></label>
            <button disabled={ocupado || resposta.trim().length < 20} onClick={() => agir(() => api(`/api/pedidos/${id}/resposta`, { texto: resposta, recebida_em: dataResp }), "Resposta analisada item a item. Confira abaixo.")}>Analisar resposta</button>
          </div>
        </section>
      )}

      {p.itens.length > 0 && (
        <section className="cartao"><h2>Itens pedidos</h2>
          {p.respostas.length > 0 && <p className="nota">A avaliação foi proposta automaticamente por regras (palavras de negativa, anexos, dados concretos). Corrija o que estiver errado.</p>}
          <table><thead><tr><th>#</th><th>Item</th><th>Trecho da resposta</th><th>Avaliação</th></tr></thead>
            <tbody>{p.itens.map((i) => (
              <tr key={i.id}><td>{i.ordem}</td><td>{i.texto}</td><td className="hist">{i.referencia_resposta ?? "—"}</td>
                <td>{p.respostas.length ? (
                  <select value={i.avaliacao ?? "revisar"} disabled={ocupado} onChange={(e) => agir(() => api(`/api/pedidos/${id}/itens/${i.id}`, { avaliacao: e.target.value }), "Avaliação atualizada.")}>
                    {Object.entries(AVAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>) : "—"}</td></tr>
            ))}</tbody></table>
          {respondido && (
            <div className="acoes">
              <button disabled={ocupado} onClick={() => agir(() => api<{ texto: string }>(`/api/pedidos/${id}/recurso`, {}).then((r) => setRecurso(r.texto)), "Rascunho de recurso gerado.")}>Preparar recurso</button>
              {!p.acervo.some((a) => a.estado !== "rejeitado") && (
                <button className="sec" disabled={ocupado} onClick={() => agir(() => api<{ remocoes: Record<string, number> }>(`/api/pedidos/${id}/acervo`, {}).then(setPrevia), "Enviado para revisão do Acervo. Dados pessoais foram removidos antes.")}>Compartilhar no Acervo</button>
              )}
            </div>
          )}
          {previa && <p className="nota">Removidos antes de compartilhar: {Object.entries(previa.remocoes).map(([k, v]) => `${v} ${k}`).join(", ") || "nada a remover"}.</p>}
          {p.acervo.map((a) => <p key={a.id} className="nota">Acervo: {a.estado === "pendente_revisao" ? "aguardando revisão" : a.estado}{a.motivo_revisao ? ` — ${a.motivo_revisao}` : ""}</p>)}
        </section>
      )}

      {recurso && <section className="cartao"><h2>Rascunho de recurso (não enviado)</h2><pre className="lai">{recurso}</pre><p className="nota">Revise e protocole você mesmo. O prazo do recurso conta da ciência da resposta.</p></section>}

      <section className="cartao"><h2>Histórico</h2>
        <ul className="eventos">{p.eventos.map((e, k) => <li key={k}><span className="nota">{e.criado_em}</span> {ESTADO[e.para_estado] ?? e.para_estado} <span className="nota">— {e.ator}{e.nota ? `: ${e.nota}` : ""}</span></li>)}</ul>
      </section>
    </div>
  );
}

type ItemAcervo = { id: string; titulo: string; pergunta_publica: string; resposta_publica: string; avaliacao: string | null; publicado_em: string; orgao: string; municipio: string };

export function Acervo() {
  const [itens, setItens] = useState<ItemAcervo[] | null>(null);
  useEffect(() => { api<ItemAcervo[]>("/api/acervo").then(setItens).catch(() => setItens([])); }, []);
  return (
    <section className="cartao"><h2>Acervo público de respostas</h2>
      <p className="nota">Respostas de pedidos compartilhadas por cidadãos, sem dados pessoais e revisadas antes de publicar.</p>
      {itens && !itens.length && <p>Nenhuma resposta publicada ainda.</p>}
      {itens?.map((i) => (
        <details key={i.id} className="acervo"><summary><strong>{i.titulo}</strong> <span className="nota">— {i.orgao}, {i.municipio} · {i.publicado_em?.slice(0, 10)} · {i.avaliacao}</span></summary>
          <h3>Pedido</h3><pre>{i.pergunta_publica}</pre><h3>Resposta</h3><pre>{i.resposta_publica}</pre>
        </details>
      ))}
    </section>
  );
}

type Painel = {
  conectores: { id: string; fornecedor: string; versao: string; estado: string; config_json: string; atualizado_em: string }[];
  verificacoes: { id: string; conector_id: string; alvo: string; verificado_em: string; estado: string; detalhes_json: string }[];
  reparos: { id: string; conector_id: string; estado: string; mapa_json: string; validacao_json: string; criado_em: string }[];
  sincronizacoes: { id: string; origem: string; concluido_em: string; linhas: number; total_esperado: number; completo: number; publicada: number; observacoes: string }[];
};

export function Admin() {
  const [token, setToken] = useState(() => sessionStorage.getItem("sentinela_admin") ?? "");
  const [painel, setPainel] = useState<Painel | null>(null);
  const [fila, setFila] = useState<(ItemAcervo & { remocoes_json: string })[]>([]);
  const [orc, setOrc] = useState<{ orcamento: Record<string, unknown> } | null>(null);
  const [contatos, setContatos] = useState<{ id: string; orgao: string; cargo: string; tipo: string; valor: string; fonte_url: string; proposto_por: string }[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function carregar(t = token) {
    setErro(null);
    try {
      setPainel(await api<Painel>("/api/admin/conectores", undefined, t));
      setFila(await api("/api/admin/acervo", undefined, t));
      setOrc(await api("/api/admin/estado", undefined, t));
      setContatos(await api("/api/admin/contatos", undefined, t));
      sessionStorage.setItem("sentinela_admin", t);
    } catch (e) { setErro((e as Error).message); setPainel(null); }
  }
  useEffect(() => { if (token) carregar(); }, []);
  const agir = async (f: () => Promise<unknown>) => { setOcupado(true); try { await f(); await carregar(); } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); } };

  if (!painel) return (
    <section className="cartao"><h2>Administração</h2>
      {erro && <p className="alerta erro">{erro}</p>}
      <form className="linha" onSubmit={(e) => { e.preventDefault(); carregar(); }}>
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token de administração" autoComplete="off" />
        <button>Entrar</button>
      </form>
    </section>
  );
  const o = orc?.orcamento as { gasto_total_usd?: number; limite_total_usd?: number; gasto_hoje_usd?: number; limite_diario_usd?: number; permitido?: boolean } | undefined;
  return (
    <div className="resultado">
      {erro && <p className="alerta erro">{erro}</p>}
      {o && <section className="cartao"><h2>Orçamento de IA</h2><pre>{JSON.stringify(o, null, 2)}</pre></section>}
      <section className="cartao"><h2>Conectores</h2>
        <table><thead><tr><th>Conector</th><th>Versão</th><th>Estado</th><th>Mapa de campos aprovado</th></tr></thead>
          <tbody>{painel.conectores.map((c) => <tr key={c.id}><td>{c.fornecedor}</td><td>{c.versao}</td><td><span className={`selo ${c.estado}`}>{c.estado}</span></td><td><code>{JSON.stringify(JSON.parse(c.config_json).mapa_campos ?? {})}</code></td></tr>)}</tbody></table>
        <div className="acoes"><button disabled={ocupado} onClick={() => agir(() => api("/api/admin/conectores/verificar", {}, token))}>{ocupado ? "Verificando…" : "Verificar fontes agora"}</button></div>
        <h3>Últimas verificações</h3>
        <table><thead><tr><th>Quando</th><th>Alvo</th><th>Resultado</th><th>Detalhe</th></tr></thead>
          <tbody>{painel.verificacoes.map((v) => { const d = JSON.parse(v.detalhes_json); return (
            <tr key={v.id}><td>{v.verificado_em}</td><td>{v.alvo}</td><td><span className={`selo ${v.estado}`}>{v.estado}</span></td>
              <td>{d.erro ?? (d.ausentes?.length ? `faltando: ${d.ausentes.join(", ")}` : `${d.linhas} linhas conferidas`)}</td></tr>); })}</tbody></table>
      </section>
      {painel.reparos.length > 0 && (
        <section className="cartao"><h2>Reparos propostos pelo Engenheiro</h2>
          {painel.reparos.map((r) => { const v = JSON.parse(r.validacao_json); return (
            <div key={r.id} className="reparo">
              <p><strong>{r.conector_id}</strong> · {r.criado_em} · <span className={`selo ${r.estado}`}>{r.estado}</span> · validação na amostra: {v.resolve ? "passou" : "NÃO passou"}</p>
              <ul>{(v.justificativa as string[]).map((j) => <li key={j}>{j}</li>)}</ul>
              <code>{r.mapa_json}</code>
              <div className="acoes">
                {r.estado === "proposto" && <><button disabled={ocupado || !v.resolve} onClick={() => agir(() => api(`/api/admin/reparos/${r.id}`, { decisao: "aprovar" }, token))}>Aprovar</button>
                  <button className="sec" disabled={ocupado} onClick={() => agir(() => api(`/api/admin/reparos/${r.id}`, { decisao: "rejeitar" }, token))}>Rejeitar</button></>}
                {r.estado === "aprovado" && <button className="perigo" disabled={ocupado} onClick={() => agir(() => api(`/api/admin/reparos/${r.id}`, { decisao: "reverter" }, token))}>Reverter (rollback)</button>}
              </div>
            </div>); })}
        </section>
      )}
      <section className="cartao"><h2>Contatos para conferir</h2>
        <p className="nota">Contatos que o servidor não conseguiu achar na página citada (ex.: página que só carrega com JavaScript). Abra a fonte e confira.</p>
        {!contatos.length && <p className="nota">Nenhum.</p>}
        {contatos.length > 0 && <table><thead><tr><th>Órgão / cargo</th><th>Contato</th><th>Fonte</th><th></th></tr></thead>
          <tbody>{contatos.map((k) => <tr key={k.id}><td>{k.orgao}<br /><span className="nota">{k.cargo} · por {k.proposto_por}</span></td><td>{k.valor}</td>
            <td><a href={k.fonte_url} target="_blank" rel="noreferrer noopener">{k.fonte_url}</a></td>
            <td><button className="link" disabled={ocupado} onClick={() => agir(() => api(`/api/admin/contatos/${k.id}`, { decisao: "verificar" }, token))}>Confirmar</button>{" · "}
              <button className="link" disabled={ocupado} onClick={() => agir(() => api(`/api/admin/contatos/${k.id}`, { decisao: "invalidar" }, token))}>Invalidar</button></td></tr>)}</tbody></table>}
      </section>
      <section className="cartao"><h2>Fila do Acervo</h2>
        {!fila.length && <p className="nota">Nada aguardando revisão.</p>}
        {fila.map((i) => (
          <details key={i.id} className="acervo"><summary><strong>{i.titulo}</strong> <span className="nota">— {i.orgao} · removidos: {i.remocoes_json}</span></summary>
            <h3>Pedido</h3><pre>{i.pergunta_publica}</pre><h3>Resposta (saneada)</h3><pre>{i.resposta_publica}</pre>
            <div className="acoes">
              <button disabled={ocupado} onClick={() => agir(() => api(`/api/admin/acervo/${i.id}`, { decisao: "publicar" }, token))}>Publicar</button>
              <button className="perigo" disabled={ocupado} onClick={() => agir(() => api(`/api/admin/acervo/${i.id}`, { decisao: "rejeitar", motivo: "Contém dado pessoal ou não é resposta de pedido." }, token))}>Rejeitar</button>
            </div>
          </details>
        ))}
      </section>
      <section className="cartao"><h2>Sincronizações</h2>
        <table><thead><tr><th>Origem</th><th>Concluída</th><th>Linhas</th><th>Publicada</th></tr></thead>
          <tbody>{painel.sincronizacoes.map((s) => <tr key={s.id} title={s.observacoes}><td>{s.origem}</td><td>{s.concluido_em}</td><td>{s.linhas}/{s.total_esperado}</td><td>{s.publicada ? "sim" : "não"}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
