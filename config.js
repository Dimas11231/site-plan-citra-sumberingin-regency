window.APP_CONFIG = {
  SUPABASE_URL: "https://nwagdkmphdqdybkrqmzl.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_fsKbqbhRWJgRWZ5QzO83wQ_gyTofaH5",
  STORAGE_BUCKET: "progress-photos"
};  

// Validasi ringan agar mudah dicek di Console (F12)
(function checkAppConfig() {
  const cfg = window.APP_CONFIG || {};
  const urlOk = typeof cfg.SUPABASE_URL === "string" && cfg.SUPABASE_URL.startsWith("https://");
  const keyOk = typeof cfg.SUPABASE_ANON_KEY === "string" && cfg.SUPABASE_ANON_KEY.trim().length > 10;
  if (!urlOk || !keyOk) {
    console.warn("[APP_CONFIG] URL atau API Key Supabase belum valid.", cfg);
  }
})();
