/* =========================================================================
   Further Engine — public çalışma zamanı ayarları
   -------------------------------------------------------------------------
   Buradaki değerler tarayıcıya iner, gizli DEĞİLDİR.
   hCaptcha SITE KEY herkese açıktır; eşleşen SECRET yalnızca
   Supabase Dashboard → Authentication → Attack Protection içinde durur.
   ========================================================================= */
window.FE_CAPTCHA = {
  provider: 'hcaptcha',
  // hCaptcha → Settings → Sitekey  (ör. "a1b2c3d4-....")
  // Boş bırakılırsa widget çizilmez ve captcha token'ı gönderilmez —
  // sunucuda captcha AÇIKSA bu durumda giriş/kayıt çalışmaz.
  siteKey: ''
};
