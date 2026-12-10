import { useEffect, useState } from "react";
import { api } from "./paginas";

type Item = { id: string; rotulo: string };
type Orgao = { id: string; nome: string; site_oficial: string | null; canal_lai_url: string | null };
type Contato = { id: string; orgao_id: string; orgao: string; cargo: string; nome_titular: string | null; tipo: string; valor: string; fonte_url: string; estado: string };
type Resumo = { id: string; estado: string; assunto: string; cargo: string; motivo: string; atualizado_em: string; orgao: string; canais: number; enviados: number };
type Cobranca = Resumo & {
  texto: string; orgao_id: string; contato_id: string | null; contato_tipo: string | null; contato_valor: string | null; contato_estado: string | null;
  contato_fonte: string | null; rotulo_cargo: string; rotulo_motivo: string; executor: string | null; comprovante: string | null; execucao_id: string | null;
  fundamentos: { fato: string; fonte: string }[]; eventos: { de_estado: string | null; para_estado: string; ator: string; nota: string | null; criado_em: string }[];
  investigacao_id: string | null; pedido_id: string | null; texto_curto: string | null; envios: Envio[];
};

const ESTADO: Record<string, string> = {
  rascunho: "Rascunho", aprovada: "Aprovada (pronta para enviar)", em_execucao: "Com o seu agente", enviada: "Enviada",
  envio_incerto: "Envio incerto — confirme", falhou: "Falhou", cancelada: "Cancelada", respondida: "Respondida", sem_resposta: "Sem resposta",
};
const MUNICIPIOS = [{ ibge: 4204608, nome: "Criciúma" }, { ibge: 4205407, nome: "Florianópolis" }];

export function Cobrancas({ rota }: { rota: string[] }) {
  if (rota[1] === "nova") return <NovaCobranca origem={rota[2]} />;
  if (rota[1]) return <DetalheCobranca id={rota[1]} />;
  return <ListaCobrancas />;
}

function ListaCobrancas() {
  const [lista, setLista] = useState<Resumo[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { api<Resumo[]>("/api/cobrancas").then(setLista).catch((e) => setErro(e.message)); }, []);
  return (
    <section className="cartao">
      <h2>Minhas cobranças</h2>
      <p className="nota">Cobre uma autoridade com base em fatos: um pedido de informação sem resposta, um gasto que precisa de explicação ou um dado que deveria estar no portal.
        O Sentinela monta o texto; você revisa, assina e aprova. Ela sai por <strong>todos os canais oficiais</strong> que você marcar (e-mail, ouvidoria, WhatsApp, mensagem ao perfil oficial, telefone), pelas suas contas — feito por você ou pelo seu agente, com a sua confirmação final.</p>
      <div className="acoes"><a className="botao" href="#/cobrancas/nova">Nova cobrança</a></div>
      {erro && <p className="alerta erro">{erro}</p>}
      {lista.length > 0 && (
        <table><thead><tr><th>Assunto</th><th>Órgão</th><th>Canais</th><th>Situação</th><th>Atualizada</th></tr></thead>
          <tbody>{lista.map((c) => (
            <tr key={c.id} className="clicavel" onClick={() => { location.hash = `#/cobrancas/${c.id}`; }}>
              <td><a href={`#/cobrancas/${c.id}`}>{c.assunto}</a></td><td>{c.orgao}</td><td>{c.enviados}/{c.canais}</td>
              <td><span className={`selo ${c.estado}`}>{ESTADO[c.estado] ?? c.estado}</span></td><td>{c.atualizado_em}</td>
            </tr>))}</tbody></table>
      )}
    </section>
  );
}

const TIPO: Record<string, string> = { email: "E-mail", formulario: "Formulário", whatsapp: "WhatsApp", rede_social: "Mensagem direta", telefone: "Telefone" };
const ENVIO: Record<string, string> = { pendente: "pendente", em_execucao: "com o agente", enviada: "enviada", envio_incerto: "incerto — confirme", falhou: "falhou", cancelado: "cancelado" };
const MANUAL: Record<string, string> = { email: "Abrir no meu e-mail", whatsapp: "Abrir no meu WhatsApp", formulario: "Abrir formulário", rede_social: "Abrir perfil oficial", telefone: "Ligar" };

