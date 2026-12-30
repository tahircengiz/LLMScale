# LLMScale hesaplayıcısı Claude Explore'da — teknik spec

Durum: **SPEC ONAYLI** (2026-12-20) · A1–A3 önerildiği gibi (yalnız İngilizce, forma uygulama v1.1, ek sayfa yok) ·
dal `worktree-explore-artifact` · uygulandı; özel artifact oluştu, claude.ai içi doğrulama sürüyor

## 1. Hedef ve başarı ölçütü

LLMScale'in VRAM hesaplayıcısını claude.ai'da bir artifact olarak yayınlamak; sahibi onu Share ile
[Claude Explore](https://claude.com/blog/explore-artifacts) galerisine koyar. İzleyici hazır listeden model ve donanım
seçer, listede olmayan bir modeli config.json yükleyerek hesaplar, isterse kendi Claude'undan öneri alır. Sitenin kendisi
değişmez.

Başarı ölçütü:
- **S1 Ağ:** yayınlanan artifact'te her özellik denendiğinde artifact'in kendi dosyaları dışında hiçbir hosta istek
  gitmez (tarayıcı ağ kaydı).
- **S2 Liste:** `gpus.ts`'teki 45 donanımın ve §3.2 listesindeki her modelin hepsi seçilebilir. Liste modellerinde
  ağırlık, KV ve toplam VRAM, sitenin aynı girdilerdeki sonucuyla birebir aynıdır (test: üretici çıktısı ile
  `resolveModel`; tarayıcıda 5 model gözle).
- **S3 Yükleme:** `scripts/fixtures/repos` altındaki 23 kayıtta config.json ile KV sitedekiyle aynıdır; parametre
  kaynağı config ya da index olduğunda ağırlık sitenin ±%2'si içindedir; kaynak sonucun yanında yazar.
- **S4 Claude:** izin verilince danışman en az bir kez hesap aracını çağırır ve cevaptaki VRAM sayıları motorun
  döndürdüğüyle aynıdır. `sample` yoksa panel hiç görünmez.
- **S5 Site:** `typecheck` ve `test:all` GTR9'da geçer; sitenin `build` çıktısı, git tarihinden gelen `dateModified` ve `<lastmod>` dışında öncekiyle aynıdır.

## 2. Kapsam

İçinde: hesaplayıcı (model, quant, bağlam, eşzamanlı kullanıcı, sonuç dökümü, sığan donanımlar), yerel model araması,
config yükleme, Claude danışmanı, İngilizce arayüz.

Dışında (v1): Fit, vLLM, Compare, Train, Serving, Plan ve GPU karşılaştırma sayfaları; Hugging Face'te canlı arama
(artifact CSP'si dış isteği engeller); query string'li paylaşım linki (artifact adresinde yalnız `#ad` taşınır); dil
menüsü; Umami.

## 3. Donanım ve model listesi

### 3.1 Donanım (K2)

llmscale'deki donanımların hepsi, `src/lib/gpus.ts`'ten doğrudan: 45 kayıt (tüketici, iş istasyonu, veri merkezi, AMD
Instinct, Apple M serisi, Ryzen AI Max+ 395, DGX Spark, Jetson AGX Orin). Yeni veri yazılmaz; site listesi güncellenince
artifact bir sonraki build'de aynı listeyi alır.

### 3.2 Model listesi (K3)

Büyük ailelerin en çok kullanılan modelleri. Kural:
- **Aileler (12):** Qwen, Llama, Gemma, DeepSeek, Mistral, gpt-oss, Phi, GLM, Kimi, Nemotron, Granite, MiniMax.
- **Sıra:** ailenin resmi Hugging Face organizasyonunda son 30 günün indirme sayısı (Hub'ın `downloads` alanı).
- **Yalnız metin üreten LLM'ler:** text-generation, image-text-to-text ve any-to-any görevleri. Gömme, TTS, ASR, OCR,
  guard ve görüntü/video üretim modelleri dışarıda.
- **Kopya yok:** base yerine instruct sürümü; organizasyonun kendi FP8/NVFP4/GGUF/QAT kopyaları ayrı kayıt olmaz,
  çünkü hesaplayıcının quant seçimi bunları kapsıyor. Mimarisi birebir aynı çıkan iki model, üreticide (§3.3)
  tek kayıtta birleşir; indirmesi çok olan kalır.
- **Aile başına ilk 6;** mevcut 41 modellik katalog (`KNOWN_MODELS`) her durumda listede.
- **Gated repolar:** sitenin `resolveModel`'i gibi: katalogdaki mimari ya da Unsloth'un açık kopyasının config'i (K5).
- Motorun okuyamadığı ya da yer tutucu mimariye düşen model listeye girmez; üretici raporlar.

Katalogda olmayıp eklenecek adaylar (Hub verisi, 2026-12-20; indirme son 30 gün):

| Aile | Yeni aday | İndirme |
|---|---|---|
| Qwen | Qwen/Qwen3-4B-Instruct-2507 | 16,6 M |
| Qwen | Qwen/Qwen3-14B | 12,1 M |
| Qwen | Qwen/Qwen3-0.6B | 11,2 M |
| Gemma | google/gemma-4-E4B-it | 3,3 M |
| Gemma | google/gemma-4-E2B-it | 2,5 M |
| DeepSeek | deepseek-ai/DeepSeek-V3.2 | 14,3 M |
| DeepSeek | deepseek-ai/DeepSeek-R1 | 2,2 M |
| DeepSeek | deepseek-ai/DeepSeek-V4-Flash-0731 | 0,86 M |
| DeepSeek | deepseek-ai/DeepSeek-R1-Distill-Qwen-32B | 0,77 M |
| Mistral | mistralai/Mistral-Large-4-1T-A52B | 0,69 M |
| Mistral | mistralai/Ministral-3-14B-Instruct-2512 | 0,21 M (+ Reasoning sürümü 0,30 M, aynı mimari) |
| Mistral | mistralai/Ministral-8B-Instruct-2410 | 0,23 M |
| Mistral | mistralai/Mistral-Small-3.1-24B-Instruct-2503 | 0,20 M |
| Phi | microsoft/Phi-4-mini-instruct | 0,31 M |
| Phi | microsoft/phi-4 | 0,26 M |
| GLM | zai-org/GLM-5.3-Flash | 3,5 M |
| GLM | zai-org/GLM-5.2 | 1,3 M |
| GLM | zai-org/GLM-4.7-Flash | 0,64 M |
| GLM | zai-org/GLM-4.5-Air | 0,21 M |
| GLM | zai-org/GLM-4.5 | 0,20 M |
| Kimi | moonshotai/Kimi-K2.5 | 0,24 M |
| Kimi | moonshotai/Kimi-K3.1-Pro | 0,18 M |
| Kimi | moonshotai/Kimi-K2-Instruct | 0,15 M |
| Kimi | moonshotai/Kimi-K2.6 | 0,13 M |
| Nemotron | nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16 | 0,73 M |
| Nemotron | nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16 (listede NVFP4 0,66 M) | — |
| Nemotron | nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16 | 0,35 M |
| Nemotron | nvidia/NVIDIA-Nemotron-Nano-9B-v2 (listede FP8 0,38 M) | — |
| Granite | ibm-granite/granite-4.1-30b (listede fp8 0,63 M) | — |
| Granite | ibm-granite/granite-4.2-8b | 75 bin |
| Granite | ibm-granite/granite-4.0-h-micro | 72 bin |
| Granite | ibm-granite/granite-4.1-3b | 56 bin |
| Granite | ibm-granite/granite-4.0-h-tiny | 50 bin |
| MiniMax | MiniMaxAI/MiniMax-M3 | 0,40 M |
| MiniMax | MiniMaxAI/MiniMax-M2.5 | 0,12 M |
| MiniMax | MiniMaxAI/MiniMax-M2.7 | 97 bin |

Llama ve gpt-oss'ta ilk 6'nın hepsi zaten katalogda. Llama'da tek eksik `meta-llama/Meta-Llama-3-8B-Instruct`; gated,
açık kopyası çözülürse girer (K5). Birleştirmeden önce 41 + 37 aday; üretici 76 model yazdı (gated ve aynası olmayan
Meta-Llama-3-8B-Instruct düştü, Kimi-K2.6 K2.5 ile aynı mimaride olduğu için birleşti).

### 3.3 Liste dosyası ve üretici

- `scripts/explore/models.ts`: aileye göre gruplanmış, elle düzenlenen hfId listesi (K4).
- `scripts/genExploreModels.ts`: GTR9'da her model için sitenin `resolveModel`'ini çalıştırır, sonucu
  `src/explore/models.data.ts`'e yazar: hfId, görünen ad, aile, `ModelArch`, ağırlık ve KV dtype'ı. Aynı mimarileri
  birleştirir; okunamayanı ve yer tutucuya düşeni listeden çıkarıp raporlar. Dosya repoya girer ve sayfanın
  paketine gömülür (K10).
- `--suggest`: ailelerin güncel ilk 6'sını basar. Listeyi güncellemek elle yapılır.

## 4. Mimari

### 4.1 Dosyalar

Yeni:
- `explore/index.html` ve `vite.explore.config.ts` (`base: "./"`, çıktı `dist-explore/`, kökte `index.html`).
- `src/explore/main.tsx`, `ExploreApp.tsx` (durum ve düzen), `ExploreModelPicker.tsx` (yerel arama ve yükleme alanı).
- `src/explore/upload.ts`: config, index ve hf_quant_config okuma, parametre zinciri. Saf fonksiyonlar, ağ yok.
- `src/explore/advisor.ts` ve `AdvisorPanel.tsx`: `sample` çağrısı ve araçlar.
- `scripts/explore/models.ts`, `scripts/genExploreModels.ts`, `scripts/test-explore.ts` (`test:all` bunu kendiliğinden
  çalıştırır; ağ ve `dist-explore` gerektirmez).

Mevcut dosyalarda değişiklik (K8): `package.json`'a `build:explore` ve `explore:models` betikleri; `.gitignore`'a
`dist-explore`; `src/lib/hf.ts`'te `detectWeightDtype` ve `detectKvDtype`'a `export` (davranış değişmez);
`tsconfig.json`'un `include`'una `vite.explore.config.ts`; `src/index.css`'e `@source not "./explore";` (sitenin CSS'i
artifact bileşenlerinin sınıflarını almasın diye; artifact build'i bu satırı `@source "./"` olarak okur).

Yeniden kullanılan: `calc.ts`, `gpus.ts`, `perf.ts`; `Controls`, `Results`, `GpuFit`, `WeightsFit`, `ui.tsx` (hepsi
prop ile çalışıyor, yan etkisiz); `hf.ts`'in saf fonksiyonları (`archFromConfig`, `parseConfigJson`, `countParams`,
`paramsFromName`, `weightFileBytes`). `ModelPicker` kullanılmaz, çünkü Hub'a istek atıyor.

### 4.2 Artifact kısıtlarına uyum

- **Dış istek yok:** model verisi sayfanın paketinde (K10). `hf.ts`'in ağ fonksiyonları
  çağrılmaz; S1 bunu yayınlanan sayfada doğrular.
- **Durum:** URL yerine `claude.hot` snapshot (yeni sürüm yüklenince ayarlar geri gelir); son seçim `localStorage`'da,
  `try/catch` ile.
- **Arama etiketi:** `<title>` ve `<meta name="claude:search">`.
- **Lisans:** AGPL-3.0; altbilgide kaynak (github.com/tahircengiz/LLMScale) ve site
  (tahircengiz.github.io/LLMScale) linki.
- **Ölçüm yok:** Umami yüklenmez, `track()` zaten sessizce boş döner.
- Yazı tipi sistem fontu, CSS build'de üretiliyor; CDN gerekmiyor.

### 4.3 Config yükleme

- Sürükle-bırak, dosya seçme ya da yapıştırma. `config.json` zorunlu; `model.safetensors.index.json` ve
  `hf_quant_config.json` isteğe bağlı, aynı anda bırakılabilir. Model adı alanı (isteğe bağlı) adından tahmin için.
- Okuma: `parseConfigJson` ve `archFromConfig`; ağırlık dtype'ı config'ten, KV dtype'ı config ve hf_quant_config'ten.
- **Parametre zinciri** (kaynağı sonucun yanında yazar), ilk bulunan kullanılır:
  1. Kullanıcının elle yazdığı sayı ("elle").
  2. Index varsa ve ağırlıklar 16/32 bit ise: `metadata.total_size` ÷ bayt/parametre, Hub sayısı gibi
     `archFromConfig`'e verilir; ayrı saklanan çıkış tablosu düzeltmesi (`storedTiedHead`) böylece aynen çalışır
     ("dosya boyutundan"). Kuantize checkpoint'te index yalnız dosya boyutunu (`arch.shipped`) verir.
  3. `denseParamsOf`: sade modellerde config'ten sayım ("config'ten sayıldı"). 23 kayıtta 10 modeli saydı, 8'i ±%2
     içinde (2026-12-20 ölçümü).
  4. Model adından `paramsFromName` ("addan tahmin"). Hiçbiri yoksa sayı kutusu boş açılır ve sonuç beklenir.
- KV hesabı parametre sayısına bağlı değil: 23 kaydın 23'ünde aynı (2026-12-20 ölçümü).

### 4.4 Claude danışmanı

- Artifact `sample` yeteneği: izleyicinin kendi Claude'u ve kendi kotası. `claude.use("sample")` boş dönerse panel
  hiç çizilmez. İlk çağrı yalnız butonla (Claude izin sorar).
- Girdi: izleyicinin serbest metni (iş yükü, bütçe, eldeki donanım) ve mevcut seçimin özeti.
- Araçlar (sayfa fonksiyonları): `calculate({model, weightDtype, kvDtype, context, users, gpu?})` VRAM dökümünü ve
  sığan donanımları döndürür; `list_gpus({category?})`; `find_models({query})`. Sistem metni: "VRAM sayılarını yalnız
  araçlardan al."
- `modelTier: "default"` (doküman `quick`'i tavsiye için önermiyor). Web araması v1'de yok, çünkü araçlarla aynı
  çağrıda kullanılamıyor ve sayılar motordan gelmeli (K7).
- Cevap düz metin olarak (`textContent`) gösterilir.

### 4.5 Yayın akışı (K9)

1. GTR9: liste değiştiyse `npm run explore:models` (ağ ister, `models.data.ts`'i yeniler); `npm run build:explore` ile
   `dist-explore/` oluşur.
2. `dist-explore/` Mac'e `scp` ile alınır; Mac'ten `publish_files` (index.html ve assets). İlk yayından sonra
   `declare_capabilities({sample: {}})`.
3. Artifact yalnız sahibine açık başlar; Explore'a koymak sahibin Share/Publish adımı.
4. Site sürümünden sonra artifact'i yeniden yayınlamak, sürüm notlarına eklenen isteğe bağlı bir adım.

## 5. Test planı

- `test-explore.ts` (ağsız): yükleme zinciri 23 kayıtta (S3); üreticinin dönüştürme fonksiyonu fixture'larla (S2'nin
  veri kısmı); danışmanın `calculate` aracı ile `calc.calculate` aynı girdide aynı sonuç (S4'ün sayı kısmı).
- GTR9: `typecheck`, `test:all`, site `build` ve önceki dist ile tarih dışı diff (S5), `build:explore`.
- Tarayıcı, yayınlanan artifact'te: ağ kaydı (S1), 5 model site karşılaştırması (S2), bir config yükleme (S3),
  danışman (S4, sahibin hesabıyla).
- Dış izleyici: ikinci bir Claude hesabıyla açılıp danışman panelinin çıktığına bakılır (kullanıcı).

## 6. Kararlar

- **K1** (2026-12-20, kullanıcının sorusundan): model arama yolu = hazır liste ve config yükleme.
- **K2** (2026-12-20, kullanıcı): donanım = llmscale'deki tüm donanım (45).
- **K3** (2026-12-20, kullanıcı): model = büyük ailelerin en çok kullanılan modelleri; kural §3.2.
- **K4:** liste elle düzenlenen dosyada, `--suggest` yardımcısıyla; otomatik seçim yok. Neden: sürpriz repo girmesin,
  liste PR'da gözden geçirilebilsin.
- **K5** (uygulamada güncellendi): gated model, `resolveModel`'in katalog ya da açık kopya yolu çözerse girer; token
  kullanılmaz.
- **K6:** v1 yalnız İngilizce. Neden: Explore küresel; dil paketleri boyutu büyütür (§7 A1).
- **K7:** danışmanda web araması yok; sayılar yalnız motordan.
- **K8:** site koduna yalnız §4.1'deki üç küçük değişiklik.
- **K9:** build GTR9'da, yayın Mac'ten `publish_files` ile.
- **K10** (uygulamada): model verisi `src/explore/models.data.ts` olarak repoya girer ve pakete gömülür. Neden: build
  ağsız ve tekrarlanabilir kalır, veri PR'da görülür, sayfa hiçbir dosya çekmez.

## 7. Sorular (cevaplandı, 2026-12-20)

- **A1:** Arayüz dili: yalnız İngilizce (K6); Türkçe v1.1.
- **A2:** "Öneriyi forma uygula" butonu v1.1; v1'de öneri metin olarak gelir.
- **A3:** Kapsam dışı sayfalar v1'e girmez.

## 8. Riskler

- **Orta:** `sample`'ın Explore'daki dış izleyicide açık olduğu dokümanda yazmıyor. Önlem: ikinci hesapla prototip
  testi; çalışmazsa panel gizli kalır, hesaplayıcı etkilenmez.
- **Orta:** yeni mimarilerden bazıları motorda tam modellenmemiş olabilir. Önlem: üretici raporlar; site gibi
  "modellenmeyen" uyarısı sonuçta görünür.
- **Düşük:** `models.data.ts` zamanla eskir. Önlem: liste ya da motor değişince yeniden üretim.
- **Düşük:** Hub indirme sayıları her ay değişir; tablo 2026-12-20 anlık görüntüsü, kural kalıcı olan.

## 9. Uygulama sırası (tek PR)

1. `upload.ts` ve testi (S3).
2. Model listesi, üretici ve testi (S2 veri kısmı).
3. `ExploreApp`, model seçici, Vite girişi, `build:explore`.
4. Danışman (S4).
5. GTR9 doğrulaması, yalnız sahibine açık yayın, tarayıcıda S1–S4.
