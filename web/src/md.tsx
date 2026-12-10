import type { ReactNode } from "react";

/** Markdown mínimo e seguro (sem HTML cru): parágrafos, **negrito**, `código`, listas e tabelas. */
function inline(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
      : p.startsWith("`") && p.endsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : p);
}

export function Md({ texto }: { texto: string }) {
  const linhas = texto.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i]!;
    if (!l.trim()) { i++; continue; }
    if (l.trim().startsWith("|")) {
      const bloco: string[] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith("|")) bloco.push(linhas[i++]!.trim());
      const cel = (s: string) => s.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const corpo = bloco.filter((b, k) => !(k === 1 && /^\|?\s*:?-+/.test(b)));
      const [cab, ...resto] = corpo.map(cel);
      out.push(<div className="tabela" key={out.length}><table><thead><tr>{cab!.map((c, k) => <th key={k}>{inline(c)}</th>)}</tr></thead>
        <tbody>{resto.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s/.test(l)) {
      const itens: string[] = [];
      const ordenada = /^\s*\d+\./.test(l);
      while (i < linhas.length && /^\s*([-*]|\d+\.)\s/.test(linhas[i]!)) itens.push(linhas[i++]!.replace(/^\s*([-*]|\d+\.)\s/, ""));
      const Tag = ordenada ? "ol" : "ul";
      out.push(<Tag key={out.length}>{itens.map((t, k) => <li key={k}>{inline(t)}</li>)}</Tag>);
      continue;
    }
    if (/^#{1,4}\s/.test(l)) { out.push(<h3 key={out.length}>{inline(l.replace(/^#+\s/, ""))}</h3>); i++; continue; }
    const par: string[] = [];
    while (i < linhas.length && linhas[i]!.trim() && !/^\s*([-*]|\d+\.)\s|^\s*\||^#{1,4}\s/.test(linhas[i]!)) par.push(linhas[i++]!);
    out.push(<p key={out.length}>{inline(par.join(" "))}</p>);
  }
  return <div className="md">{out}</div>;
}