function NovaCobranca({ origem }: { origem?: string }) {
  const [cat, setCat] = useState<{ cargos: Item[]; motivos: Item[]; tipos: Item[] } | null>(null);
  const [ibge, setIbge] = useState(4204608);
  const [orgaos, setOrgaos] = useState<Orgao[]>([]);
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [orgao, setOrgao] = useState("");
  const [cargo, setCargo] = useState("prefeito");
  const [motivo, setMotivo] = useState(origem?.startsWith("ped:") ? "lai_sem_resposta" : "esclarecimento_gasto");
  const [ref, setRef] = useState(origem ?? "");
  const [invs, setInvs] = useState<{ id: string; pergunta: string; municipio_ibge: number }[]>([]);
  const [peds, setPeds] = useState<{ id: string; assunto: string; estado: string; orgao: string }[]>([]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [novo, setNovo] = useState({ tipo: "email", cargo: "", valor: "", fonte_url: "", nome_titular: "" });
  const [msg, setMsg] = useState<{ t: string; ok?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api<{ cargos: Item[]; motivos: Item[]; tipos: Item[] }>("/api/catalogo").then(setCat).catch(() => {});
    api<typeof invs>("/api/investigacoes").then(setInvs).catch(() => {});
    api<typeof peds>("/api/pedidos").then(setPeds).catch(() => {});
  }, []);
  const carregar = () => api<{ contatos: Contato[]; onde_procurar: Orgao[] }>(`/api/contatos?municipio=${ibge}`).then((r) => {
    setOrgaos(r.onde_procurar); setContatos(r.contatos);
    setOrgao((o) => (r.onde_procurar.some((x) => x.id === o) ? o : r.onde_procurar.find((x) => x.id.endsWith(":prefeitura"))?.id ?? r.onde_procurar[0]?.id ?? ""));
  }).catch((e) => setMsg({ t: e.message }));
  useEffect(() => { carregar(); }, [ibge]);
  useEffect(() => { const inv = invs.find((i) => `inv:${i.id}` === ref); if (inv && inv.municipio_ibge !== ibge) setIbge(inv.municipio_ibge); }, [invs, ref]);

  const doOrgao = contatos.filter((c) => c.orgao_id === orgao);
  const site = orgaos.find((o) => o.id === orgao)?.site_oficial;
  // por padrão, marca todos os canais verificados do órgão: cobrar em todo lugar oficial
  useEffect(() => { setMarcados(new Set(doOrgao.filter((c) => c.estado === "verificado").map((c) => c.id))); }, [orgao, contatos]);
  const alternar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function cadastrar() {
    setOcupado(true); setMsg(null);
    try {
      const r = await api<{ id: string; estado: string; nota: string }>("/api/contatos", { orgao_id: orgao, cargo: novo.cargo || cargo, tipo: novo.tipo, valor: novo.valor, fonte_url: novo.fonte_url, nome_titular: novo.nome_titular || undefined });
      setMsg({ t: `Contato ${r.estado === "verificado" ? "verificado" : "registrado"}: ${r.nota}.`, ok: r.estado === "verificado" });
      setNovo({ ...novo, valor: "", nome_titular: "" });
      await carregar();
    } catch (e) { setMsg({ t: (e as Error).message }); } finally { setOcupado(false); }
  }
  async function gerar() {
    setOcupado(true); setMsg(null);
    try {
      const [tipo, id] = ref.split(":");
      const r = await api<{ id: string }>("/api/cobrancas", {
        orgao_id: orgao, cargo, motivo, contato_ids: [...marcados],
        investigacao_id: tipo === "inv" ? id : undefined, pedido_id: tipo === "ped" ? id : undefined,
      });
      location.hash = `#/cobrancas/${r.id}`;
    } catch (e) { setMsg({ t: (e as Error).message }); setOcupado(false); }
  }

  return (
    <section className="cartao">
      <h2 className="titulo">Nova cobrança</h2>
      <div className="grade">
        <label>Município<select value={ibge} onChange={(e) => setIbge(Number(e.target.value))}>{MUNICIPIOS.map((m) => <option key={m.ibge} value={m.ibge}>{m.nome}</option>)}</select></label>
        <label>Órgão<select value={orgao} onChange={(e) => setOrgao(e.target.value)}>{orgaos.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
        <label>Quem cobrar<select value={cargo} onChange={(e) => setCargo(e.target.value)}>{cat?.cargos.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}</select></label>
        <label>Por quê<select value={motivo} onChange={(e) => setMotivo(e.target.value)}>{cat?.motivos.map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}</select></label>
        <label className="largo">Com base em
          <select value={ref} onChange={(e) => setRef(e.target.value)}>
            <option value="">— escolha uma investigação ou pedido —</option>
            {invs.length > 0 && <optgroup label="Investigações">{invs.map((i) => <option key={i.id} value={`inv:${i.id}`}>{i.pergunta.slice(0, 90)}</option>)}</optgroup>}
            {peds.length > 0 && <optgroup label="Pedidos LAI">{peds.map((p) => <option key={p.id} value={`ped:${p.id}`}>{p.assunto.slice(0, 70)} — {p.estado}</option>)}</optgroup>}
          </select>
        </label>
      </div>

      <h3>Por onde cobrar (canais oficiais do órgão)</h3>
      <p className="nota">Marque todos os canais que quiser: a mesma cobrança sai por cada um, e você aprova tudo de uma vez.</p>
      {doOrgao.length > 0 ? (
        <div className="contatos">{doOrgao.map((c) => (
          <label key={c.id} className="contato">
            <input type="checkbox" disabled={c.estado !== "verificado"} checked={marcados.has(c.id)} onChange={() => alternar(c.id)} />
            <span><strong>{TIPO[c.tipo] ?? c.tipo}:</strong> {c.valor} <span className={`selo ${c.estado}`}>{c.estado}</span> <span className="nota">· {c.cargo}{c.nome_titular ? ` · ${c.nome_titular}` : ""}</span><br />
              <span className="nota">fonte: <a href={c.fonte_url} target="_blank" rel="noreferrer noopener">{c.fonte_url}</a></span></span>
          </label>))}</div>
      ) : <p className="nota">Ainda não há canal conhecido para esse órgão. Cadastre abaixo ou peça ao seu agente para procurar no site oficial.</p>}
      <details className="cadastro" open={!doOrgao.some((c) => c.estado === "verificado")}>
        <summary>Cadastrar canal encontrado no site oficial</summary>
        <p className="nota">Procure no site oficial {site ? <a href={site} target="_blank" rel="noreferrer noopener">{site}</a> : "do órgão"} (ou peça ao seu agente):
          e-mail institucional, formulário de ouvidoria, WhatsApp oficial, perfis oficiais linkados no site. Informe a página exata onde aparece: o Sentinela baixa e confere.</p>
        <div className="linha">
          <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>{(cat?.tipos ?? []).map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}</select>
          <select value={novo.cargo || cargo} onChange={(e) => setNovo({ ...novo, cargo: e.target.value })}>{cat?.cargos.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}</select>
          <input value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} placeholder={({ email: "gabinete@cidade.sc.gov.br", formulario: "https://…gov.br/ouvidoria", whatsapp: "(48) 99999-0000", rede_social: "https://instagram.com/prefeitura…", telefone: "(48) 3000-0000" } as Record<string, string>)[novo.tipo]} />
          <input value={novo.fonte_url} onChange={(e) => setNovo({ ...novo, fonte_url: e.target.value })} placeholder="URL da página oficial onde aparece" />
          <button disabled={ocupado || !novo.valor || !novo.fonte_url} onClick={cadastrar}>Conferir e cadastrar</button>
        </div>
      </details>

      {msg && <p className={`alerta ${msg.ok ? "ok" : "erro"}`}>{msg.t}</p>}
      <div className="acoes">
        <button disabled={ocupado || !orgao || !ref} onClick={gerar}>Gerar rascunho da cobrança{marcados.size ? ` (${marcados.size} canal${marcados.size > 1 ? "is" : ""})` : ""}</button>
        {!ref && <span className="nota">Escolha a investigação ou o pedido que fundamenta a cobrança.</span>}
      </div>
    </section>
  );
}

