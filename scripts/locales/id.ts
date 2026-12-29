// Bahasa Indonesia: the words of the built guides (types.ts says what each one is).

import type { PageText } from "./types.ts";

const id: PageText = {
  section: { models: "Model", gpus: "GPU", concepts: "Konsep", feed: "Berita", crumbs: "Jalur navigasi" },
  join: { sentence: " ", list: ", ", colon: ": " },

  model: {
    direct: ({ name, ctx, bf16, int4, bf16Gpu, int4Gpu }) =>
      `${name} membutuhkan sekitar ${bf16} memori GPU pada BF16 dan ${int4} pada INT4 (konteks ${ctx}, satu pengguna); ${bf16Gpu === int4Gpu ? `${bf16Gpu} cukup untuk keduanya` : `${bf16Gpu} cukup pada BF16 dan ${int4Gpu} pada INT4`}.`,
    attention: {
      mla: ({ dims, ratio }) =>
        `Model ini menggunakan multi-head latent attention (MLA): setiap lapisan meng-cache satu vektor laten terkompresi berdimensi ${dims} per token, bukan kunci dan nilai untuk setiap head, sehingga cache KV-nya ${ratio} lebih kecil daripada hasil rumus biasa.`,
      mqa: ({ heads }) =>
        `Model ini menggunakan multi-query attention: semua ${heads} head kueri berbagi satu head kunci-nilai, sehingga cache KV-nya ${heads}× lebih kecil daripada yang dibutuhkan multi-head attention penuh.`,
      gqa: ({ heads, kvHeads, ratio }) =>
        `Model ini menggunakan grouped-query attention: ${heads} head kueri berbagi ${kvHeads} head kunci-nilai, sehingga cache KV-nya ${ratio} lebih kecil daripada yang dibutuhkan multi-head attention penuh.`,
      mha: ({ heads }) =>
        `Model ini menggunakan multi-head attention penuh: masing-masing dari ${heads} head-nya menyimpan kunci dan nilainya sendiri, sehingga cache KV sebesar yang dihasilkan oleh jumlah head-nya.`,
    },
    lede: {
      size: ({ name, params, layers }) => `${name} memiliki ${params} parameter dalam ${layers} lapisan.`,
      moe: ({ active, total }) =>
        `Ini adalah model mixture of experts (MoE) dengan sekitar ${active} dari ${total} parameternya aktif per token: memori harus menampung semuanya, sementara setiap token hanya melewati bagian yang aktif.`,
      context: ({ max, kv }) => `Model ini menerima konteks hingga ${max} token; satu pengguna pada panjang itu membutuhkan ${kv} cache KV pada FP16, di luar bobotnya.`,
      gated: "Repositorinya di Hugging Face bersifat gated, sehingga LLMScale menyertakan arsitekturnya dalam basis data bawaan.",
    },
    title: (name) => `Kebutuhan VRAM ${name}`,
    description: ({ name, ctx, bf16, int4 }) =>
      `VRAM ${name} (${ctx}): ${bf16} (BF16), ${int4} (INT4). Memori per presisi, GPU yang muat, pengguna & fine-tuning.`,
    h1: (name) => `${name}: berapa banyak VRAM yang dibutuhkan?`,
    oneUser: "satu pengguna",
    ctx: (k) => `konteks ${k}`,
    answer: ({ weights, kv, overhead, int4 }) =>
      `${weights} untuk bobot, ${kv} untuk cache KV, dan ${overhead} untuk overhead vLLM. Pada INT4, beban kerja yang sama membutuhkan ${int4}.`,
    specLayers: (n) => `${n} lapisan`,
    specMaxContext: (k) => `${k} konteks maks.`,
    specHeads: ({ heads, kvHeads }) => `${heads}/${kvHeads} head`,
    h2Memory: (name) => `Memori ${name} menurut presisi dan konteks`,
    thPrecision: "Presisi",
    kvCache: "cache KV",
    tableNote:
      "Satu pengguna, cache KV FP16, dan overhead vLLM pada satu GPU dengan nilai default-nya untuk kartu di bawah 70 GB. Kuantisasi memperkecil bobot, bukan cache KV, sehingga penghematannya menyusut seiring bertambahnya konteks.",
    h2Holds: "GPU tunggal mana yang dapat menampungnya",
    noSingleGpu: "tidak ada GPU tunggal yang dapat menampungnya; jumlah yang dibutuhkan ada di tabel di bawah.",
    fitNote: (ctx) =>
      `Pada konteks ${ctx} untuk satu pengguna, kartu terkecil lebih dulu. Kartu diskrit dianggarkan pada seluruh memorinya (default vLLM), perangkat memori terpadu pada porsi yang dapat dialamatkan GPU-nya, dan masing-masing membawa overhead vLLM dengan nilai default-nya sendiri.`,
    h2Count: (name) => `Berapa GPU yang dibutuhkan ${name}?`,
    count: {
      assume: ({ ctx, util, shared }) =>
        `Jumlah GPU paling sedikit untuk menyajikannya pada konteks ${ctx}, satu pengguna, dan cache KV FP16. Di bawah setiap jumlah: cara model dibagi dan memori yang dibutuhkan GPU yang paling penuh. vLLM dapat memakai ${util}% memori tiap GPU (nilai default-nya; ${shared}% pada memori terpadu), dan setiap GPU membawa overhead-nya sendiri.`,
      tp: ({ heads, kvHeads }) =>
        `TP n adalah paralelisme tensor pada n GPU: vLLM hanya menerima n yang membagi habis ${heads} head attention dan sesuai dengan ${kvHeads} head KV.`,
      pp: "PP n membagi lapisan menjadi n tahap pipeline, bila cara itu membutuhkan lebih sedikit GPU.",
      ep: "DP n + EP menjalankan n grup paralelisme data yang berbagi para ahli (expert).",
      over: (limit) => `>${limit}: lebih dari ${limit} GPU.`,
      unified: "✗: tidak muat; mesin memori terpadu dihitung sebagai satu perangkat.",
      apple: "Apple Silicon tidak tercantum karena vLLM tidak berjalan di sana.",
      estimate: "Jumlah ini adalah perkiraan: LLMScale belum pernah mengukur konfigurasi multi-GPU, jadi sisakan ruang.",
      method: "Cara angka-angka ini dihitung dan diperiksa (dalam bahasa Inggris)",
    },
    h2Users: "Berapa pengguna yang muat",
    doesNotFit: "tidak muat",
    usersNote: (ctx) => `Pengguna dengan konteks ${ctx} masing-masing, pada satu kartu. ✗: bobot tidak menyisakan ruang bahkan untuk satu pengguna.`,
    noCard: "Tidak ada satu kartu pun di sini yang dapat menampungnya pada presisi apa pun; menyajikannya berarti membaginya ke beberapa GPU dengan paralelisme tensor.",
    h2FineTune: (name) => `Fine-tuning ${name}`,
    thMethod: "Metode",
    thMemory: "Memori",
    thSmallestGpu: "GPU terkecil",
    modes: { full: "Fine-tuning penuh", lora: "LoRA (peringkat 16, perhatian)", qlora: "QLoRA (peringkat 16, perhatian)" },
    sharded: "beberapa GPU, di-shard",
    trainNote:
      "Panjang urutan 2.048, ukuran batch 1, checkpointing gradien aktif, Adam. Fine-tuning penuh menyimpan 16 byte per parameter sebelum aktivasi; QLoRA menyimpan model dasar yang dibekukan dalam NF4 4-bit.",
    h2Source: "Dari mana angka-angka ini berasal",
    kvFormula: {
      mla: "Dengan MLA, cache KV adalah <code>lapisan × (kv_lora_rank + qk_rope_head_dim) × byte × konteks × pengguna</code>.",
      heads: "Cache KV adalah <code>2 × lapisan × head kunci-nilai × dimensi head × byte × konteks × pengguna</code>.",
    },
    windowNote: ({ sliding, layers, window, pastWindow, fullLayers }) =>
      ` ${sliding} dari ${layers} lapisannya memperhatikan sliding window berisi ${window} token terakhir dan tidak menyimpan lebih dari itu, sehingga setelah melewatinya setiap token tambahan menambah ${pastWindow} KiB, yaitu porsi ${fullLayers} lapisan lainnya.`,
    source: ({ kvFormula, name, kib, windowNote }) =>
      `Bobot adalah <code>parameter × byte per parameter</code>. ${kvFormula} Untuk ${name}, itu berarti ${kib} KiB per token pada FP16.${windowNote} Ini adalah angka perencanaan kapasitas: mesin inferensi — vLLM, TGI, llama.cpp — dan efisiensi paged attention-nya tetap memengaruhi angka sebenarnya.`,
    more: ({ kvCache, attention }) => `Selengkapnya tentang <a href="${kvCache}">ukuran cache KV</a> dan tentang <a href="${attention}">GQA, MQA, dan MLA</a>.`,
    h2Work: (name) => `Bekerja dengan ${name}`,
    links: {
      size: "Hitung kebutuhannya untuk beban kerja Anda",
      train: "Memori fine-tuning",
      vllm: "Parameter vLLM",
      anatomy: "Anatomi model",
      config: "Penjelasan config.json-nya",
      serving: "Apa kata file-nya tentang cara menyajikannya",
    },
    h2Family: (family) => `Model ${family} lainnya`,
  },

  gpu: {
    lede: {
      unified: ({ name, total, vram, usable, apple }) =>
        `${name} berbagi ${total} GB memori antara CPU dan GPU; secara default GPU dapat mengalamatkan sekitar ${vram} GB darinya, dan LLMScale menganggarkan ${usable} untuk model${apple ? "" : ", yaitu 92% dari yang dilaporkan GPU, agar tersisa untuk sistem operasi"}.`,
      discrete: ({ name, vram, usable }) =>
        `${name} memiliki memori ${vram} GB. LLMScale menganggarkan ${usable} darinya, yaitu semua yang dilaporkan kartu, sama seperti default vLLM (--gpu-memory-utilization 1.0). Yang dibiarkan kosong oleh vLLM, yaitu konteks CUDA atau ROCm dan cadangan pengaman, dihitung dalam overhead setiap model.`,
      bandwidth: (bw) => `Bandwidth memorinya, ${bw} GB/s, adalah yang membatasi kecepatan pembuatan teks setelah model muat.`,
      apple: "vLLM tidak memiliki backend Metal, sehingga model dijalankan di perangkat ini dengan llama.cpp atau MLX.",
      counts: ({ models, bf16, fp8, int4 }) =>
        `Dari ${models} model terbuka populer di bawah ini, ${bf16} muat pada BF16, ${fp8} pada FP8, dan ${int4} pada INT4 dengan konteks 8k untuk satu pengguna.`,
    },
    title: (name) => `LLM mana yang muat di ${name}?`,
    description: ({ name, usable, models, bf16, int4 }) =>
      `LLM di ${name} (${usable}): ${int4}/${models} model muat di INT4, ${bf16} di BF16 — dengan pengguna & konteks maks.`,
    h1: (name) => `LLM mana yang muat di ${name}?`,
    doesNotFit: " (tidak muat)",
    thModel: "Model",
    thUsers: "Pengguna",
    thMaxContext: "Konteks maks.",
    tableNote:
      "Memori pada konteks 8k untuk satu pengguna (atau maksimum model, jika lebih pendek), cache KV FP16, dan overhead vLLM dengan nilai default kartu ini. Pengguna (masing-masing 8k) dan konteks maksimum berlaku untuk presisi tertinggi yang muat.",
    usableMemory: "memori yang dapat dipakai",
    answer: ({ models, bf16, int4 }) => `${int4} dari ${models} model muat pada INT4, ${bf16} pada BF16.`,
    h2Fit: (name) => `LLM yang muat di ${name}`,
    quantization: (href) => `Arti BF16, FP8, dan INT4 bagi memori: <a href="${href}">kuantisasi dan VRAM</a>.`,
    parallel:
      "Model yang tidak muat di satu kartu tetap dapat berjalan di beberapa kartu: paralelisme tensor membagi bobot dan cache KV-nya di antara kartu-kartu tersebut. Kalkulator menghitung berapa banyak yang dibutuhkan.",
    h2Size: (name) => `Hitung kebutuhan model di ${name}`,
    open: "Buka kalkulator dengan GPU ini",
    h2Others: "GPU lainnya",
  },

  hubs: {
    models: {
      title: "Kebutuhan VRAM LLM menurut model",
      description: (models) =>
        `VRAM GPU untuk ${models} LLM terbuka (Llama, Qwen, Gemma, DeepSeek, gpt-oss) di BF16 & INT4: GPU & fine-tuning.`,
      h1: "Kebutuhan VRAM LLM menurut model",
      lede: (models) =>
        `Berapa banyak memori GPU yang dibutuhkan ${models} model terbuka populer, dihitung dari arsitektur masing-masing: bobot, cache KV, dan overhead pada BF16 dan INT4 untuk satu pengguna dengan konteks 8k. Setiap halaman merincinya menurut presisi dan konteks, mencantumkan GPU yang dapat menampungnya dan berapa pengguna yang muat, serta menambahkan memori fine-tuning.`,
      active: "aktif",
      thModel: "Model",
      thParams: "Parameter",
      thMaxContext: "Konteks maks.",
      note: "Satu pengguna, cache KV FP16, dan overhead vLLM pada satu GPU; model dengan konteks maksimum yang lebih pendek ditampilkan pada maksimum tersebut.",
      links: { size: "Hitung kebutuhan model Hugging Face apa pun", byGpu: "LLM yang muat di setiap GPU", memory: "Cara kerja memori LLM" },
    },
    gpus: {
      title: "LLM mana yang muat di GPU mana?",
      description:
        "LLM terbuka yang muat di RTX 4090/5090, H100, H200, B200, Apple M, Strix Halo & DGX Spark — BF16, FP8 & INT4.",
      h1: "LLM mana yang muat di GPU mana",
      lede: ({ models, gpus }) =>
        `Mana di antara ${models} LLM terbuka populer yang muat di ${gpus} GPU yang biasa dipakai orang untuk menjalankannya — kartu konsumen dan workstation, GPU pusat data, Apple Silicon, dan PC AI dengan memori terpadu. Setiap halaman mencantumkan semua model beserta memorinya pada BF16, FP8, dan INT4, berapa pengguna yang muat, dan konteks terpanjang yang dapat ditampung.`,
      thType: "Jenis",
      thUsable: "Dapat dipakai",
      thBf16: "Model pada BF16",
      thInt4: "Model pada INT4",
      note: (models) =>
        `Dari ${models} model, pada konteks 8k untuk satu pengguna. Kartu diskrit dianggarkan pada seluruh memorinya (default vLLM), perangkat memori terpadu pada porsi yang dapat dialamatkan GPU-nya, masing-masing dengan overhead vLLM pada nilai default-nya sendiri.`,
      links: { size: "Hitung kebutuhan model di GPU apa pun", byModel: "Kebutuhan VRAM menurut model", memory: "Cara kerja memori LLM" },
    },
    concepts: {
      title: "Cara kerja memori LLM: cache KV, GQA, kuantisasi",
      description:
        "Konsep inti VRAM LLM — cache KV, GQA/MLA, MoE, kuantisasi — dijelaskan dengan model nyata dan angka terhitung.",
      h1: "Cara kerja memori LLM",
      lede: "Enam panduan tentang mekanisme memori, kecepatan, dan fine-tuning LLM — KV cache, varian attention, kuantisasi, prefill vs decode, MoE, dan LoRA/QLoRA. Setiap angka dihitung oleh mesin yang sama dengan kalkulator.",
      links: { calculator: "Buka kalkulator", byModel: "Kebutuhan VRAM menurut model", byGpu: "LLM yang muat di setiap GPU" },
    },
  },

  concepts: {
    kvCache: {
      thModel: "Model",
      thLayers: "Lapisan",
      thShape: "Head KV × dimensi head",
      thPerToken: "Per token",
      attentionLink: "GQA, MQA, dan MLA",
      quantLink: "kuantisasi dan VRAM",
      text: (v) => ({
        title: "Ukuran cache KV: rumus dan contoh",
        description: `Ukuran cache KV LLM: rumus, contoh ${v.ex}, angka per token, dan pengaruh konkurensi, FP8 serta GQA.`,
        h1: "Ukuran cache KV: rumusnya, dengan model nyata",
        crumb: "Cache KV",
        summary: "Rumusnya, contoh perhitungan, angka per token untuk model populer, dan mengapa konkurensi melipatgandakannya sementara kuantisasi bobot tidak mengubahnya.",
        body: `<p class="lede">Saat model bahasa menghasilkan teks, model menyimpan kunci dan nilai yang telah dihitungnya untuk setiap token sebelumnya, di setiap lapisan, agar tidak perlu menghitungnya lagi untuk token berikutnya. Simpanan itulah yang disebut cache KV. Bagian memori GPU inilah yang diabaikan oleh perkiraan kasar, dan pada konteks panjang atau dengan banyak pengguna ukurannya melampaui bobot model.</p>
<h2>Rumusnya</h2>
<p>Untuk setiap token, setiap lapisan menyimpan satu vektor kunci dan satu vektor nilai per head kunci-nilai:</p>
<pre><code>byte KV per token = 2 × lapisan × head kunci-nilai × dimensi head × byte per nilai
cache KV          = byte KV per token × panjang konteks × urutan bersamaan</code></pre>
<p>Angka 2 menghitung kunci dan nilai. Satu nilai memakan 2 byte pada FP16 atau BF16 dan 1 byte pada FP8. Lapisan, head kunci-nilai, dan dimensi head ditetapkan oleh arsitektur — <code>num_hidden_layers</code>, <code>num_key_value_heads</code>, dan <code>head_dim</code> di config.json model — itulah sebabnya dua model berukuran sama dapat membutuhkan cache yang sangat berbeda. Model dengan multi-head latent attention mengganti bagian tengah rumus ini; lihat ${v.attention}.</p>
<h2>Contoh perhitungan: ${v.ex}</h2>
<p>${v.exLink} memiliki ${v.layers} lapisan, ${v.kvHeads} head kunci-nilai, dan dimensi head ${v.headDim}. Pada FP16 itu berarti 2 × ${v.layers} × ${v.kvHeads} × ${v.headDim} × 2 = ${v.perTokBytes} byte, atau ${v.perTok}, per token. Satu pengguna dengan 8k token membutuhkan cache ${v.kv8k}; pada konteks penuhnya sebesar ${v.exMax} token, ${v.kvMax} — ${v.kvOverWeights ? `lebih besar daripada bobot BF16-nya yang ${v.weights}` : `dibandingkan bobot BF16 sebesar ${v.weights}`}.</p>
<p>Jumlah parameter bukan penentunya. ${v.peerLink} dan ${v.exLink} berukuran hampir sama — ${v.peerParams} dan ${v.exParams} parameter — tetapi ${v.ex} menyimpan ${v.perTok} per token, sedangkan ${v.peer} menyimpan ${v.peerTok}: perbedaan ${v.ratio} yang berasal dari lapisan dan head kunci-nilai.</p>
<h2>Cache per token pada model populer</h2>
${v.table}
<p class="note">FP16, satu urutan. —: melebihi konteks maksimum model. DeepSeek V3 meng-cache vektor laten terkompresi, bukan kunci dan nilai per head. Gemma 2 dan gpt-oss tidak dicantumkan di tabel ini: lapisan sliding window-nya berhenti bertambah setelah mencapai ukuran jendela, sehingga biayanya per token menurun seiring bertambahnya konteks. Kalkulator menghitungnya lapisan demi lapisan.</p>
<h2>Konkurensi melipatgandakannya</h2>
<p>Setiap urutan bersamaan memegang cache-nya sendiri. Pada satu ${v.h100}, dengan ${v.h100Usable} yang dapat dipakai, ${v.ex} pada BF16 menyisakan ruang untuk ${v.users[0]} pengguna dengan masing-masing 8k token, ${v.users[1]} pada 32k, dan ${v.users[2]} pada 128k. Bobot menentukan batas bawahnya; cache menentukan berapa banyak orang yang muat di atasnya.</p>
<h2>Apa yang memperkecilnya, dan apa yang tidak</h2>
<ul class="plain">
<li><strong>Lebih sedikit head kunci-nilai.</strong> Grouped-query attention dan multi-query attention berbagi head kunci-nilai di antara head kueri, dan multi-head latent attention meng-cache vektor laten terkompresi. Ini bawaan model yang Anda pilih.</li>
<li><strong>Cache KV FP8.</strong> Satu byte per nilai, bukan dua, membagi dua ukuran cache. vLLM menyediakannya sebagai <code>--kv-cache-dtype fp8</code>; ini dapat mengurangi akurasi pada pekerjaan konteks panjang, jadi validasi terlebih dahulu.</li>
<li><strong>Batas konteks yang lebih rendah.</strong> Cache bertambah dengan setiap token yang dimuat sebuah urutan, sehingga membatasi panjang urutan — <code>--max-model-len</code> di vLLM — juga membatasi kasus terburuk.</li>
<li><strong>Bukan kuantisasi bobot.</strong> Bobot INT4 atau FP8 hanya memperkecil bobot; cache mempertahankan presisinya sendiri, sehingga penghematannya menyusut seiring bertambahnya konteks. Lihat ${v.quant}.</li>
<li><strong>Paged attention dan prefix caching</strong> memanfaatkan cache dengan lebih baik alih-alih memperkecilnya: memori dibagikan dalam blok seiring bertambahnya urutan, bukan dipesan di awal, dan permintaan dengan prefiks yang sama dapat berbagi bloknya. LLMScale tidak memodelkan efisiensi tersebut, sehingga angkanya adalah kebutuhan penuh.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.home}">Hitung cache KV untuk model Anda</a></li>
  <li>${v.attention}</li>
  <li><a href="${v.quantHref}">Kuantisasi dan VRAM</a></li>
  <li><a href="${v.modelsHref}">VRAM menurut model</a></li>
</ul>`,
      }),
    },
    attention: {
      thModel: "Model",
      thQueryHeads: "Head kueri",
      thKvHeads: "Head KV",
      thAttention: "Perhatian",
      thPerToken: "Per token",
      thVsMha: "vs MHA",
      kvLink: "ukuran cache KV",
      text: (v) => ({
        title: "GQA, MQA, dan MLA: perhatian dan ukuran cache KV",
        description: `Cara MHA, MQA, GQA & MLA mengubah cache KV: contoh ${v.gqaName} dan ${v.mlaName} dari ${v.models} model.`,
        h1: "GQA, MQA, dan MLA: bagaimana perhatian menentukan cache KV",
        crumb: "GQA, MQA, dan MLA",
        summary:
          "Empat cara menyusun head self-attention, mengapa susunan itu mengubah cache hingga satu orde besaran, dan bagaimana latent attention DeepSeek mengeluarkan jumlah head dari rumus.",
        body: `<p class="lede">Cache KV berasal dari perhatian, dan cara model menyusun head self-attention-nya dapat mengubah cache hingga satu orde besaran pada jumlah parameter yang sama. Empat susunan mencakup model terbuka saat ini.</p>
<h2>Multi-head attention (MHA)</h2>
<p>Setiap head kueri memiliki head kunci dan head nilainya sendiri, dan cache menyimpan semuanya: 2 × lapisan × head × dimensi head × byte per token. Ini adalah desain Transformer asli dan yang paling mahal untuk di-cache. ${v.mha} masih menggunakannya — ${v.mhaHeads} head dalam ${v.mhaLayers} lapisan, ${v.mhaTok} per token.</p>
<h2>Multi-query attention (MQA)</h2>
<p>Semua head kueri berbagi satu head kunci dan satu head nilai (Shazeer, 2019, “Fast Transformer Decoding: One Write-Head is All You Need”). Cache menyusut sebesar jumlah head seluruhnya — penghematan terbesar yang ada — tetapi berbagi satu set kunci dan nilai di semua head dapat menurunkan kualitas.</p>
<h2>Grouped-query attention (GQA)</h2>
<p>Head kueri dibagi ke dalam beberapa grup, dan setiap grup berbagi satu head kunci-nilai: lebih dari satu, tetapi lebih sedikit daripada jumlah head kueri. Ainslie dkk. (2023) mengusulkannya sebagai jalan tengah — kualitas mendekati multi-head attention, kecepatan mendekati multi-query — dan ${v.gqaCount} dari ${v.bundled} model yang disertakan LLMScale menggunakannya. ${v.gqa} mengelompokkan ${v.gqaHeads} head kueri ke ${v.gqaKvHeads} head kunci-nilai, sehingga model ini meng-cache ${v.gqaTok} per token, sedangkan multi-head attention akan membutuhkan ${v.gqaMhaTok}: ${v.gqaRatio} lebih sedikit.</p>
<h2>Multi-head latent attention (MLA)</h2>
<p>DeepSeek-V2 menempuh jalan lain. Alih-alih kunci dan nilai per head, setiap lapisan meng-cache satu vektor laten terkompresi per token, ditambah kunci kecil terpisah yang membawa pengodean posisi rotary. Cache per token menjadi <code>lapisan × (kv_lora_rank + qk_rope_head_dim) × byte</code>, dan jumlah head tidak lagi berperan. Untuk dimensinya sendiri, makalah DeepSeek-V2 (§2.1.3) menyetarakannya dengan ukuran GQA yang hanya memiliki 2,25 grup.</p>
<p>${v.mla} meng-cache ${v.kvLoraRank} + ${v.ropeDim} = ${v.kvLoraRank + v.ropeDim} nilai per lapisan di ${v.mlaLayers} lapisan: ${v.mlaTok} per token, ${v.mlaRatio} lebih sedikit daripada hasil rumus per head. Pada konteks 8k, itu berarti ${v.mla8k}, bukan ${v.perHead8k}. Kalkulator yang menerapkan rumus per head pada model DeepSeek melebih-lebihkan cache sebesar faktor tersebut; LLMScale beralih rumus setiap kali sebuah konfigurasi memuat kedua field tersebut.</p>
<h2>Berdampingan</h2>
${v.table}
<p class="note">FP16. “vs MHA”: berapa kali lebih banyak yang akan di-cache oleh versi multi-head dari model yang sama.</p>
<h2>Artinya saat Anda memilih model</h2>
<ul class="plain">
<li><strong>Periksa head kunci-nilai sebelum jumlah parameter.</strong> ${v.small} dan ${v.big} berbeda ${v.pct}% dalam parameter dan ${v.sizeRatio} dalam cache per token.</li>
<li><strong>Susunan perhatian adalah bawaan model.</strong> Untuk memperkecil cache model yang Anda sajikan, pilihannya adalah cache KV FP8, konteks yang lebih pendek, atau lebih sedikit urutan — lihat ${v.kv}.</li>
<li><strong>Paralelisme tensor membagi head kunci-nilai ke beberapa GPU,</strong> sehingga kalkulator menyarankan jumlah GPU yang membaginya secara merata.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.anatomyHref}">Lihat susunan perhatian sebuah model</a></li>
  <li><a href="${v.kvHref}">Ukuran cache KV</a></li>
  <li><a href="${v.quantHref}">Kuantisasi dan VRAM</a></li>
</ul>`,
      }),
    },
    quantization: {
      thPrecision: "Presisi",
      thBytes: "Byte / parameter",
      kvLink: "ukuran cache KV",
      text: (v) => ({
        title: "Kuantisasi LLM dan VRAM: BF16, FP8, INT4",
        description:
          "VRAM bobot BF16, FP8, INT8 & INT4 (8B–405B), arti AWQ/GPTQ/GGUF/MXFP4/NF4, dan mengapa cache KV tak berubah.",
        h1: "Kuantisasi dan VRAM: BF16, FP8, INT8, dan INT4",
        crumb: "Kuantisasi",
        summary: "Byte per parameter dari FP32 hingga INT4, format yang akan Anda temui, mengapa 4-bit tidak tepat setengah byte, dan mengapa kuantisasi tidak menyentuh cache KV.",
        body: `<p class="lede">Kuantisasi menyimpan bobot model dalam lebih sedikit bit. Bobot biasanya merupakan bagian terbesar dari memori GPU, sehingga kuantisasi menjadi cara pertama yang biasa dicoba — tetapi kuantisasi hanya memperkecil bobot, dan setiap langkah turun mengorbankan sebagian akurasi.</p>
<h2>Byte per parameter</h2>
<p>Bobot memakan <code>parameter × byte per parameter</code>. BF16 dan FP16 adalah acuannya — sebagian besar model dirilis dalam salah satunya — dan setiap presisi lain merupakan kelipatannya.</p>
${v.table}
<p class="note">Hanya bobot, sebelum cache KV dan overhead. Pada FP8, INT8, dan INT4, embedding dan lapisan output tetap 16 bit.</p>
<h2>Format yang akan Anda temui</h2>
<ul class="plain">
<li><strong>BF16 dan FP16</strong> — floating point 16-bit. BF16 mempertahankan rentang FP32 dengan presisi lebih rendah, itulah sebabnya pelatihan dan sebagian besar checkpoint yang dirilis menggunakannya.</li>
<li><strong>FP8</strong> — floating point 8-bit, satu byte per bobot, didukung perangkat keras pada GPU NVIDIA terbaru (Ada Lovelace, Hopper, dan yang lebih baru). Beberapa model dirilis dengan checkpoint FP8.</li>
<li><strong>INT8</strong> — bilangan bulat 8-bit dengan faktor skala, satu byte per bobot.</li>
<li><strong>AWQ dan GPTQ</strong> — metode 4-bit khusus bobot: bobot disimpan dalam 4 bit dan dihitung dalam 16 bit. Keduanya didistribusikan sebagai safetensors dan ditujukan untuk mesin inferensi GPU seperti vLLM.</li>
<li><strong>GGUF</strong> — format file llama.cpp, dengan tingkat kuantisasi yang dinamai menurut jumlah bit (Q4, Q5, Q8…), dipakai di CPU, Apple Silicon, dan GPU konsumen.</li>
<li><strong>NVFP4 dan MXFP4</strong> — format floating point 4-bit dengan skala bersama. gpt-oss merilis bobot ahlinya dalam MXFP4, itulah sebabnya ${v.oss} muat di satu GPU 80 GB: ${v.ossNeed} pada konteks 8k untuk satu pengguna, dibandingkan ${v.h100Usable} yang dapat dipakai pada ${v.h100}.</li>
<li><strong>NF4</strong> — NormalFloat 4-bit milik QLoRA, untuk melakukan fine-tuning adaptor di atas model dasar yang dibekukan dan dikuantisasi.</li>
</ul>
<h2>Mengapa 4-bit tidak tepat setengah byte</h2>
<p>Format 4-bit yang sebenarnya juga menyimpan faktor skalanya — skala 16-bit untuk setiap grup 128 bobot pada AWQ dan GPTQ, skala 8-bit untuk setiap blok 32 bobot pada MXFP4 — sehingga totalnya sekitar 4,25 bit per bobot, dan format ini mempertahankan embedding dan lapisan output pada 16 bit. LLMScale memperhitungkan keduanya, sehingga angka 4-bit-nya jauh di atas setengah BF16: Qwen2.5-7B berada dalam selisih 2% dari checkpoint AWQ milik Qwen sendiri, dan Qwen3-8B pada FP8 cocok dengan checkpoint FP8 milik RedHat hingga seperseratus GiB. Checkpoint yang sudah dikuantisasi saat dirilis dihitung dari file-nya sendiri. NF4 milik QLoRA dengan kuantisasi ganda terukur 4,127 bit, atau 0,516 byte, per parameter, dan itulah angka yang dipakai kalkulator fine-tuning.</p>
<h2>Kuantisasi tidak memperkecil cache KV</h2>
<p>Cache KV memiliki presisinya sendiri, yang ditetapkan oleh mesin inferensi, bukan oleh format bobot. Ambil contoh ${v.long} dengan satu pengguna pada konteks 128k: bobotnya memakan ${v.longBf16} pada BF16 dan ${v.longInt4} pada INT4, sementara cache KV tetap ${v.longKv} dalam FP16${v.kvOverInt4 ? " — lebih besar daripada bobot INT4" : ""}. Menyimpan cache dalam FP8 adalah pilihan terpisah yang membaginya dua; lihat ${v.kv}.</p>
<h2>Model mixture of experts (MoE)</h2>
<p>Setiap ahli dikuantisasi, dan setiap ahli tetap harus berada di memori. ${v.moe} memiliki ${v.moeParams} parameter: ${v.moeBf16} bobot pada BF16, ${v.moeInt4} pada INT4. Parameter aktifnya yang berjumlah ${v.moeActive} menentukan seberapa banyak pekerjaan yang dilakukan setiap token, bukan seberapa banyak memori yang dipakai model.</p>
<h2>Memilih presisi</h2>
<ul class="plain">
<li><strong>Mulai dari yang muat.</strong> Ketika model tidak lagi muat di sebuah kartu, kalkulator menyebutkan presisi lebih ringan pertama yang membuatnya muat.</li>
<li><strong>Ukur biayanya.</strong> Setiap langkah turun menukar akurasi dengan memori, dan besarnya bergantung pada model dan metodenya; uji pada tugas Anda sendiri sebelum menyajikannya.</li>
<li><strong>Biarkan checkpoint yang sudah dikuantisasi berbicara sendiri.</strong> LLMScale membaca presisinya dari <code>quantization_config</code>, nama repositori, atau header safetensors, dan vLLM memuat checkpoint AWQ, GPTQ, dan FP8 tanpa flag <code>--quantization</code>.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.home}">Bandingkan presisi untuk model Anda</a></li>
  <li><a href="${v.kvHref}">Ukuran cache KV</a></li>
  <li><a href="${v.attentionHref}">GQA, MQA, dan MLA</a></li>
  <li><a href="${v.gpusHref}">LLM yang muat di setiap GPU</a></li>
</ul>`,
      }),
    },
    prefillDecode: {
      thGpu: "GPU",
      thBw: "Bandwidth",
      thTflops: "BF16 TFLOPS",
      thPrefill: "Prefill 2k (TTFT)",
      thDecode1: "Decode (batch 1)",
      thDecode32: "Decode (batch 32 total)",
      text: (v) => ({
        title: "Prefill vs Decode: Komputasi dan Memori LLM",
        description: `Mengapa prefill terbatas komputasi dan decode terbatas bandwidth memori — ${v.ex} di H100 & memori terpadu.`,
        h1: "Prefill vs decode: mengapa inferensi LLM punya dua bottleneck",
        crumb: "Prefill vs decode",
        summary: "Mengapa prefill mengikuti TFLOPS, decode mengikuti bandwidth memori, dan bagaimana batching menghubungkan keduanya.",
        body: `<p class="lede">Menjalankan model bahasa berlangsung dalam dua fase dengan batas perangkat keras yang berlawanan. Prefill memproses seluruh prompt paralel hingga memenuhi tensor core; decode menghasilkan satu token per langkah dan hampir selalu menunggu bandwidth memori.</p>
<h2>Fase 1 · Prefill (terbatas komputasi)</h2>
<p>Saat prompt masuk, semua token melewati bobot bersamaan sebagai perkalian matriks padat (GEMM). Sekali baca bobot melayani ratusan atau ribuan token sehingga intensitas aritmetika jauh melampaui titik batas GPU — sekitar ${v.h100Ridge} FLOPs/byte pada ${v.h100} (${v.h100Tflops} BF16 TFLOPS, ${v.h100Bw}). Untuk ${v.exLink} di BF16, prompt 2.048 token selesai dalam ${v.h100PrefillMs}.</p>
<h2>Fase 2 · Decode (terbatas bandwidth memori)</h2>
<p>Generasi berlangsung berurutan: tiap token bergantung pada token sebelumnya. Pada batch 1, GPU membaca ulang seluruh bobot aktif dan KV cache dari memori hanya untuk satu token (1–2 FLOPs/byte). Karena itu ${v.ex} mencapai ${v.h100Decode1} di ${v.h100} (${v.h100Bw}) dibanding ${v.sparkDecode1} di ${v.spark} (${v.sparkBw}) — selisih ${v.speedRatio} yang ditentukan bandwidth.</p>
<pre><code>Prefill FLOPs   ≈ 2 × param_aktif × token_prompt + flops_attention
ms langkah dec  ≈ (byte_bobot_aktif / (BW × 0,92)) + (byte_kv / (BW × 0,75)) + biaya_lapisan</code></pre>
<h2>Mengapa batching meningkatkan throughput</h2>
<p>Melayani 32 pengguna bersamaan membaca bobot sekali per langkah lalu membaginya ke 32 token. Throughput total naik hampir linear hingga mencapai batas komputasi: di ${v.h100}, ${v.ex} naik dari ${v.h100Decode1} di batch 1 menjadi ${v.h100Decode32} total pada batch 32.</p>
<h2>Lima GPU berdampingan (${v.ex}, BF16)</h2>
${v.table}
<p class="note">Prompt 2.048 token, KV cache FP16, TFLOPS tensor padat tanpa sparsity terstruktur. Menggunakan efisiensi bandwidth terkalibrasi LLMScale (0,92 bobot; 0,75 KV) dan biaya tetap per lapisan.</p>
<ul class="links">
  <li><a class="primary" href="${v.planHref}">Rencanakan GPU untuk target latensi Anda</a></li>
  <li><a href="${v.learnHref}">Coba lab langsung Prefill vs Decode</a></li>
  <li><a href="${v.kvHref}">Ukuran KV cache</a></li>
  <li><a href="${v.gpusHref}">Bandingkan memori dan bandwidth GPU</a></li>
</ul>`,
      }),
    },
    moe: {
      thModel: "Model",
      thParams: "Total / Aktif",
      thExperts: "Expert (k / E)",
      thBf16: "Bobot BF16",
      thInt4: "Bobot INT4",
      thTouched32: "Tersentuh di batch 32",
      text: (v) => ({
        title: "Mixture of Experts (MoE): VRAM vs Aktif",
        description: `Mengapa model MoE seperti ${v.moe} butuh VRAM untuk semua expert meski decode batch 1 cepat, dan apa yang terjadi pada batch besar.`,
        h1: "Mixture of Experts (MoE): VRAM ikut parameter total, kecepatan ikut parameter aktif",
        crumb: "Mixture of Experts",
        summary: "Mengapa semua expert menetap di VRAM, mengapa batch 1 cepat, dan bagaimana batch besar mendekatkan bacaan bobot ke 100%.",
        body: `<p class="lede">Transformer Mixture-of-Experts mengganti satu jaringan feed-forward padat di tiap lapisan dengan puluhan atau ratusan expert kecil dan router. Setiap token hanya melewati segelintir expert — mengurangi komputasi per token, bukan kapasitas VRAM.</p>
<h2>Semua expert harus tetap berada di VRAM</h2>
<p>Karena router memilih expert berbeda di setiap token dan lapisan, mesin serving menyimpan seluruh expert di memori GPU. ${v.moeLink} punya ${v.moeTotal} parameter total (${v.moeActive} aktif per token, memilih ${v.moePerTok} dari ${v.moeExperts} expert per lapisan). Bobot BF16-nya memakan ${v.moeBf16} — hampir sama dengan model padat ${v.denseLink} (${v.denseBf16}).</p>
<h2>Cepat di batch 1, mendekati padat di batch besar</h2>
<p>Untuk satu pengguna di ${v.h100}, ${v.moe} hanya membaca ${v.moeRead1} per langkah (${v.moeTouched1} expert) dan mencapai ${v.moeTok1}, dibanding ${v.denseTok1} pada ${v.dense}. Namun saat batch tumbuh ke <em>n</em> token, setiap token memilih expert secara independen:</p>
<pre><code>P(expert tersentuh pada batch n) = 1 − (1 − k / E)^n</code></pre>
<p>Untuk ${v.moe} (k=${v.moePerTok}, E=${v.moeExperts}), 1 token menyentuh ${v.moeTouched1}, batch 16 menyentuh ${v.moeTouched16}, dan batch 32 menyentuh ${v.moeTouched32} — mendorong bacaan bobot per langkah dari ${v.moeRead1} naik ke ${v.moeRead32}. Menghitung kecepatan konkurensi tinggi hanya dari angka aktif batch 1 terlalu optimistis.</p>
<h2>Model MoE populer berdampingan</h2>
${v.table}
<p class="note">Hanya bobot, sebelum KV cache dan overhead. Model yang rilis terkuantisasi (seperti gpt-oss MXFP4) dihitung dari ukuran file aslinya.</p>
<ul class="links">
  <li><a class="primary" href="${v.anatomyHref}">Periksa rincian parameter MoE</a></li>
  <li><a href="${v.learnHref}">Simulasikan routing batch MoE secara interaktif</a></li>
  <li><a href="${v.quantHref}">Kuantisasi dan VRAM</a></li>
  <li><a href="${v.modelsHref}">VRAM menurut model</a></li>
</ul>`,
      }),
    },
    fineTuning: {
      thModel: "Model",
      thFull: "Penuh (BF16)",
      thLora: "LoRA (r=16)",
      thQlora: "QLoRA (r=16)",
      thTrainable: "Dilatih (r=16)",
      text: (v) => ({
        title: "Fine-Tuning Penuh vs LoRA vs QLoRA: VRAM",
        description: `Mengapa fine-tuning penuh butuh 16 byte per parameter, cara LoRA dan QLoRA memangkas optimizer, serta mengapa aktivasi tetap besar.`,
        h1: "Fine-tuning penuh, LoRA, dan QLoRA: ke mana perginya VRAM latihan",
        crumb: "LoRA & QLoRA",
        summary: "Identitas 16 byte ZeRO untuk Adam, penghematan adapter dan NF4, serta mengapa aktivasi tidak ikut menyusut.",
        body: `<p class="lede">Inferensi menyimpan bobot dan KV cache. Fine-tuning melepas KV cache tetapi menambah gradien, status optimizer, dan aktivasi backward pass — itulah sebabnya model yang muat di kartu 24 GB untuk serving bisa butuh lebih dari 100 GB untuk fine-tuning penuh.</p>
<h2>Fine-tuning penuh: 16 byte per parameter</h2>
<p>Adam presisi campuran standar (makalah ZeRO, Rajbhandari et al., 2020, arXiv:1910.02054) menyimpan empat salinan per parameter terlatih: 2 byte bobot BF16, 2 byte gradien BF16, serta 12 byte salinan master FP32 dan dua momen Adam (4 + 4 + 4). Dengan gradient checkpointing, 2.048 token, dan batch 1, ${v.ex8Link} memerlukan ${v.full8} dan ${v.ex70Link} memerlukan ${v.full70}.</p>
<pre><code>Adam presisi campuran = 2Ψ (bobot) + 2Ψ (gradien) + 12Ψ (master FP32 + m + v) = 16Ψ byte
Parameter LoRA        = Σ r × (d_in + d_out) pada proyeksi linear yang ditargetkan</code></pre>
<h2>LoRA dan QLoRA</h2>
<p>LoRA (Hu et al., 2021) membekukan bobot dasar dan melatih matriks adapter berperingkat <em>r</em>. Pada ${v.ex8} dengan rank 16 di semua lapisan linear, hanya ${v.lora8Trainable} parameter yang menerima gradien dan status Adam, menurunkan total dari ${v.full8} menjadi ${v.lora8}. QLoRA (Dettmers et al., 2023, arXiv:2305.14314) turut mengkuantisasi dasar beku ke NormalFloat 4-bit dengan kuantisasi ganda (4,127 bit ≈ 0,516 byte/param., embedding dan lm_head tetap BF16), menekan ${v.ex8} ke ${v.qlora8} dan ${v.ex70} dari ${v.full70} ke ${v.qlora70}.</p>
<h2>Yang tidak dikecilkan LoRA: aktivasi dan logit</h2>
<p>Gradien tetap mengalir mundur melewati semua lapisan beku, sehingga LoRA tidak mengecilkan memori aktivasi (Korthikanti et al., 2022). Pada ${v.ex8} di 2.048 token, aktivasi LoRA memakan ${v.actNoCkpt8} tanpa checkpointing vs ${v.actCkpt8} dengan checkpointing — dan ${v.logits8} di antaranya berasal dari tensor logit FP32 <code>[batch, seq, vocab]</code> tanpa chunked cross-entropy.</p>
<h2>Penuh vs LoRA vs QLoRA lintas ukuran model</h2>
${v.table}
<p class="note">Batch 1, panjang 2.048, gradient checkpointing aktif, LoRA rank 16 pada semua proyeksi linear, asumsi flash-attention, overhead CUDA 1,5 GiB.</p>
<ul class="links">
  <li><a class="primary" href="${v.trainHref}">Hitung memori fine-tuning untuk model Anda</a></li>
  <li><a href="${v.learnHref}">Jelajahi Lab Inferensi LLM</a></li>
  <li><a href="${v.quantHref}">Kuantisasi dan VRAM</a></li>
  <li><a href="${v.gpusHref}">VRAM menurut GPU</a></li>
</ul>`,
      }),
    },
  },
};

export default id;
