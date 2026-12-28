# Tanıtım metinleri (güncelleme: 2026-12-28)

Hiçbiri yayınlanmadı. Paylaşan ve son sözü söyleyen Tahir Ali Cengiz. Satın alınmış link, oy ya da yorum isteme yok.
Yöntem sayfasına link veren metinler, sayfa yayına girdikten sonra kullanılır.

## Hangi kanalda ne

| Sıra | Kanal | Metin | Dikkat |
|---|---|---|---|
| 1 | GitHub ve LinkedIn profili | §1 | 5 dakika, risksiz |
| 2 | LinkedIn (TR, EN) | §2 | kendi ağın, ilk geri bildirim |
| 3 | Listelere öneri | §6 | liste başına bir öneri, aynı gün hepsi değil |
| 4 | r/LocalLLaMA | §3 | kuralları önce sen oku; soru cevaplayabileceğin bir gün |
| 5 | Hacker News | §4 | **metni sen yazarsın**, hazır metin yapıştırılmaz |
| – | X, Hugging Face yorumları | §2, §5 | fırsat oldukça |

## 1. Profil linkleri

- **GitHub:** Settings, Public profile, URL alanı. Bugün `https://tahircengiz.github.io/LLMScale/` yazıyor; `https://llmscale.app/` olmalı.
- **LinkedIn:** profil, Contact info, Website: `https://llmscale.app/`. İstersen Featured bölümüne de ekle. Bugünkü hali kontrol edilmedi.
- **GitHub deposu:** About adresi doğru. İstenirse `vram-calculator` ve `qlora` konu etiketleri eklenir.

## 2. LinkedIn ve X

**LinkedIn, Türkçe**

> Bir LLM'in ne kadar GPU belleği istediğini hesaplayan açık kaynak bir araç geliştirdim: LLMScale.
>
> Çoğu hesaplayıcı parametre sayısını iki ile çarpıp geçiyor. Oysa KV cache, attention türü, MoE yapısı ve vLLM'in kendi ek yükü sonucu ciddi biçimde değiştiriyor. LLMScale bunları modelin Hugging Face'teki config.json dosyasından okuyor.
>
> Sonuçları gerçek vLLM açılışlarıyla karşılaştırdım ve sapmaları da yayınladım: 12 GB'lık tek bir kartta 19 açılışta ek yük tahmini en çok 0,24 GiB saptı. Veri merkezi GPU'larını kendim ölçmedim; bunu da yazdım.
>
> Ücretsiz, hesap istemiyor, tarayıcıda çalışıyor. Kod ve çevirilerde yapay zekâdan yararlandım. Yanlış bir sayı görürseniz lütfen söyleyin.
>
> https://llmscale.app/tr/
> Yöntem ve ölçümler: https://llmscale.app/tr/methodology.html

**LinkedIn, English**

> I built LLMScale, an open-source calculator for how much GPU memory an LLM needs.
>
> Many calculators multiply the parameter count by two and stop. The KV cache, the attention type, MoE layers and vLLM's own overhead can change the answer a lot. LLMScale reads them from the model's config.json on Hugging Face.
>
> I compared it with real vLLM startups and published the misses too. Over 19 startups on one 12 GB card, the overhead estimate was at most 0.24 GiB off. I have not measured datacenter GPUs myself, and the page says so.
>
> It is free, needs no account and runs in your browser. I used AI for parts of the code and the translations. If you find a wrong number, please tell me.
>
> https://llmscale.app/
> Method and measurements: https://llmscale.app/methodology.html

**X**

> How much GPU memory does an LLM really need? LLMScale reads the model's config.json and counts weights, KV cache, MoE and vLLM overhead. Free, open source, runs in your browser. I also published where it is wrong: https://llmscale.app/methodology.html

## 3. r/LocalLLaMA

Kurallar kaynağından doğrulanamadı: Reddit otomatik erişimi engelliyor. İkincil kaynaklara göre tanıtım payı en çok
%10 olmalı, bağlantın açıkça yazılmalı ve gönderi için alt dizinde az miktarda karma gerekiyor. Paylaşmadan önce kenar
çubuğundaki kuralları oku; özellikle AI ile yazılmış metin ve kendi projesini tanıtma maddelerine bak.

**Title**

> I compared my VRAM calculator with 19 real vLLM startups. Here is where it is wrong

**Body**

> I'm the author of LLMScale, a free and open-source VRAM calculator (AGPL-3.0). I used AI for parts of the code, the translations and this draft.
>
> I started vLLM 0.31.0 19 times on an RTX 4070 Ti and compared its logs with my estimates:
>
> - Overhead beyond weights and KV cache: at most 0.24 GiB off.
> - Weights: at most 7% off. The worst is Gemma 3 4B, where vLLM loads more than I count.
> - Decode speed: 39 of 42 measurements within 10%. MoE models are the hard case, up to 21% off.
> - Published numbers for other GPUs: 7 of 12 within 15%. The worst is gpt-oss-120b on eight B200s, 44% off.
>
> The constants were fitted on that same card, so this is not proof for yours. I have no datacenter or multi-GPU measurements of my own.
>
> Why not params × 2? DeepSeek-V3 is a good example. At 8k context its MLA cache takes 0.54 GiB, while the usual formula with hidden_size / heads gives 13.34 GiB.
>
> Tables and formulas: https://llmscale.app/methodology.html
> Calculator: https://llmscale.app/
> Source: https://github.com/tahircengiz/LLMScale
>
> If you have a vLLM startup log from a bigger card, I would like to compare it. Please say if a number looks wrong.