type Envio = { id: string; estado: string; tipo: string; valor: string; cargo: string; fonte_url: string; contato_id: string; contato_estado: string; comprovante: string | null; executor: string | null; link_manual: string | null };

function DetalheCobranca({ id }: { id: string }) {
  const [c, setC] = useState<Cobranca | null>(null);
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [assunto, setAssunto] = useState("");
  const [texto, setTexto] = useState("");
  const [curto, setCurto] = useState("");
  const [assinatura, setAssinatura] = useState(() => localStorage.getItem("sentinela_assinatura") ?? "");
  const [comprovante, setComprovante] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const carregar = async () => {
    const x = await api<Cobranca>(`/api/cobrancas/${id}`);
    setC(x); setAssunto(x.assunto); setTexto(x.texto); setCurto(x.texto_curto ?? "");
    const r = await api<{ contatos: Contato[] }>(`/api/contatos?municipio=${x.orgao_id.split(":")[0]}`);
    setContatos(r.contatos.filter((k) => k.orgao_id === x.orgao_id && k.estado === "verificado"));
  };
  useEffect(() => { carregar().catch((e) => setErro(e.message)); }, [id]);
  const agir = async (f: () => Promise<unknown>, aviso?: string) => {
    setOcupado(true); setErro(null); setOk(null);
    try { await f(); await carregar(); if (aviso) setOk(aviso); } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  };
  if (!c) return <section className="cartao">{erro ? <p className="alerta erro">{erro}</p> : "Carregando…"}</section>;
  const editavel = c.estado === "rascunho" || c.estado === "aprovada";
  const semEnvio = c.envios.every((e) => e.estado === "pendente");
  const alterado = assunto !== c.assunto || texto !== c.texto || curto !== (c.texto_curto ?? "");
  const usaCurto = c.envios.some((e) => e.tipo !== "email");
  const escolhidos = new Set(c.envios.filter((e) => e.estado !== "cancelado").map((e) => e.contato_id));
  const trocarCanal = (cid: string) => { const n = new Set(escolhidos); if (n.has(cid)) n.delete(cid); else n.add(cid); return agir(() => api(`/api/cobrancas/${id}/canais`, { contato_ids: [...n] })); };
  const pedidoAgente = `Use o Sentinela (MCP) para enviar a cobrança ${c.id} por todos os canais pendentes: pegue cada tarefa de envio, use o meu navegador (e-mail, WhatsApp Web, perfil oficial, formulário), preencha exatamente como na tarefa, me mostre antes de cada envio e informe o resultado.`;
  const copiar = (t: string, aviso: string) => navigator.clipboard.writeText(t).then(() => setOk(aviso), () => setErro("Não consegui copiar; selecione o texto manualmente."));
  const faltaAssinar = /\[seu nome\]/i.test(texto) || (usaCurto && /\[seu nome\]/i.test(curto));
  /** Assina (troca [seu nome] nos dois textos), salva e aprova num clique. */
  const aprovar = () => agir(async () => {
    let t = texto, tc = curto;
    if (faltaAssinar) {
      const nome = assinatura.trim();
      if (nome.length < 3) throw new Error("Escreva o seu nome no campo de assinatura: quem assina a cobrança é você.");
      localStorage.setItem("sentinela_assinatura", nome);
      t = t.replace(/\[seu nome\]/gi, nome); tc = tc.replace(/\[seu nome\]/gi, nome);
    }
    if (t !== c.texto || tc !== (c.texto_curto ?? "") || assunto !== c.assunto) await api(`/api/cobrancas/${id}/editar`, { assunto, texto: t, texto_curto: tc });
    await api(`/api/cobrancas/${id}/aprovar`, {});
  }, "Aprovada para todos os canais listados. Agora envie você mesmo ou entregue ao seu agente.");
  const resultado = (envio: string, r: string) => agir(() => api(`/api/cobrancas/${id}/resultado`, { envio_id: envio, resultado: r, comprovante: comprovante[envio] || undefined }), "Registrado.");

  return (
    <div className="resultado">
      <section className="cartao">
        <p><a href="#/cobrancas">← Minhas cobranças</a></p>
        <h2 className="titulo">{c.assunto}</h2>
        <p><span className={`selo ${c.estado}`}>{ESTADO[c.estado] ?? c.estado}</span> · {c.rotulo_cargo} — {c.orgao} · {c.rotulo_motivo}</p>
        {erro && <p className="alerta erro" role="alert">{erro}</p>}
        {ok && <p className="alerta ok">{ok}</p>}
      </section>

      <section className="cartao">
        <h2>Canais</h2>
        {editavel && semEnvio ? (<>
          <div className="contatos">{contatos.map((k) => (
            <label key={k.id} className="contato"><input type="checkbox" disabled={ocupado} checked={escolhidos.has(k.id)} onChange={() => trocarCanal(k.id)} />
              <span><strong>{TIPO[k.tipo] ?? k.tipo}:</strong> {k.valor} <span className="nota">· {k.cargo} · fonte: <a href={k.fonte_url} target="_blank" rel="noreferrer noopener">{k.fonte_url}</a></span></span></label>))}</div>
          {!contatos.length && <p className="alerta">Nenhum canal verificado. <a href="#/cobrancas/nova">Cadastre um canal</a>.</p>}
          <p className="nota"><a href="#/cobrancas/nova">cadastrar outro canal</a></p>
        </>) : (
          <table><thead><tr><th>Canal</th><th>Destino</th><th>Situação</th><th>Comprovante</th></tr></thead>
            <tbody>{c.envios.map((e) => <tr key={e.id}><td>{TIPO[e.tipo] ?? e.tipo}</td><td>{e.valor}</td><td><span className={`selo ${e.estado}`}>{ENVIO[e.estado] ?? e.estado}</span></td><td>{e.comprovante ?? "—"}</td></tr>)}</tbody></table>
        )}
      </section>

      <section className="cartao">
        <h2>Mensagem</h2>
        {editavel ? <>
          <label className="nota">Assunto / texto completo (e-mail e formulários)</label>
          <input className="largo" value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={300} />
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={16} />
          {usaCurto && <><label className="nota">Texto curto (WhatsApp, mensagem direta, roteiro do telefone, formulários com limite) — {curto.length} caracteres</label>
            <textarea value={curto} onChange={(e) => setCurto(e.target.value)} rows={5} maxLength={1500} /></>}
          {(/\[seu nome\]/i.test(texto) || (usaCurto && /\[seu nome\]/i.test(curto))) && <p className="nota">Antes de aprovar, troque <strong>[seu nome]</strong> pelo seu nome{usaCurto ? " nos dois textos" : ""}: quem assina a cobrança é você.</p>}
        </> : <><pre className="lai">{c.texto}</pre>{c.texto_curto && <><h3>Texto curto</h3><pre>{c.texto_curto}</pre></>}</>}
        <details><summary>Fatos usados (com fonte)</summary><ul>{c.fundamentos.map((f) => <li key={f.fato}>{f.fato} <span className="nota">— {f.fonte}</span></li>)}</ul></details>
        <div className="acoes">
          {editavel && alterado && <button disabled={ocupado} onClick={() => agir(() => api(`/api/cobrancas/${id}/editar`, { assunto, texto, texto_curto: curto }), c.estado === "aprovada" ? "Alterada: aprove de novo." : "Salvo.")}>Salvar alterações</button>}
          {c.estado === "rascunho" && <>
            {faltaAssinar && <input value={assinatura} onChange={(e) => setAssinatura(e.target.value)} placeholder="Seu nome (assinatura)" maxLength={120} aria-label="Seu nome para assinar a cobrança" />}
            <button disabled={ocupado || !c.envios.length} onClick={aprovar}>
              {faltaAssinar ? "Assinar e aprovar" : "Aprovar"} envio ({c.envios.length} {c.envios.length > 1 ? "canais" : "canal"})</button>
          </>}
          {["rascunho", "aprovada", "falhou"].includes(c.estado) && <button className="perigo" disabled={ocupado} onClick={() => agir(() => api(`/api/cobrancas/${id}/cancelar`, {}))}>Cancelar cobrança</button>}
        </div>
        {erro && <p className="alerta erro" role="alert">{erro}</p>}
        {ok && <p className="alerta ok" role="status">{ok}</p>}
      </section>

      {!["rascunho", "cancelada"].includes(c.estado) && (
        <section className="cartao proxima">
          <h2>Enviar</h2>
          <h3>Pelo seu agente (Claude in Chrome, outro modelo…)</h3>
          <pre>{pedidoAgente}</pre>
          <div className="acoes"><button className="sec" onClick={() => copiar(pedidoAgente, "Pedido copiado. Cole no seu agente.")}>Copiar pedido para o agente</button></div>
          <p className="nota">O agente usa as suas contas já abertas, <strong>mostra cada mensagem e só envia depois do seu “sim”</strong>. QR code do WhatsApp, logins e captchas ficam com você.</p>
          <h3>Ou você mesmo, canal por canal</h3>
          {c.envios.filter((e) => e.estado !== "cancelado").map((e) => (
            <div key={e.id} className="envio">
              <p><strong>{TIPO[e.tipo] ?? e.tipo}</strong> · {e.valor} · <span className={`selo ${e.estado}`}>{ENVIO[e.estado] ?? e.estado}</span>{e.executor ? <span className="nota"> · {e.executor}</span> : null}</p>
              {["pendente", "falhou", "envio_incerto", "em_execucao"].includes(e.estado) && (<>
                <div className="acoes">
                  {e.link_manual && e.estado === "pendente" && <a className="botao" href={e.link_manual} target={e.tipo === "email" || e.tipo === "telefone" ? undefined : "_blank"} rel="noreferrer noopener">{MANUAL[e.tipo]}</a>}
                  {e.estado === "pendente" && e.tipo !== "email" && <button className="sec" onClick={() => copiar(e.tipo === "formulario" ? c.texto : (c.texto_curto ?? c.texto), "Texto copiado.")}>Copiar texto</button>}
                  {e.estado === "falhou" && <button className="sec" disabled={ocupado} onClick={() => resultado(e.id, "repetir")}>Tentar de novo</button>}
                </div>
                {e.estado === "envio_incerto" && <p className="nota">O agente não teve certeza se enviou. Confira (Enviados, conversa do WhatsApp, protocolo) antes de qualquer nova tentativa.</p>}
                {e.estado !== "falhou" && <div className="linha">
                  <input value={comprovante[e.id] ?? ""} onChange={(ev) => setComprovante({ ...comprovante, [e.id]: ev.target.value })} placeholder="Comprovante (horário, nº de protocolo…)" maxLength={1000} />
                  <button disabled={ocupado} onClick={() => resultado(e.id, "enviada")}>Foi enviada</button>
                  <button className="sec" disabled={ocupado} onClick={() => resultado(e.id, "falhou")}>Não foi</button>
                </div>}
              </>)}
              {e.estado === "enviada" && <p className="nota">Comprovante: {e.comprovante ?? "—"}</p>}
            </div>
          ))}
          {c.estado === "enviada" && <div className="acoes">
            <button disabled={ocupado} onClick={() => agir(() => api(`/api/cobrancas/${id}/resultado`, { resultado: "respondida" }))}>Recebi resposta</button>
            <button className="sec" disabled={ocupado} onClick={() => agir(() => api(`/api/cobrancas/${id}/resultado`, { resultado: "sem_resposta" }))}>Ficou sem resposta</button>
          </div>}
        </section>
      )}

      <section className="cartao"><h2>Histórico</h2>
        <ul className="eventos">{c.eventos.map((e, i) => <li key={i}>{e.criado_em} — {e.de_estado && e.de_estado !== e.para_estado ? `${ESTADO[e.de_estado] ?? e.de_estado} → ` : ""}{ESTADO[e.para_estado] ?? e.para_estado} <span className="nota">({e.ator}{e.nota ? `: ${e.nota}` : ""})</span></li>)}</ul>
      </section>
    </div>
  );
}

