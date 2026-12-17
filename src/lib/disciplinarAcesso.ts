import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { lerEncargos } from "@/lib/encargos";

/* =========================================================================
   QUEM ENTRA NO DISCIPLINAR (FATD, Sindicância, IPS, IPM, Controle, Acervo)

   Não é o perfil "admin": é o ENCARGO de quem está logado (Encargos):
     · Comandante da Unidade        (cmt)
     · Subcomandante                (subcmt)
     · Cmt da FT e ROTEM            (cmt_ft_rotem)
     · Chefe da Seção P/1           (chefe_p1)
     · Auxiliar da Seção P/1        (aux_p1)
   Enquanto NENHUM desses encargos estiver atribuído a alguém, o admin entra
   (para não trancar o módulo antes de configurar os Encargos).
   O presidente/encarregado e o escrivão de cada procedimento terão acesso
   só ao procedimento deles (no passo a passo).
   ========================================================================= */

export const ENCARGOS_DISCIPLINAR = ["cmt", "subcmt", "cmt_ft_rotem", "chefe_p1", "aux_p1"];

type Usuario = { refEfetivo?: string | null; perfil?: string | null } | null | undefined;

export async function temAcessoDisciplinar(u: Usuario): Promise<boolean> {
  if (!u) return false;
  const mapa = await lerEncargos();
  const meu = u.refEfetivo ? mapa[u.refEfetivo] : "";
  if (meu && ENCARGOS_DISCIPLINAR.includes(meu)) return true;
  const configurado = Object.values(mapa).some((v) => ENCARGOS_DISCIPLINAR.includes(v));
  return !configurado && String(u.perfil ?? "").toLowerCase() === "admin";
}

/* Para as rotas da API: devolve quem é (nome) ou null se não pode. */
export async function usuarioDisciplinar(): Promise<{ nome: string } | null> {
  const s = await getServerSession(authOptions);
  const u = s?.user as any;
  if (!u || !(await temAcessoDisciplinar(u))) return null;
  return { nome: String(u.name || u.login || "usuário") };
}

/* Para as páginas: sem acesso, volta para a ficha. */
export async function exigirDisciplinar() {
  const s = await getServerSession(authOptions);
  if (!s?.user) redirect("/login");
  if ((s.user as any).precisaTrocar) redirect("/trocar-senha");
  if (!(await temAcessoDisciplinar(s.user as any))) redirect("/ficha");
  return s;
}
