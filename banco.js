/* Maia Family Office: banco no Supabase (o mesmo do Minhas Economias, mesmo login).
   Uma tabela, office_docs, com um documento por linha (colecao, id, data).
   Imita o banco do artifact (doc().set/delete/onSnapshot, collection().add/onSnapshot),
   então a página segue igual. Recarrega tudo ao voltar pro app e quando o banco avisa de mudança. */
const Banco = (() => {
  const TABELA = 'office_docs';
  const sb = supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.key);
  const ouvintes = [];
  let linhas = [], userId = null, agendado = null;

  const snapDoc = r => ({ exists: !!r, data: () => r && r.data });
  const snapCol = rs => ({ docs: rs.map(r => ({ id: r.id, data: () => r.data })) });
  function avisa() {
    for (const o of ouvintes) {
      const rs = linhas.filter(r => r.colecao === o.col && (o.id == null || r.id === o.id));
      o.fn(o.id == null ? snapCol(rs) : snapDoc(rs[0]));
    }
  }

  async function recarrega(tentativa = 0) {
    const { data, error } = await sb.from(TABELA).select('colecao,id,data');
    if (error) {
      // token recém-emitido às vezes volta como "issued at future": a segunda tentativa passa
      if (tentativa < 2 && /future|issued at|jwt/i.test(error.message || '')) {
        await new Promise(r => setTimeout(r, 1200));
        return recarrega(tentativa + 1);
      }
      ouvintes.forEach(o => o.fail && o.fail(error));
      return;
    }
    linhas = data;
    avisa();
  }
  const agenda = () => { clearTimeout(agendado); agendado = setTimeout(recarrega, 0); };

  async function grava(col, id, data) {
    const { error } = await sb.from(TABELA).upsert(
      { user_id: userId, colecao: col, id, data, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,colecao,id' });
    if (error) throw error;
    linhas = linhas.filter(r => !(r.colecao === col && r.id === id)).concat({ colecao: col, id, data });
    avisa();
  }
  const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  const db = {
    doc(caminho) {
      const [col, id] = caminho.split('/');
      return {
        onSnapshot(fn, fail) { ouvintes.push({ col, id, fn, fail }); agenda(); },
        set: data => grava(col, id, data),
        async delete() {
          const { error } = await sb.from(TABELA).delete().match({ user_id: userId, colecao: col, id });
          if (error) throw error;
          linhas = linhas.filter(r => !(r.colecao === col && r.id === id));
          avisa();
        },
      };
    },
    collection(col) {
      return {
        onSnapshot(fn, fail) { ouvintes.push({ col, id: null, fn, fail }); agenda(); },
        async add(data) { const id = novoId(); await grava(col, id, data); return { id }; },
      };
    },
  };

  // ao vivo: o que o Claude (ou o outro aparelho) gravar aparece sem recarregar a página
  let canal = null;
  function aoVivo() {
    if (canal || !userId) return;
    canal = sb.channel('docs').on('postgres_changes',
      { event: '*', schema: 'public', table: TABELA, filter: 'user_id=eq.' + userId },
      () => { clearTimeout(agendado); agendado = setTimeout(recarrega, 300); }).subscribe();
  }

  async function sessao() {
    const { data } = await sb.auth.getSession();
    userId = data.session ? data.session.user.id : null;
    aoVivo();
    return data.session;
  }
  async function entra(email, senha) {
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) throw error;
    await sessao();
  }

  return { db, recarrega, sessao, entra };
})();
