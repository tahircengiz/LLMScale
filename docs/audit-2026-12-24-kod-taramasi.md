# Kod taraması ve hata raporu (2026-12-24)

> **Durum (2026-12-25): 35 hatanın hepsi düzeltildi.** Aşağıdaki metin tarama günündeki hâli anlatır; satır numaraları `e2be715d` içindir.
>
> - Y1, Y2, O1, O2, O3, O13, O14, O16: [#31](https://github.com/tahircengiz/LLMScale/pull/31); yazı metinlerindeki sayılar [#35](https://github.com/tahircengiz/LLMScale/pull/35)
> - Y3, Y4, Y5, Y6, O7, O8, O9, D10, D11, D12, D13: [#34](https://github.com/tahircengiz/LLMScale/pull/34)
> - O4, O5, O6, O10, O11, O12, D4, D5, D6, D7, D8, D9: [#33](https://github.com/tahircengiz/LLMScale/pull/33)
> - O15, D1, D2, D3: [`0bb65774`](https://github.com/tahircengiz/LLMScale/commit/0bb65774)
> - Yapay zekâ uyarı barı: [#32](https://github.com/tahircengiz/LLMScale/pull/32)

**Kapsam:** `main` @ `e2be715d` ve o gün commit'siz duran domain geçişi değişiklikleri. Tarama salt okunurdu; kod düzeltilmedi.

**Sonuç:** 35 hata: 6 yüksek, 16 orta, 13 düşük. Typecheck, 48 test betiği ve build temiz geçiyor, yani mevcut testler bu hataların hiçbirini yakalamıyor.

**Kanıt sütunu**
- **Üretildi:** hata çalıştırılarak görüldü (node, geçici git deposu, tarayıcı ya da canlı sayfa).
- **Kısmen:** hatanın bir parçası çalıştırıldı, kalanı koddan okundu.
- **Okundu:** kodda izlendi, çalıştırılmadı. Düzeltmeden önce yeniden üretilmeli.

## Önerilen düzeltme sırası

1. **Yayın hattı (Y1, Y2, O1, O2, O3):** takılan "Geri çek" ve yanlış bellek kartı canlı siteyi etkiliyor.
2. **Arayüz girişi (Y3 ile Y6 arası, O7, O8, O9):** kullanıcı yanlış sayı görüyor ya da ayarı istemeden değişiyor.
3. **Model okuma (O4, O5, O6):** GGUF Q8, LoRA ve float32 repoları yanlış boyutlanıyor.
4. **Domain geçişi (O15, D1, D2, D3):** geçişten önce kapatılmalı; bugün canlıyı etkilemiyor.

## Yüksek

### Y1. "Geri çek" ilk denemede yarıda kalırsa kalıcı takılıyor · Üretildi
- **Yer:** [newsroom/publish.ts:123](../newsroom/publish.ts)
- **Tetik:** live modda yazı geri çekilir, silme commit'i atılır, ardından build, push ya da deploy bir kez hata verir.
- **Sonuç:** yazı canlıda kalır. Sonraki her deneme "nothing to commit" hatasıyla düşer; geçici git deposunda 3 tekrarın 3'ü de düştü. Araya yeni bir onay girerse kilit çözülür.
- **Düzeltme:** stage'de değişiklik yoksa commit'i atla, build ve push'a devam et.

### Y2. Haber yazılarındaki bellek kartı yanlış sayı gösteriyor · Üretildi, canlıda görüldü
- **Yer:** [newsroom/draft.ts:223](../newsroom/draft.ts), `feedArch()`
- **Sebep:** yazının metni modelin tam mimarisiyle hesaplanıyor; kart ise sliding window, hibrit katman, MoE ve sıkıştırılmış attention alanları atılmış kopyayla.
- **Sonuç:** aynı sayfada iki farklı sayı var. Örnekler (8k context; ALoDLM canlı sayfada iki sayısıyla da görüldü, diğerlerinde sayıların bir kısmı aynı commit'in build çıktısından):

| Yazı | Metin | Kart |
|---|---|---|
| ALoDLM-8B, INT4 | 8,87 GiB | 5,90 GiB |
| LFM2.5-24B-A2B, INT4 | 13,54 GiB | 12,50 GiB |
| Nemotron Dory 4B, FP8 | 8,05 GiB | 6,89 GiB |
| DeepSeek V4.1 Flash GGUF, INT4 | 374,9 GiB | 350,3 GiB |

- Uzun context'te fark büyür: Gemma 4 31B için 128k'da KV cache 13,9 GiB, kırpılmış mimariyle 120 GiB.
- **Düzeltme:** `FeedArch` hesabı etkileyen tüm alanları taşısın; yayındaki 8 `hf` yazısı yeniden üretilsin.

### Y3. Geç gelen Hub yanıtı yeni model seçimini eziyor · Üretildi (Fine-tune sayfası)
- **Yer:** [src/components/ModelPicker.tsx:128](../src/components/ModelPicker.tsx), [src/pages/TrainPage.tsx:50](../src/pages/TrainPage.tsx), [src/pages/VllmPage.tsx:79](../src/pages/VllmPage.tsx); aynı desen `FitPage.tsx:44` ve `PlanPage.tsx:80`'de
- **Tetik:** yavaş yanıt veren bir modele, hemen ardından başka bir modele tıklanır.
- **Sonuç:** sayfa ya eski modele geri döner ya da yeni modelin adı altında eskisinin sayılarını gösterir.
- **Düzeltme:** istek sayacı; yalnız son isteğin yanıtını uygula.

### Y4. Sayı yazarken alan değeri bozuyor · Üretildi (Plan sayfası)
- **Yer:** [src/components/ui.tsx](../src/components/ui.tsx) `NumberInput`, [src/pages/PlanPage.tsx:176](../src/pages/PlanPage.tsx)
- **Tetik ve sonuç:** context alanına `16384` yazınca **2566384**, TTFT alanına `0.5` yazınca **0.0015** kalıyor. Değer URL'ye de yazılıyor.
- **Aynı desen (okundu):** `VllmPage.tsx:242`, `TrainPage.tsx:194`, `Controls.tsx:102,137,204`.
- **Düzeltme:** alan yazılırken ham metni tutsun; alt sınırı alandan çıkınca uygulasın.

### Y5. Ayarın açıklamasına tıklamak ayarı değiştiriyor · Üretildi (Fine-tune sayfası)
- **Yer:** [src/components/ui.tsx:57](../src/components/ui.tsx) `Field`
- **Sebep:** düğme grubu `<label>` içinde; tarayıcı tıklamayı ilk düğmeye iletiyor.
- **Sonuç:** METHOD açıklamasına tıklayınca LoRA, QLoRA'ya dönüyor. Aynı desen Plan ve hesaplayıcıdaki hassasiyet seçimlerinde de var (okundu).
- **Düzeltme:** düğme gruplarında `role="group"` ve `aria-labelledby`.

### Y6. Esc, açık listeyi kapatırken araçtan da çıkarıyor · Üretildi (varsayılan arayüz)
- **Yer:** [src/components/choice.tsx:137](../src/components/choice.tsx), [src/dev/DevApp.tsx:296](../src/dev/DevApp.tsx)
- **Sonuç:** GPU listesi açıkken Esc'e basınca kullanıcı ana sayfaya atılıyor.
- **Düzeltme:** liste açıkken Esc olayını durdur.

## Orta

| No | Hata | Yer | Kanıt |
|---|---|---|---|
| O1 | Commit bir kez düşerse yayın kuyruğu kilitleniyor: stage'de kalan dosya yüzünden `git pull --rebase` sonraki her denemede reddediliyor. | `newsroom/publish.ts:111-138` | Üretildi |
| O2 | Taslağa `https://` içermeyen bir kaynak kaydedilince panel listesi ve o taslağın sayfası 500 veriyor; panelden onarılamıyor. | `scripts/feedRender.ts:110`, `newsroom/panel.ts:409` | Üretildi |
| O3 | "Yeniden yaz", Claude'a ulaşılamasa da eski taslağı siliyor; API anahtarı yokken taslak kayboldu. | `newsroom/panel.ts:401` | Üretildi |
| O4 | GGUF adında Q8 ya da F16 geçse de ağırlık INT4 sayılıyor. Sage-A1.5-Q8_0: sayfa 18,5 GiB, dosya 35,2 GiB. | `src/lib/hf.ts:488` | Üretildi |
| O5 | LoRA adapter reposu, adapter'ın parametre sayısıyla boyutlanıyor. Qwen4-35B LoRA: 0,09 GiB ağırlık, taban model 66 GiB. | `src/lib/hf.ts:694` | Üretildi |
| O6 | `torch_dtype: float32` modeller FP32 seçiliyor; vLLM 0.31.0 bunları varsayılan olarak 16-bit'e indiriyor. OLMo-2-1B: 5,53 yerine 2,77 GiB. | `src/lib/hf.ts:511` | Üretildi; vLLM davranışı kaynağından okundu |
| O7 | Fine-tune linkindeki sayılar denetlenmiyor: `b=-8` ile "<0.01 GiB, fits, -39%" görünüyor. | `src/pages/TrainPage.tsx:25` | Üretildi |
| O8 | Plan linkinde geçersiz hassasiyet (`wd=fp4`) kabul ediliyor; motor bu değerle NaN döndürüyor. | `src/pages/PlanPage.tsx:53` | Kısmen |
| O9 | Quantize modelin parametre sayısını elle değiştirmek ağırlığı değiştirmiyor: 8B'yi 70B yapınca 5,31 GiB kalıyor, 36,34 olmalı. | `src/components/ModelPicker.tsx:170` | Kısmen |
| O10 | KV cache'i FP8 gelen NVIDIA modellerinde komut 16-bit varsayıyor: 8k context'te `--max-num-seqs 65`, FP8 ile 131 sığıyor. "Accuracy" uyarısı da yanlışlıkla tam hassasiyet diyor. | `src/lib/vllm.ts:19,114` | Üretildi |
| O11 | Trafik raporunda ülke sayısı 10'da kalıyor; 25 ülke verildi, 10 yazdı. | `scripts/traffic.ts:474` | Üretildi |
| O12 | Rehber sayfasından hesaplayıcıya geçen ziyaretçi "paylaşılan link" sayılıyor, seçtiği model de sayılmıyor. | `scripts/traffic.ts:415` | Üretildi |
| O13 | Başarısız yayın 10 dakika beklemeden 30 saniyede bir yeniden deneniyor; Y1 ile birleşince sürekli döngü olur. | `newsroom/panel.ts:81` | Okundu |
| O14 | Haber başka bir Hugging Face reposuna link veriyorsa yazıya o modelin kartı eklenebiliyor. | `newsroom/draft.ts:164` | Okundu |
| O15 | Domain geçişi yarıda kesilirse komutu tekrarlamak onarmıyor: 12 HTML dosyası eski adreste kaldı ama "already matches" yazdı. | `scripts/set-domain.ts:81` (commit'siz) | Üretildi |
| O16 | Eski sekmede "Onayla", aynı kimlikle yeniden yazılmış ve görülmemiş metni yayınlayabiliyor. | `newsroom/panel.ts` onay formu | Okundu |

## Düşük

| No | Hata | Yer | Kanıt |
|---|---|---|---|
| D1 | `foo.co.uk` alt alan adı sanılıyor, yanlış DNS kaydı öneriliyor. | `scripts/set-domain.ts:32` (commit'siz) | Üretildi |
| D2 | `verify-domain.ts` adres `https://` içermiyorsa hata atıyor; `set-domain.ts` aynı biçimi kabul ediyor. | `scripts/verify-domain.ts:31` (commit'siz) | Okundu |
| D3 | Trafik SQL'inde host sabit; domain geçişinden sonra yeni ziyaretler gelmez. | `docs/traffic-report.md:138` | Okundu |
| D4 | Parametre sayısı bilinmeyen model "edge" görevinde 83/100, "great" alıyor. | `src/lib/fit.ts` `edgeSizeCrit` | Üretildi |
| D5 | Gemma 4 E4B/12B gibi `any-to-any` modeller sohbette "üretken mi bilinmiyor" uyarısı alıyor (100 yerine 91). | `src/lib/fit.ts` `extractCaps` | Üretildi |
| D6 | Adında "decoder" geçen model kod modeli, `r16` geçen model reasoning modeli sayılıyor. | `src/lib/fit.ts` `extractCaps` | Üretildi |
| D7 | `ctx=0.3` linki context'i 0 yapıyor, KV cache 0 GiB çıkıyor. | `src/lib/urlState.ts` | Üretildi |
| D8 | safetensors'ı ve adında boyutu olmayan repoda (BAAI/bge-m3) config okunduğu hâlde mimari atılıyor, 0 parametre görünüyor. | `src/lib/hf.ts:656` | Üretildi |
| D9 | `llms-full.txt`, GQA kullanmayan modele de GQA yazıyor (Phi-3 mini: 32/32 head). | `scripts/llmsTxt.ts:116` | Üretildi |
| D10 | Araçtan ana ekrana dönünce sekme başlığı araçta kalıyor. | `src/dev/DevApp.tsx:150` | Üretildi |
| D11 | Custom alanlarına 0 ya da negatif head yazılabiliyor; KV cache NaN ya da negatif çıkıyor. | `src/components/ModelPicker.tsx:170` | Kısmen |
| D12 | Dil önerisi eski adresin çevirisine götürüyor; vLLM sayfasındaki "H100'e geçildi" uyarısı kayboluyor; Compare'de hatalı sütun yeniden denenmiyor. | `LangSuggest.tsx:25`, `VllmPage.tsx:48`, `ComparePage.tsx:71` | Okundu |
| D13 | Erişilebilirlik: adsız arama ve seçim alanları, `dialog` rolü olmayan arama penceresi, çevrilmemiş "gated" rozeti. | `PlanPage`, `ComparePage`, `GpuFit.tsx:296`, `DevApp.tsx` | Okundu |

## Karar bekleyenler (hata mı, tercih mi belli değil)

- **Yapay zekâ uyarı barı varsayılan arayüzde yok.** `AiNote` yalnız klasik arayüzde çiziliyor ([src/App.tsx:109](../src/App.tsx)). STATUS.md barı 12 dilde canlı diye yazıyor. **Öneri:** varsayılan arayüze de eklemek, çünkü site geneli diye tasarlanmıştı.
- **Panelde Onayla, `main`'de birikmiş her şeyi canlıya alıyor.** Domain değişikliği `main`'e girerse ilk haber onayı onu da yayınlar. **Öneri:** geçiş sırasında paneli `local` moda almak.

## Taranmayanlar

- `src/locales/*` ve `scripts/locales/*` çevirileri, `configGlossary.ts`, `analytics.ts`, `palette.ts`, `sources.ts`, `pageMeta.ts`, `scripts/test-feed.ts`, `scripts/sweep-kit.ts`, `scripts/compare-fixtures.ts`.
- `src/dev/intent.ts`, `SpotlightBar.tsx`, `GlassLangMenu.tsx`, `copy.ts` ve `glass.css`'in ikinci yarısı.
- Safari, Firefox, dokunmatik ekran ve ekran okuyucu denenmedi. Arayüz denemelerinde Hub yanıtları taklitti.
- GPU katalog değerleri datasheet'lerle yeniden karşılaştırılmadı.