type Token = { id: string; nome: string; escopos: string; criado_em: string; usado_em: string | null; revogado_em: string | null };

export function ConectarAgente() {
  const [lista, setLista] = useState<Token[]>([]);
  const [nome, setNome] = useState("Claude in Chrome");
  const [novo, setNovo] = useState<{ token: string; aviso: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = () => api<Token[]>("/api/tokens").then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);
  const url = location.origin;
  const tk = novo?.token ?? "stk_…";
  const claudeCode = `claude mcp add sentinela --env SENTINELA_URL=${url} --env SENTINELA_TOKEN=${tk} -- node <pasta-do-sentinela>/mcp/src/main.ts`;
  const json = JSON.stringify({ mcpServers: { sentinela: { command: "node", args: ["<pasta-do-sentinela>/mcp/src/main.ts"], env: { SENTINELA_URL: url, SENTINELA_TOKEN: tk } } } }, null, 2);
  return (
    <div className="resultado">
      <section className="cartao">
        <h2 className="titulo">Conectar o seu agente</h2>
        <p>O Sentinela funciona com <strong>qualquer</strong> agente de IA compatível com MCP (Claude Code, Claude Desktop, Claude in Chrome via Claude Code, Cursor, agentes com outros modelos)
          ou com qualquer programa que fale HTTP. Crie um token pessoal: o agente consulta, investiga, prepara cobranças e executa os envios que <strong>você</strong> aprovou.
          Ele nunca aprova nada em seu nome.</p>
        {erro && <p className="alerta erro">{erro}</p>}
        <div className="linha">
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do agente" maxLength={80} />
          <button onClick={() => api<{ token: string; aviso: string }>("/api/tokens", { nome }).then((r) => { setNovo(r); carregar(); }).catch((e) => setErro(e.message))}>Criar token</button>
        </div>
        {novo && <div className="alerta ok"><p><strong>{novo.aviso}</strong></p><pre>{novo.token}</pre></div>}
      </section>
      <section className="cartao">
        <h2>Configurar</h2>
        <h3>Claude Code (terminal) — e daí o Claude in Chrome</h3>
        <pre>{claudeCode}</pre>
        <h3>Claude Desktop, Cursor e outros clientes MCP (JSON)</h3>
        <pre>{json}</pre>
        <h3>Sem MCP (qualquer linguagem)</h3>
        <pre>{`curl -H "Authorization: Bearer ${tk}" ${url}/api/cobrancas`}</pre>
        <p className="nota">Peça, por exemplo: “quero cobrar o prefeito de Criciúma sobre os gastos com shows”. O agente procura o e-mail oficial no site da prefeitura,
          o Sentinela confere a fonte, monta o rascunho e te manda o link para aprovar.</p>
      </section>
      <section className="cartao"><h2>Tokens</h2>
        {!lista.length && <p className="nota">Nenhum token ainda.</p>}
        {lista.length > 0 && <table><thead><tr><th>Nome</th><th>Escopos</th><th>Criado</th><th>Último uso</th><th></th></tr></thead>
          <tbody>{lista.map((t) => <tr key={t.id}><td>{t.nome}</td><td>{t.escopos}</td><td>{t.criado_em}</td><td>{t.usado_em ?? "—"}</td>
            <td>{t.revogado_em ? <span className="nota">revogado</span> : <button className="link" onClick={() => api(`/api/tokens/${t.id}/revogar`, {}).then(carregar)}>Revogar</button>}</td></tr>)}</tbody></table>}
      </section>
    </div>
  );
}
