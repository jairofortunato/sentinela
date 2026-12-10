import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./paginas";

export type Eu = { usuario: string; identificado: boolean; nome: string | null; email: string | null };
export type Recursos = { modo: "local" | "web"; ia: boolean; login: boolean; navegador: boolean };
const LOCAL: Recursos = { modo: "local", ia: true, login: true, navegador: false };
type Conta = { eu: Eu | null; recursos: Recursos; recarregar: () => Promise<Eu | null>; exigirLogin: () => Promise<Eu> };

const Ctx = createContext<Conta>({ eu: null, recursos: LOCAL, recarregar: async () => null, exigirLogin: () => Promise.reject(new Error("sem conta")) });
export const useConta = () => useContext(Ctx);

/** Guarda quem está logado e abre o "Entrar" quando uma ação exige identificação (pedido LAI sai no nome da pessoa). */
export function ProvedorConta({ children }: { children: ReactNode }) {
  const [eu, setEu] = useState<Eu | null>(null);
  const [recursos, setRecursos] = useState<Recursos>(LOCAL);
  const [espera, setEspera] = useState<{ ok: (e: Eu) => void; falha: (e: Error) => void } | null>(null);
  const recarregar = () => api<Eu>("/api/eu").then((e) => { setEu(e); return e; }).catch(() => null);
  useEffect(() => { recarregar(); api<Recursos>("/api/recursos").then(setRecursos).catch(() => {}); }, []);
  const exigirLogin = () => (eu?.identificado ? Promise.resolve(eu) : new Promise<Eu>((ok, falha) => setEspera({ ok, falha })));
  return (
    <Ctx.Provider value={{ eu, recursos, recarregar, exigirLogin }}>
      {children}
      {espera && <Entrar fechar={(e) => { setEspera(null); if (e) { setEu(e); espera.ok(e); } else espera.falha(new Error("Login cancelado.")); }} />}
    </Ctx.Provider>
  );
}

export function Entrar({ fechar }: { fechar: (e: Eu | null) => void }) {
  const { recursos } = useConta();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [etapa, setEtapa] = useState<"email" | "codigo">("email");
  const [local, setLocal] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar() {
    setOcupado(true); setErro(null);
    try {
      if (etapa === "email") {
        const r = await api<{ codigo_local?: string }>("/api/entrar/codigo", { email });
        setLocal(r.codigo_local ?? null); if (r.codigo_local) setCodigo(r.codigo_local);
        setEtapa("codigo");
      } else {
        await api("/api/entrar/confirmar", { email, codigo, nome });
        fechar(await api<Eu>("/api/eu"));
      }
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }

  if (!recursos.login) return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="entrar-t" onClick={(e) => { if (e.target === e.currentTarget) fechar(null); }}>
      <div className="modal-caixa">
        <p className="mono" id="entrar-t">em breve</p>
        <h2>Login no site fica pronto em breve</h2>
        <p className="nota">Pedidos de informação e cobranças saem no seu nome, então precisam de login. Enquanto isso, rode o Sentinela no seu
          computador: tudo funciona lá, com a IA que você quiser.</p>
        <div className="acoes"><a className="botao" href="#/dados" onClick={() => fechar(null)}>Usar no meu computador</a>
          <button type="button" className="sec" onClick={() => fechar(null)}>Fechar</button></div>
      </div>
    </div>
  );
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="entrar-t" onClick={(e) => { if (e.target === e.currentTarget) fechar(null); }}>
      <form className="modal-caixa" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <p className="mono" id="entrar-t">entrar</p>
        <h2>O pedido sai no seu nome</h2>
        {etapa === "email" ? <>
          <label>Nome completo<input value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={120} autoFocus autoComplete="name" /></label>
          <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} autoComplete="email" /></label>
          <p className="nota">A Lei de Acesso à Informação exige identificar quem pede. Seu CPF nunca é guardado aqui.</p>
        </> : <>
          <label>Código enviado para {email}<input value={codigo} onChange={(e) => setCodigo(e.target.value)} required inputMode="numeric" maxLength={6} autoFocus /></label>
          {local && <p className="nota">Servidor local: o código já foi preenchido (num servidor público ele chega por e-mail).</p>}
        </>}
        {erro && <p className="alerta erro" role="alert">{erro}</p>}
        <div className="acoes">
          <button disabled={ocupado}>{etapa === "email" ? "Receber código" : "Entrar"}</button>
          <button type="button" className="sec" onClick={() => fechar(null)}>Cancelar</button>
        </div>
      </form>
    </div>
  );
}
