// Ligação à base de dados da agenda.
// Enquanto supabaseUrl estiver vazio, a agenda corre em MODO DEMONSTRAÇÃO
// (base de dados dentro do browser, com dados inventados). Ver README, passo 4.
export const CONFIG = {
  supabaseUrl: '',      // ex.: https://abcdefghijkl.supabase.co
  supabaseChave: '',    // chave publicável (Project Settings → API Keys → publishable / anon)
};
export const MODO_DEMO = !CONFIG.supabaseUrl;