Ziyaretler çerezsiz ve anonim sayılıyor; seçilen model adreste durduğu için sayaca da gidiyor. Sorulursa böyle söyle.

## 4. Hacker News (Show HN)

**Hazır metin yok, bilerek.** Kurallar açık: Show HN sayfası ve genel kurallar, üretilmiş metnin gönderilere ve
yorumlara konmasını istemiyor; genel kurallar AI ile düzenlenmiş metni de kapsıyor (2026-12-28'de okundu). Bu dosyanın
eski sürümündeki İngilizce yorum bu yüzden kaldırıldı. Başlığı ve ilk yorumu kendi cümlelerinle yaz; İngilizcenin
kusursuz olması gerekmiyor.

Kurallardan işe yarayanlar:
- Başlık `Show HN:` ile başlar. Gereksiz sayı ve sıfat yok.
- Üzerinde kendin çalıştığın, hemen denenebilen bir şey olmalı; üyelik istememesi artı.
- "Çabucak üretilmiş" projeler istenmiyor: neden ve nasıl yaptığını anlat.
- Arkadaşlardan oy ya da yorum isteme. Paylaştıktan sonra birkaç saat başında ol.

Yazarken cevaplayabileceğin sorular:
1. Bu aracı yapmana hangi somut iş ya da hata yol açtı?
2. Seni en çok şaşırtan ölçüm hangisiydi?
3. Nerede yanılıyor, neyi henüz ölçemedin?
4. AI'ı nerede kullandın, sonucu nasıl kontrol ettin?
5. Okuyandan ne istiyorsun (log, hatalı model)?

Kaynaklar: [Show HN](https://news.ycombinator.com/showhn.html), [genel kurallar](https://news.ycombinator.com/newsguidelines.html)

## 5. Hugging Face tartışmaları

Yalnız biri gerçekten bellek ya da GPU sorusu sorduğunda. Önce soruyu cevapla, sonra linki ver:

> For `<context>` tokens and `<N>` users I get about `<X>` GiB: `<weights>` for weights, `<kv>` for the KV cache and the rest for vLLM. You can change the settings here: https://llmscale.app/?m=<HF_ID>. I'm the author, so please tell me if it disagrees with what you see.

## 6. Listelere öneri

Durum ve kurallar 2026-12-28'de GitHub'dan okundu. Her öneri ayrı onay ister. Açıklamada projenin sahibi olduğunu yaz.

| Liste | Yer | Kural | Not |
|---|---|---|---|
| [rafska/awesome-local-llm](https://github.com/rafska/awesome-local-llm) (3.175★) | Hardware, öteki iki hesaplayıcının yanı | fork, README, PR ve kısa açıklama | **ilk aday**; son birleşen PR 2025-09, cevap yavaş olabilir |
| [tensorchord/Awesome-LLMOps](https://github.com/tensorchord/Awesome-LLMOps) (5.994★) | Chimeraforge'un bulunduğu tablo | öneri başına ayrı PR, önce eski önerileri ara, alfabetik sıra, rozet betiği | etkin |
| [WangRongsheng/awesome-LLM-resources](https://github.com/WangRongsheng/awesome-LLM-resources) (9.232★) | "How Much VRAM" kaydının bölümü | yazılı kural yok | etkin |
| [InftyAI/Awesome-LLMOps](https://github.com/InftyAI/Awesome-LLMOps) (278★) | araçlar | "Project Request" issue'su | etkin |
| [msb-msb/awesome-local-ai](https://github.com/msb-msb/awesome-local-ai) (351★) | hesaplayıcı satırı | yerelde çalışan, açık kaynak, kayıtsız; açıklama 100 karakterin altında | listenin sahibi kendi hesaplayıcısını öne çıkarıyor; düşük öncelik |

Kayıt metni (100 karakterin altında):

> [LLMScale](https://llmscale.app/) - Open-source VRAM and speed calculator that reads any model's config.json

Öneri açıklaması:

> Adds LLMScale, a free, open-source (AGPL-3.0) calculator that runs in the browser. It estimates weights, KV cache and vLLM overhead from a model's config.json. The method and the measured errors are at https://llmscale.app/methodology.html. I am the author.

Şimdilik önerilmeyenler: Hannibal046/Awesome-LLM ve janhq/awesome-local-ai (durgun), xlite-dev/Awesome-LLM-Inference
(makale listesi), sihyeong/Awesome-LLM-Inference-Engine (yalnız motorlar), vince-lam/awesome-local-llms (yıldıza göre sıralı).
