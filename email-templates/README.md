# Supabase e-posta şablonları

Bu klasör sitede gösterilmez; şablonların sürüm geçmişini tutmak için burada.

| Dosya | Supabase'de yeri | Konu satırı |
|---|---|---|
| `confirm-signup.html` | Authentication → Emails → Templates → **Confirm signup** | `Further Engine: Doğrulama Kodunuz` |

Şablon değişkenleri: `{{ .Token }}` (8 haneli kod) ve `{{ .ConfirmationURL }}` (tek tık linki).
Kod uzunluğu Supabase'deki **Email OTP Length** ayarıyla (şu an 8) eşleşmeli.

Görseller ve font `https://further-engine.github.io/assets/...` altından yüklenir; bu
dosyaları taşırsan şablondaki `src` yollarını da güncelle.
