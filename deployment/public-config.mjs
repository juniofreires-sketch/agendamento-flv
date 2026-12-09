// Apenas configuração destinada ao navegador. Nunca aceitar chaves de serviço.
export function publicConfig(env = process.env) {
  let url;
  try { url = new URL(env.SUPABASE_URL); } catch {
    throw new Error('Configure SUPABASE_URL com a origem HTTPS do backend homologado.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('SUPABASE_URL deve ser uma origem HTTPS sem credenciais, caminho ou parâmetros.');
  }
  const key = env.SUPABASE_PUBLISHABLE_KEY || '';
  let validKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!validKey && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) {
    try {
      const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
      validKey = claims.role === 'anon';
    } catch { /* Configuração inválida; não registrar o valor recebido. */ }
  }
  if (!validKey) throw new Error('Use somente a chave pública publishable ou anon do Supabase. Chaves de serviço são proibidas.');
  return Object.freeze({ supabaseUrl: url.origin, supabasePublishableKey: key });
}
