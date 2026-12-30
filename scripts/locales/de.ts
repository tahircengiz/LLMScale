// Deutsch: the words of the built guides (types.ts says what each one is).

import type { PageText } from "./types.ts";

const de: PageText = {
  section: { models: "Modelle", gpus: "GPUs", concepts: "Konzepte", feed: "Neuigkeiten", crumbs: "Brotkrümelnavigation" },
  join: { sentence: " ", list: ", ", colon: ": " },

  model: {
    direct: ({ name, ctx, bf16, int4, bf16Gpu, int4Gpu }) =>
      `${name} benötigt etwa ${bf16} GPU-Speicher in BF16 und ${int4} in INT4 (${ctx} Kontext, ein Benutzer); ${bf16Gpu === int4Gpu ? `für beide Genauigkeiten genügt ${bf16Gpu}` : `ausreichend sind ${bf16Gpu} in BF16 und ${int4Gpu} in INT4`}.`,
    attention: {
      mla: ({ dims, ratio }) =>
        `Es nutzt Multi-Head Latent Attention (MLA): Jede Schicht legt pro Token nur einen komprimierten, ${dims}-dimensionalen latenten Vektor im Cache ab statt Schlüssel und Werte für jeden Kopf; dadurch ist sein KV-Cache ${ratio} kleiner, als die übliche Formel ergäbe.`,
      mqa: ({ heads }) =>
        `Es nutzt Multi-Query Attention: Alle ${heads} Abfrageköpfe teilen sich einen einzigen KV-Kopf, daher ist sein KV-Cache ${heads}× kleiner als bei vollständiger Multi-Head-Attention.`,
      gqa: ({ heads, kvHeads, ratio }) =>
        `Es nutzt Grouped Query Attention: ${heads} Abfrageköpfe teilen sich ${kvHeads} KV-Köpfe, daher ist sein KV-Cache ${ratio} kleiner als bei vollständiger Multi-Head-Attention.`,
      mha: ({ heads }) =>
        `Es nutzt vollständige Multi-Head-Attention: Jeder seiner ${heads} Köpfe hält eigene Schlüssel und Werte, daher ist der KV-Cache so groß, wie es die Anzahl seiner Köpfe vorgibt.`,
    },
    lede: {
      size: ({ name, params, layers }) => `${name} hat ${params} Parameter in ${layers} Schichten.`,
      moe: ({ active, total }) =>
        `Es ist ein Mixture-of-Experts-Modell, bei dem pro Token etwa ${active} seiner ${total} Parameter aktiv sind: Der Speicher muss alle aufnehmen, während jedes Token nur den aktiven Anteil durchläuft.`,
      context: ({ max, kv }) => `Es verarbeitet bis zu ${max} Token Kontext; ein Benutzer braucht bei dieser Länge zusätzlich zu den Gewichten ${kv} KV-Cache in FP16.`,
      gated: "Der Zugriff auf sein Repository bei Hugging Face ist eingeschränkt, daher bringt LLMScale seine Architektur in einer eigenen Datenbank mit.",
    },
    title: (name) => `VRAM-Bedarf von ${name}`,
    description: ({ name, ctx, bf16, int4 }) =>
      `${name} VRAM (${ctx}): ${bf16} (BF16), ${int4} (INT4). Speicher nach Präzision, passende GPUs, Nutzer & Fine-Tuning.`,
    h1: (name) => `${name}: Wie viel VRAM wird benötigt?`,
    oneUser: "ein Benutzer",
    ctx: (k) => `${k} Kontext`,
    answer: ({ weights, kv, overhead, int4 }) =>
      `${weights} Gewichte, ${kv} KV-Cache und ${overhead} vLLM-Overhead. In INT4 braucht dieselbe Arbeitslast ${int4}.`,
    specLayers: (n) => `${n} ${n === 1 ? "Schicht" : "Schichten"}`,
    specMaxContext: (k) => `${k} max. Kontext`,
    specHeads: ({ heads, kvHeads }) => `${heads}/${kvHeads} Köpfe`,
    h2Memory: (name) => `Speicherbedarf von ${name} nach Genauigkeit und Kontext`,
    thPrecision: "Genauigkeit",
    kvCache: "KV-Cache",
    tableNote:
      "Ein Benutzer, KV-Cache in FP16 und vLLM-Overhead auf einer GPU, mit den vLLM-Standardwerten für eine Karte unter 70 GB. Quantisierung verkleinert die Gewichte, nicht den KV-Cache, daher schrumpft die Ersparnis mit wachsendem Kontext.",
    h2Holds: "Welche GPUs es allein fassen",
    noSingleGpu: "keine einzelne GPU fasst es; wie viele nötig sind, steht in der Tabelle unten.",
    fitNote: (ctx) =>
      `Bei ${ctx} Kontext für einen Benutzer, die kleinsten Karten zuerst. Eine dedizierte Grafikkarte wird mit ihrem gesamten Speicher angesetzt (dem vLLM-Standardwert), ein Gerät mit gemeinsamem Arbeitsspeicher mit dem Anteil, den seine GPU adressieren kann; für jedes kommt der vLLM-Overhead mit seinen eigenen Standardwerten hinzu.`,
    h2Count: (name) => `Wie viele GPUs braucht ${name}?`,
    count: {
      assume: ({ ctx, util, shared }) =>
        `Die Mindestzahl an GPUs für die Bereitstellung bei ${ctx} Kontext, einem Benutzer und KV-Cache in FP16. Unter jeder Zahl: wie das Modell aufgeteilt wird und wie viel Speicher die vollste GPU braucht. vLLM darf ${util} % des Speichers jeder GPU nutzen (sein Standardwert; ${shared} % bei gemeinsamem Arbeitsspeicher), und jede GPU trägt ihren eigenen Overhead.`,
      tp: ({ heads, kvHeads }) =>
        `TP n ist Tensor-Parallelität über n GPUs: vLLM akzeptiert nur ein n, durch das die Zahl der Aufmerksamkeitsköpfe (${heads}) teilbar ist und das zur Zahl der KV-Köpfe (${kvHeads}) passt.`,
      pp: "PP n teilt die Schichten in n Pipeline-Stufen auf, wo das weniger GPUs erfordert.",
      ep: "DP n + EP führt n datenparallele Gruppen aus, die sich die Experten teilen.",
      over: (limit) => `>${limit}: mehr als ${limit} GPUs.`,
      unified: "✗: passt nicht; ein Gerät mit gemeinsamem Arbeitsspeicher zählt als ein einziges Gerät.",
      apple: "Apple Silicon ist nicht aufgeführt, weil vLLM darauf nicht läuft.",
      estimate: "Diese Zahlen sind Schätzungen: LLMScale hat keine Konfiguration mit mehreren GPUs gemessen, also Reserve einplanen.",
      method: "Wie die Zahlen berechnet und geprüft werden (auf Englisch)",
    },
    h2Users: "Wie viele Benutzer passen",
    doesNotFit: "passt nicht",
    usersNote: (ctx) => `Benutzer mit je ${ctx} Kontext, auf einer Karte. ✗: Die Gewichte lassen nicht einmal für einen Platz.`,
    noCard: "Keine einzelne Karte hier fasst es, in keiner Genauigkeit; für die Bereitstellung muss es mit Tensor-Parallelität auf mehrere GPUs aufgeteilt werden.",
    h2FineTune: (name) => `Feinabstimmung von ${name}`,
    thMethod: "Methode",
    thMemory: "Speicher",
    thSmallestGpu: "Kleinste GPU",
    modes: { full: "Vollständige Feinabstimmung", lora: "LoRA (Rang 16, Aufmerksamkeit)", qlora: "QLoRA (Rang 16, Aufmerksamkeit)" },
    sharded: "mehrere GPUs, aufgeteilt",
    trainNote:
      "Sequenzlänge 2.048, Batchgröße 1, Gradient Checkpointing aktiviert, Adam. Die vollständige Feinabstimmung belegt 16 Bytes pro Parameter, noch ohne Aktivierungen; QLoRA speichert das eingefrorene Basismodell in 4-Bit-NF4.",
    h2Source: "Woher die Zahlen stammen",
    kvFormula: {
      mla: "Mit MLA beträgt der KV-Cache <code>Schichten × (kv_lora_rank + qk_rope_head_dim) × Bytes × Kontext × Benutzer</code>.",
      heads: "Der KV-Cache beträgt <code>2 × Schichten × KV-Köpfe × Head-Dimension × Bytes × Kontext × Benutzer</code>.",
    },
    windowNote: ({ sliding, layers, window, pastWindow, fullLayers }) =>
      ` ${sliding} seiner ${layers} Schichten berechnen die Aufmerksamkeit nur über ein Sliding Window der letzten ${window} Token und halten nicht mehr als diese vor; darüber hinaus fügt daher jedes weitere Token ${pastWindow} KiB hinzu, den Anteil der übrigen ${fullLayers} Schichten.`,
    source: ({ kvFormula, name, kib, windowNote }) =>
      `Die Gewichte belegen <code>Parameter × Bytes pro Parameter</code>. ${kvFormula} Für ${name} sind das ${kib} KiB pro Token in FP16.${windowNote} Das sind Werte für die Kapazitätsplanung: Die Inferenz-Engine – vLLM, TGI, llama.cpp – und die Effizienz ihrer Paged Attention verschieben den tatsächlichen Wert noch.`,
    more: ({ kvCache, attention }) => `Mehr zur <a href="${kvCache}">Größe des KV-Caches</a> und zu <a href="${attention}">GQA, MQA und MLA</a>.`,
    h2Work: (name) => `Mit ${name} arbeiten`,
    links: {
      size: "Für Ihre Arbeitslast dimensionieren",
      train: "Speicher für die Feinabstimmung",
      vllm: "vLLM-Einstellungen",
      anatomy: "Modellanatomie",
      config: "Seine config.json, erklärt",
      serving: "Was seine Dateien über die Bereitstellung verraten",
    },
    h2Family: (family) => `Weitere ${family}-Modelle`,
  },

  gpu: {
    lede: {
      unified: ({ name, total, vram, usable, apple }) =>
        `${name} teilt ${total} GB Speicher zwischen CPU und GPU; standardmäßig kann die GPU davon etwa ${vram} GB adressieren, und LLMScale setzt ${usable} für ein Modell an${apple ? "" : " – 92\u00a0% dessen, was die GPU meldet, damit etwas für das Betriebssystem bleibt"}.`,
      discrete: ({ name, vram, usable }) =>
        `${name} hat ${vram} GB Speicher. LLMScale setzt davon ${usable} an, alles, was die Karte meldet, wie vLLM standardmäßig (--gpu-memory-utilization 1.0). Was vLLM frei lässt, der CUDA- oder ROCm-Kontext und eine Sicherheitsreserve, zählt zum Overhead jedes Modells.`,
      bandwidth: (bw) => `Die Speicherbandbreite von ${bw} GB/s begrenzt die Generierungsgeschwindigkeit, sobald ein Modell hineinpasst.`,
      apple: "vLLM hat kein Metal-Backend, daher laufen Modelle hier mit llama.cpp oder MLX.",
      counts: ({ models, bf16, fp8, int4 }) =>
        `Von den ${models} beliebten offenen Modellen unten passen ${bf16} in BF16, ${fp8} in FP8 und ${int4} in INT4 bei 8k Kontext für einen Benutzer.`,
    },
    title: (name) => `Welche LLMs passen auf ${name}?`,
    description: ({ name, usable, models, bf16, int4 }) =>
      `LLMs auf ${name} (${usable}): ${int4}/${models} Modelle in INT4, ${bf16} in BF16 — mit Nutzern & max. Kontext.`,
    h1: (name) => `Welche LLMs passen auf ${name}?`,
    doesNotFit: " (passt nicht)",
    thModel: "Modell",
    thUsers: "Benutzer",
    thMaxContext: "Max. Kontext",
    tableNote:
      "Speicher bei 8k Kontext für einen Benutzer (beim Maximum des Modells, falls dieses kürzer ist), KV-Cache in FP16 und vLLM-Overhead mit den Standardwerten dieser Karte. Benutzer (je 8k) und maximaler Kontext gelten für die höchste Genauigkeit, die passt.",
    usableMemory: "nutzbarer Speicher",
    answer: ({ models, bf16, int4 }) => `${int4} von ${models} Modellen ${int4 === 1 ? "passt" : "passen"} in INT4, ${bf16} in BF16.`,
    h2Fit: (name) => `Welche LLMs auf ${name} passen`,
    quantization: (href) => `Was BF16, FP8 und INT4 für den Speicher bedeuten: <a href="${href}">Quantisierung und VRAM</a>.`,
    parallel:
      "Ein Modell, das nicht auf eine Karte passt, kann trotzdem auf mehreren laufen: Tensor-Parallelität teilt seine Gewichte und seinen KV-Cache zwischen ihnen auf. Der Rechner ermittelt, wie viele es braucht.",
    h2Size: (name) => `Ein Modell für ${name} dimensionieren`,
    open: "Rechner mit dieser GPU öffnen",
    h2Others: "Weitere GPUs",
  },

  hubs: {
    models: {
      title: "LLM-VRAM-Bedarf nach Modell",
      description: (models) =>
        `GPU-VRAM für ${models} offene LLMs (Llama, Qwen, Gemma, DeepSeek, gpt-oss) in BF16 & INT4 — passende GPUs & Fine-Tuning.`,
      h1: "LLM-VRAM-Bedarf nach Modell",
      lede: (models) =>
        `Wie viel GPU-Speicher ${models} beliebte offene Modelle brauchen, berechnet aus der jeweils eigenen Architektur: Gewichte, KV-Cache und Overhead in BF16 und INT4 für einen Benutzer bei 8k Kontext. Jede Seite schlüsselt das nach Genauigkeit und Kontext auf, nennt die GPUs, die das Modell fassen, und wie viele Benutzer passen, und ergänzt den Speicher für die Feinabstimmung.`,
      active: "aktiv",
      thModel: "Modell",
      thParams: "Parameter",
      thMaxContext: "Max. Kontext",
      note: "Ein Benutzer, KV-Cache in FP16 und vLLM-Overhead auf einer GPU; Modelle mit kürzerem maximalem Kontext werden bei diesem Maximum gezeigt.",
      links: { size: "Beliebiges Hugging Face-Modell dimensionieren", byGpu: "Welche LLMs auf welche GPU passen", memory: "Wie LLM-Speicher funktioniert" },
    },
    gpus: {
      title: "Welche LLMs passen auf welche GPU?",
      description:
        "Welche offenen LLMs auf RTX 4090/5090, H100, H200, B200, Apple M, Strix Halo & DGX Spark passen — BF16, FP8 & INT4.",
      h1: "Welche LLMs auf welche GPU passen",
      lede: ({ models, gpus }) =>
        `Welche von ${models} beliebten offenen LLMs auf ${gpus} GPUs passen, auf denen sie typischerweise laufen – Consumer- und Workstation-Karten, Rechenzentrums-GPUs, Apple Silicon und KI-PCs mit gemeinsamem Arbeitsspeicher. Jede Seite listet jedes Modell mit seinem Speicher in BF16, FP8 und INT4, wie viele Benutzer passen und den längsten Kontext, den es fassen kann.`,
      thType: "Typ",
      thUsable: "Nutzbar",
      thBf16: "Modelle in BF16",
      thInt4: "Modelle in INT4",
      note: (models) =>
        `Von ${models} Modellen, bei 8k Kontext für einen Benutzer. Dedizierte Grafikkarten werden mit ihrem gesamten Speicher angesetzt (dem vLLM-Standardwert), Geräte mit gemeinsamem Arbeitsspeicher mit dem Anteil, den ihre GPU adressieren kann, jeweils mit dem vLLM-Overhead nach ihren eigenen Standardwerten.`,
      links: { size: "Ein Modell auf einer beliebigen GPU dimensionieren", byModel: "VRAM-Bedarf nach Modell", memory: "Wie LLM-Speicher funktioniert" },
    },
    concepts: {
      title: "Wie LLM-Speicher funktioniert: KV-Cache, GQA, Quantisierung",
      description:
        "Wie LLM-GPU-Speicher entsteht — KV-Cache, GQA/MLA, MoE, Quantisierung — erklärt an echten Modellen mit Zahlen.",
      h1: "Wie LLM-Speicher funktioniert",
      lede: "Sechs Leitfäden zu Speicher, Tempo und Fine-Tuning von LLMs: KV-Cache, Attention-Varianten, Quantisierung, Prefill vs. Decode, MoE und LoRA/QLoRA. Jede Zahl stammt aus derselben Engine wie im Rechner.",
      links: { calculator: "Rechner öffnen", byModel: "VRAM-Bedarf nach Modell", byGpu: "Welche LLMs auf welche GPU passen" },
    },
  },

  concepts: {
    kvCache: {
      thModel: "Modell",
      thLayers: "Schichten",
      thShape: "KV-Köpfe × Head-Dim.",
      thPerToken: "Pro Token",
      attentionLink: "GQA, MQA und MLA",
      quantLink: "Quantisierung und VRAM",
      text: (v) => ({
        title: "KV-Cache-Größe: Formel und Beispiele",
        description: `LLM-KV-Cache-Größe: Formel, Beispiel ${v.ex}, Werte pro Token sowie Einfluss von Parallelität, FP8 & GQA.`,
        h1: "KV-Cache-Größe: die Formel, mit echten Modellen",
        crumb: "KV-Cache",
        summary: "Die Formel, ein durchgerechnetes Beispiel, Werte pro Token für beliebte Modelle und warum gleichzeitige Sequenzen den Cache vervielfachen, während die Quantisierung der Gewichte ihn nicht verändert.",
        body: `<p class="lede">Wenn ein Sprachmodell Text erzeugt, behält es die Schlüssel und Werte, die es für jedes frühere Token in jeder Schicht berechnet hat, damit es sie für das nächste nicht erneut berechnen muss. Dieser Speicher ist der KV-Cache. Faustregeln für den GPU-Speicher lassen ihn aus, und bei langem Kontext oder vielen Benutzern wird er größer als die Gewichte des Modells.</p>
<h2>Die Formel</h2>
<p>Für jedes Token speichert jede Schicht pro KV-Kopf einen Schlüsselvektor und einen Wertvektor:</p>
<pre><code>KV-Bytes pro Token = 2 × Schichten × KV-Köpfe × Head-Dimension × Bytes pro Wert
KV-Cache           = KV-Bytes pro Token × Kontextlänge × gleichzeitige Sequenzen</code></pre>
<p>Die 2 zählt Schlüssel und Wert. Ein Wert belegt 2 Bytes in FP16 oder BF16 und 1 Byte in FP8. Schichten, KV-Köpfe und Head-Dimension legt die Architektur fest – <code>num_hidden_layers</code>, <code>num_key_value_heads</code> und <code>head_dim</code> in der config.json des Modells –, deshalb können zwei gleich große Modelle sehr unterschiedliche Caches brauchen. Modelle mit Multi-Head Latent Attention ersetzen den mittleren Teil der Formel; siehe ${v.attention}.</p>
<h2>Ein durchgerechnetes Beispiel: ${v.ex}</h2>
<p>${v.exLink} hat ${v.layers} Schichten, ${v.kvHeads} KV-Köpfe und eine Head-Dimension von ${v.headDim}. In FP16 sind das 2 × ${v.layers} × ${v.kvHeads} × ${v.headDim} × 2 = ${v.perTokBytes} Bytes oder ${v.perTok} pro Token. Ein Benutzer mit 8k Token braucht ${v.kv8k} Cache; bei seinem vollen Kontext von ${v.exMax} Token sind es ${v.kvMax} – ${v.kvOverWeights ? `mehr als seine ${v.weights} Gewichte in BF16` : `gegenüber ${v.weights} Gewichten in BF16`}.</p>
<p>Nicht die Parameterzahl entscheidet darüber. ${v.peerLink} und ${v.exLink} sind ähnlich groß – ${v.peerParams} und ${v.exParams} Parameter –, doch ${v.ex} speichert ${v.perTok} pro Token und ${v.peer} ${v.peerTok}, ein Unterschied von ${v.ratio}, der von den Schichten und den KV-Köpfen herrührt.</p>
<h2>Cache pro Token in beliebten Modellen</h2>
${v.table}
<p class="note">FP16, eine Sequenz. —: jenseits des maximalen Kontexts des Modells. DeepSeek V3 speichert einen komprimierten latenten Vektor statt Schlüsseln und Werten pro Kopf. Gemma 2 und gpt-oss fehlen in dieser Tabelle: Ihre Sliding-Window-Schichten wachsen ab der Fenstergröße nicht weiter, daher sinken ihre Kosten pro Token mit wachsendem Kontext. Der Rechner berücksichtigt das Schicht für Schicht.</p>
<h2>Gleichzeitige Sequenzen vervielfachen ihn</h2>
<p>Jede gleichzeitige Sequenz hält einen eigenen Cache. Auf einer einzelnen ${v.h100} mit ${v.h100Usable} nutzbarem Speicher lässt ${v.ex} in BF16 Platz für ${v.users[0]} Benutzer mit je 8k Token, ${v.users[1]} mit 32k und ${v.users[2]} mit 128k. Die Gewichte setzen die Untergrenze; der Cache entscheidet, wie viele Menschen darüber Platz finden.</p>
<h2>Was ihn verkleinert und was nicht</h2>
<ul class="plain">
<li><strong>Weniger KV-Köpfe.</strong> Grouped Query Attention und Multi-Query Attention teilen KV-Köpfe zwischen Abfrageköpfen, und Multi-Head Latent Attention speichert einen komprimierten latenten Vektor. Das legt das Modell fest, das Sie wählen.</li>
<li><strong>Ein KV-Cache in FP8.</strong> Ein Byte pro Wert statt zwei halbiert den Cache. vLLM bietet das als <code>--kv-cache-dtype fp8</code> an; bei Aufgaben mit langem Kontext kann es Ergebnisgenauigkeit kosten, prüfen Sie es also zuerst.</li>
<li><strong>Ein niedrigeres Kontextlimit.</strong> Der Cache wächst mit jedem Token, das eine Sequenz hält; eine Obergrenze für die Sequenzlänge – <code>--max-model-len</code> in vLLM – begrenzt daher den schlimmsten Fall.</li>
<li><strong>Nicht die Quantisierung der Gewichte.</strong> Gewichte in INT4 oder FP8 verkleinern nur die Gewichte; der Cache behält seine eigene Genauigkeit, daher schrumpft die Ersparnis mit wachsendem Kontext. Siehe ${v.quant}.</li>
<li><strong>Paged Attention und Präfix-Caching</strong> nutzen den Cache besser, statt ihn zu verkleinern: Speicher wird blockweise vergeben, während Sequenzen wachsen, statt vorab reserviert zu werden, und Anfragen mit gleichem Präfix können sich dessen Blöcke teilen. LLMScale bildet diese Effizienz nicht ab, daher zeigen seine Werte den vollen Bedarf.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.home}">KV-Cache für Ihr Modell dimensionieren</a></li>
  <li>${v.attention}</li>
  <li><a href="${v.quantHref}">Quantisierung und VRAM</a></li>
  <li><a href="${v.modelsHref}">VRAM nach Modell</a></li>
</ul>`,
      }),
    },
    attention: {
      thModel: "Modell",
      thQueryHeads: "Abfrageköpfe",
      thKvHeads: "KV-Köpfe",
      thAttention: "Aufmerksamkeit",
      thPerToken: "Pro Token",
      thVsMha: "vs. MHA",
      kvLink: "KV-Cache-Größe",
      text: (v) => ({
        title: "GQA, MQA und MLA: Aufmerksamkeit und KV-Cache-Größe",
        description: `Wie MHA, MQA, GQA & MLA den KV-Cache ändern: ${v.gqaName} und ${v.mlaName} im Vergleich über ${v.models} Modelle.`,
        h1: "GQA, MQA und MLA: wie die Aufmerksamkeit den KV-Cache bestimmt",
        crumb: "GQA, MQA und MLA",
        summary:
          "Vier Arten, Aufmerksamkeitsköpfe anzuordnen, warum sie den Cache um eine Größenordnung verändern und wie die Latent Attention von DeepSeek die Zahl der Köpfe aus der Formel nimmt.",
        body: `<p class="lede">Der KV-Cache entsteht in der Aufmerksamkeit, und wie ein Modell seine Aufmerksamkeitsköpfe anordnet, kann den Cache bei gleicher Parameterzahl um eine Größenordnung verändern. Vier Anordnungen decken die heutigen offenen Modelle ab.</p>
<h2>Multi-Head-Attention (MHA)</h2>
<p>Jeder Abfragekopf hat eigene Schlüssel- und Wertköpfe, und der Cache speichert sie alle: 2 × Schichten × Köpfe × Head-Dimension × Bytes pro Token. Das ist das ursprüngliche Transformer-Design und das teuerste für den Cache. ${v.mha} nutzt es noch – ${v.mhaHeads} Köpfe über ${v.mhaLayers} Schichten, ${v.mhaTok} pro Token.</p>
<h2>Multi-Query Attention (MQA)</h2>
<p>Alle Abfrageköpfe teilen sich einen einzigen Schlüsselkopf und einen einzigen Wertkopf (Shazeer, 2019, „Fast Transformer Decoding: One Write-Head is All You Need“). Der Cache schrumpft um die volle Zahl der Köpfe – die größte mögliche Ersparnis –, doch wenn sich alle Köpfe einen Satz Schlüssel und Werte teilen, kann das Qualität kosten.</p>
<h2>Grouped Query Attention (GQA)</h2>
<p>Die Abfrageköpfe werden in Gruppen aufgeteilt, und jede Gruppe teilt sich einen KV-Kopf: insgesamt mehr als einer, aber weniger, als es Abfrageköpfe gibt. Ainslie et al. (2023) haben sie als Mittelweg vorgeschlagen – Qualität nahe an Multi-Head-Attention, Geschwindigkeit nahe an Multi-Query –, und ${v.gqaCount} der ${v.bundled} Modelle, die LLMScale mitbringt, nutzen sie. ${v.gqa} gruppiert ${v.gqaHeads} Abfrageköpfe auf ${v.gqaKvHeads} KV-Köpfe und speichert daher ${v.gqaTok} pro Token, wo Multi-Head-Attention ${v.gqaMhaTok} bräuchte: ${v.gqaRatio} weniger.</p>
<h2>Multi-Head Latent Attention (MLA)</h2>
<p>DeepSeek-V2 ging einen anderen Weg. Statt Schlüsseln und Werten pro Kopf speichert jede Schicht pro Token einen komprimierten latenten Vektor, dazu einen kleinen entkoppelten Schlüssel, der die RoPE-Positionscodierung trägt. Der Cache pro Token wird zu <code>Schichten × (kv_lora_rank + qk_rope_head_dim) × Bytes</code>, und die Zahl der Köpfe fällt heraus. Für die eigenen Dimensionen beziffert das DeepSeek-V2-Paper (§2.1.3) den Cache auf die Größe von GQA mit nur 2,25 Gruppen.</p>
<p>${v.mla} speichert ${v.kvLoraRank} + ${v.ropeDim} = ${v.kvLoraRank + v.ropeDim} Werte pro Schicht über ${v.mlaLayers} Schichten: ${v.mlaTok} pro Token, ${v.mlaRatio} weniger, als die Formel pro Kopf ergibt. Bei 8k Kontext sind das ${v.mla8k} statt ${v.perHead8k}. Ein Rechner, der die Formel pro Kopf auf DeepSeek-Modelle anwendet, überschätzt den Cache um diesen Faktor; LLMScale wechselt die Formel, sobald eine Konfiguration beide Felder enthält.</p>
<h2>Im direkten Vergleich</h2>
${v.table}
<p class="note">FP16. „vs. MHA“: um welchen Faktor eine Multi-Head-Version desselben Modells mehr im Cache hielte.</p>
<h2>Was das für die Modellwahl bedeutet</h2>
<ul class="plain">
<li><strong>Prüfen Sie die KV-Köpfe vor der Parameterzahl.</strong> ${v.small} und ${v.big} unterscheiden sich um ${v.pct} % bei den Parametern und um ${v.sizeRatio} beim Cache pro Token.</li>
<li><strong>Die Anordnung der Aufmerksamkeit bringt das Modell mit.</strong> Um den Cache eines bereitgestellten Modells zu verkleinern, bleiben ein KV-Cache in FP8, ein kürzerer Kontext oder weniger Sequenzen – siehe ${v.kv}.</li>
<li><strong>Tensor-Parallelität verteilt die KV-Köpfe auf die GPUs,</strong> daher schlägt der Rechner GPU-Zahlen vor, durch die sie sich glatt teilen lassen.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.anatomyHref}">Aufmerksamkeitsanordnung eines Modells ansehen</a></li>
  <li><a href="${v.kvHref}">KV-Cache-Größe</a></li>
  <li><a href="${v.quantHref}">Quantisierung und VRAM</a></li>
</ul>`,
      }),
    },
    quantization: {
      thPrecision: "Genauigkeit",
      thBytes: "Bytes / Parameter",
      kvLink: "KV-Cache-Größe",
      text: (v) => ({
        title: "LLM-Quantisierung und VRAM: BF16, FP8, INT4",
        description:
          "Gewichts-VRAM in BF16, FP8, INT8 & INT4 (8B–405B), AWQ/GPTQ/GGUF/MXFP4/NF4 erklärt und warum der KV-Cache bleibt.",
        h1: "Quantisierung und VRAM: BF16, FP8, INT8 und INT4",
        crumb: "Quantisierung",
        summary: "Bytes pro Parameter von FP32 bis INT4, die Formate, denen Sie begegnen, warum 4 Bit nicht genau ein halbes Byte sind und warum die Quantisierung den KV-Cache nicht berührt.",
        body: `<p class="lede">Quantisierung speichert die Gewichte eines Modells mit weniger Bits. Die Gewichte sind meist der größte Teil des GPU-Speichers, daher ist sie der erste Hebel, zu dem man greift – doch sie verkleinert nur die Gewichte, und jede Stufe nach unten kostet etwas Ergebnisgenauigkeit.</p>
<h2>Bytes pro Parameter</h2>
<p>Die Gewichte belegen <code>Parameter × Bytes pro Parameter</code>. BF16 und FP16 sind die Referenz – die meisten Modelle erscheinen in einem der beiden Formate –, und jede andere Genauigkeit ist ein Vielfaches davon.</p>
${v.table}
<p class="note">Nur Gewichte, vor KV-Cache und Overhead. In FP8, INT8 und INT4 bleiben die Einbettungsschicht und die Ausgabeschicht bei 16 Bit.</p>
<h2>Die Formate, denen Sie begegnen</h2>
<ul class="plain">
<li><strong>BF16 und FP16</strong> – 16-Bit-Gleitkomma. BF16 behält den Wertebereich von FP32 bei geringerer Genauigkeit, deshalb nutzen es das Training und die meisten veröffentlichten Checkpoints.</li>
<li><strong>FP8</strong> – 8-Bit-Gleitkomma, ein Byte pro Gewicht, in Hardware unterstützt von aktuellen NVIDIA-GPUs (Ada Lovelace, Hopper und neuer). Manche Modelle erscheinen mit FP8-Checkpoints.</li>
<li><strong>INT8</strong> – 8-Bit-Ganzzahlen mit Skalierungsfaktoren, ein Byte pro Gewicht.</li>
<li><strong>AWQ und GPTQ</strong> – 4-Bit-Verfahren nur für die Gewichte: Die Gewichte werden in 4 Bit gespeichert und in 16 Bit berechnet. Sie erscheinen als safetensors und zielen auf GPU-Inferenz-Engines wie vLLM.</li>
<li><strong>GGUF</strong> – das Dateiformat von llama.cpp, mit Quantisierungsstufen, die nach Bits benannt sind (Q4, Q5, Q8…), genutzt auf CPUs, Apple Silicon und Consumer-GPUs.</li>
<li><strong>NVFP4 und MXFP4</strong> – 4-Bit-Gleitkommaformate mit gemeinsamen Skalen. gpt-oss liefert seine Expertengewichte in MXFP4, und so passt ${v.oss} auf eine einzelne GPU mit 80 GB: ${v.ossNeed} bei 8k Kontext für einen Benutzer, gegenüber ${v.h100Usable} nutzbarem Speicher auf einer ${v.h100}.</li>
<li><strong>NF4</strong> – das 4-Bit-NormalFloat von QLoRA, für die Feinabstimmung von Adaptern auf einem eingefrorenen, quantisierten Basismodell.</li>
</ul>
<h2>Warum 4 Bit nicht genau ein halbes Byte sind</h2>
<p>Echte 4-Bit-Formate speichern auch ihre Skalierungsfaktoren – eine 16-Bit-Skala je Gruppe von 128 Gewichten bei AWQ und GPTQ, eine 8-Bit-Skala je Block von 32 bei MXFP4 –, was etwa 4,25 Bit pro Gewicht ergibt, und sie halten die Einbettungsschicht und die Ausgabeschicht bei 16 Bit. LLMScale zählt beides, daher liegt sein 4-Bit-Wert deutlich über der Hälfte von BF16: Qwen2.5-7B landet innerhalb von 2 % von Qwens eigenem AWQ-Checkpoint, und Qwen3-8B in FP8 trifft den FP8-Checkpoint von RedHat auf das Hundertstel GiB genau. Ein Checkpoint, der bereits quantisiert erscheint, wird nach seinen eigenen Dateien dimensioniert. NF4 von QLoRA mit doppelter Quantisierung misst 4,127 Bit oder 0,516 Bytes pro Parameter, und diesen Wert verwendet der Rechner für die Feinabstimmung.</p>
<h2>Den KV-Cache verkleinert sie nicht</h2>
<p>Der KV-Cache hat eine eigene Genauigkeit, die die Inferenz-Engine festlegt und nicht das Format der Gewichte. Nehmen Sie ${v.long} mit einem Benutzer bei 128k Kontext: Seine Gewichte belegen ${v.longBf16} in BF16 und ${v.longInt4} in INT4, während der KV-Cache in FP16 bei ${v.longKv} bleibt${v.kvOverInt4 ? " – mehr als die Gewichte in INT4" : ""}. Den Cache in FP8 zu speichern, ist eine eigene Entscheidung, die ihn halbiert; siehe ${v.kv}.</p>
<h2>Mixture-of-Experts-Modelle</h2>
<p>Jeder Experte wird quantisiert, und jeder Experte muss trotzdem im Speicher liegen. ${v.moe} hat ${v.moeParams} Parameter: ${v.moeBf16} Gewichte in BF16, ${v.moeInt4} in INT4. Seine ${v.moeActive} aktiven Parameter bestimmen, wie viel Arbeit jedes Token verursacht, nicht wie viel Speicher das Modell belegt.</p>
<h2>Eine Genauigkeit wählen</h2>
<ul class="plain">
<li><strong>Beginnen Sie mit dem, was passt.</strong> Wenn ein Modell für eine Karte zu groß ist, nennt der Rechner die erste leichtere Genauigkeit, mit der es passt.</li>
<li><strong>Messen Sie die Kosten.</strong> Jede Stufe nach unten tauscht Ergebnisgenauigkeit gegen Speicher, und wie viel, hängt von Modell und Verfahren ab; testen Sie vor der Bereitstellung mit Ihrer eigenen Aufgabe.</li>
<li><strong>Lassen Sie einen vorquantisierten Checkpoint für sich sprechen.</strong> LLMScale liest seine Genauigkeit aus <code>quantization_config</code>, dem Repository-Namen oder dem safetensors-Header, und vLLM lädt AWQ-, GPTQ- und FP8-Checkpoints ohne das Flag <code>--quantization</code>.</li>
</ul>
<ul class="links">
  <li><a class="primary" href="${v.home}">Genauigkeiten für Ihr Modell vergleichen</a></li>
  <li><a href="${v.kvHref}">KV-Cache-Größe</a></li>
  <li><a href="${v.attentionHref}">GQA, MQA und MLA</a></li>
  <li><a href="${v.gpusHref}">Welche LLMs auf welche GPU passen</a></li>
</ul>`,
      }),
    },
    prefillDecode: {
      thGpu: "GPU",
      thBw: "Bandbreite",
      thTflops: "BF16 TFLOPS",
      thPrefill: "2k Prefill TTFT",
      thDecode1: "Decode (Batch 1)",
      thDecode32: "Decode (Batch 32 gesamt)",
      text: (v) => ({
        title: "Prefill vs. Decode: Rechen- und Speicherwand",
        description: `Warum Prompt-Prefill rechenlimitiert und Token-Decode bandbreitenlimitiert ist — ${v.ex} auf H100 vs. Unified Memory.`,
        h1: "Prefill vs. Decode: warum LLM-Inferenz zwei Engpässe hat",
        crumb: "Prefill vs. Decode",
        summary: "Warum Prefill an TFLOPS hängt, Decode an der Speicherbandbreite und wie Batching beide verbindet.",
        body: `<p class="lede">Das Ausführen eines Sprachmodells läuft in zwei Phasen mit entgegengesetzten Hardwaregrenzen. Prefill verarbeitet den gesamten Prompt parallel auf den Tensor-Kernen; Decode erzeugt Token für Token und wartet fast ständig auf die Speicherbandbreite.</p>
<h2>Phase 1 · Prefill (rechenlimitiert)</h2>
<p>Beim Eintreffen eines Prompts laufen alle Token gemeinsam als dichte Matrix-Matrix-Multiplikation (GEMM) durch die Gewichte. Ein einziges Lesen der Gewichte bedient Hunderte oder Tausende Token, sodass die Rechenintensität weit über dem GPU-Knickpunkt liegt — rund ${v.h100Ridge} FLOPs/Byte auf einer ${v.h100} (${v.h100Tflops} BF16 TFLOPS bei ${v.h100Bw}). Für ${v.exLink} in BF16 dauert der Prefill von 2.048 Token ${v.h100PrefillMs}.</p>
<h2>Phase 2 · Decode (speicherbandbreitenlimitiert)</h2>
<p>Die Ausgabe entsteht sequenziell: jedes Token hängt vom vorherigen ab. Bei Batch 1 streamt die GPU für ein einziges Token alle aktiven Gewichte samt KV-Cache aus dem Speicher (1–2 FLOPs/Byte). Dadurch erreicht ${v.ex} ${v.h100Decode1} auf einer ${v.h100} (${v.h100Bw}) gegenüber ${v.sparkDecode1} auf ${v.spark} (${v.sparkBw}) — ein Faktor von ${v.speedRatio}, bestimmt durch die Bandbreite.</p>
<pre><code>Prefill-FLOPs  ≈ 2 × aktive_Params × Prompt-Token + Attention-FLOPs
Decode-Schritt ≈ (aktive_Gewichte / (BW × 0,92)) + (KV_Bytes / (BW × 0,75)) + Schicht-Sockel</code></pre>
<h2>Warum Batching den Durchsatz skaliert</h2>
<p>Bei 32 gleichzeitigen Nutzern werden die Gewichte einmal pro Schritt gelesen und für alle 32 Token genutzt. Der Gesamtdurchsatz wächst fast linear bis zur Rechengrenze: auf ${v.h100} steigt ${v.ex} von ${v.h100Decode1} bei Batch 1 auf ${v.h100Decode32} gesamt bei Batch 32.</p>
<h2>Fünf GPUs im Vergleich (${v.ex}, BF16)</h2>
${v.table}
<p class="note">2.048-Token-Prompt, FP16-KV-Cache, dichte Tensor-TFLOPS ohne strukturelle Sparsity. Verwendet die kalibrierten Effizienzen von LLMScale (0,92 Gewichte; 0,75 KV) und den Schicht-Sockel.</p>
<ul class="links">
  <li><a class="primary" href="${v.planHref}">GPUs für dein Latenz-Ziel planen</a></li>
  <li><a href="${v.learnHref}">Prefill vs. Decode im Live-Labor testen</a></li>
  <li><a href="${v.kvHref}">KV-Cache-Größe</a></li>
  <li><a href="${v.gpusHref}">GPU-Speicher und Bandbreite vergleichen</a></li>
</ul>`,
      }),
    },
    moe: {
      thModel: "Modell",
      thParams: "Gesamt / Aktiv",
      thExperts: "Experten (k / E)",
      thBf16: "BF16-Gewichte",
      thInt4: "INT4-Gewichte",
      thTouched32: "Aktiv bei Batch 32",
      text: (v) => ({
        title: "Mixture of Experts (MoE): VRAM vs. Aktiv",
        description: `Warum MoE-Modelle wie ${v.moe} VRAM für alle Experten brauchen, bei Batch 1 aber schnell decodieren — und was bei großen Batches passiert.`,
        h1: "Mixture of Experts (MoE): VRAM folgt dem Gesamtwert, Tempo den aktiven Parametern",
        crumb: "Mixture of Experts",
        summary: "Warum alle Experten im VRAM bleiben, warum Batch 1 schnell ist und wie große Batches fast alle Experten aktivieren.",
        body: `<p class="lede">Ein Mixture-of-Experts-Transformer ersetzt das dichte Feedforward-Netz jeder Schicht durch Dutzende oder Hunderte kleiner Experten plus Router. Jedes Token durchläuft nur wenige Experten — das senkt die Rechenlast pro Token, nicht den Speicherbedarf.</p>
<h2>Alle Experten müssen im VRAM bleiben</h2>
<p>Da der Router für jedes Token und jede Schicht andere Experten wählt, bleiben alle Experten im GPU-Speicher resident. ${v.moeLink} umfasst ${v.moeTotal} Gesamtparameter (${v.moeActive} aktiv pro Token, ${v.moePerTok} von ${v.moeExperts} Experten pro Schicht). Seine BF16-Gewichte belegen ${v.moeBf16} — fast genauso viel wie das dichte ${v.denseLink} mit ${v.denseBf16}.</p>
<h2>Schnell bei Batch 1, fast dicht bei großem Batch</h2>
<p>Bei einer Anfrage auf einer ${v.h100} liest ${v.moe} nur ${v.moeRead1} pro Schritt (${v.moeTouched1} der Experten) und erreicht ${v.moeTok1}, gegenüber ${v.denseTok1} beim dichten ${v.dense}. Mit wachsendem Batch von <em>n</em> Token wählt jedes Token unabhängig seine Experten:</p>
<pre><code>P(Experte in Batch n berührt) = 1 − (1 − k / E)^n</code></pre>
<p>Bei ${v.moe} (k=${v.moePerTok}, E=${v.moeExperts}) berührt 1 Token ${v.moeTouched1}, Batch 16 bereits ${v.moeTouched16} und Batch 32 ganze ${v.moeTouched32} — die gelesenen Gewichte steigen von ${v.moeRead1} auf ${v.moeRead32}. Wer hohen Durchsatz nur über die Batch-1-Zahl schätzt, überschätzt das Tempo deutlich.</p>
<h2>Bekannte MoE-Modelle im Vergleich</h2>
${v.table}
<p class="note">Nur Gewichte, ohne KV-Cache und Overhead. Quantisiert ausgelieferte Checkpoints (z. B. gpt-oss MXFP4) werden anhand ihrer realen Dateien in nativer Präzision gemessen.</p>
<ul class="links">
  <li><a class="primary" href="${v.anatomyHref}">MoE-Parameteraufteilung ansehen</a></li>
  <li><a href="${v.learnHref}">MoE-Batch-Routing interaktiv testen</a></li>
  <li><a href="${v.quantHref}">Quantisierung und VRAM</a></li>
  <li><a href="${v.modelsHref}">VRAM nach Modell</a></li>
</ul>`,
      }),
    },
    fineTuning: {
      thModel: "Modell",
      thFull: "Voll (BF16)",
      thLora: "LoRA (r=16)",
      thQlora: "QLoRA (r=16)",
      thTrainable: "Trainierbar (r=16)",
      text: (v) => ({
        title: "Full Fine-Tuning vs. LoRA vs. QLoRA: VRAM",
        description: `Warum Full Fine-Tuning 16 Bytes pro Parameter braucht, wie LoRA und QLoRA den Optimizer verkleinern und warum Aktivierungen bleiben.`,
        h1: "Full Fine-Tuning, LoRA und QLoRA: wohin das Trainings-VRAM fließt",
        crumb: "LoRA & QLoRA",
        summary: "Die ZeRO-16-Byte-Identität für Adam, wie Adapter und NF4 Speicher sparen und warum Aktivierungen nicht verschwinden.",
        body: `<p class="lede">Inferenz hält Gewichte und KV-Cache. Fine-Tuning braucht keinen KV-Cache, ergänzt aber Gradienten, Optimizer-Zustand und Aktivierungen — darum kann ein Modell, das auf 24 GB läuft, beim vollen Training über 100 GB verlangen.</p>
<h2>Full Fine-Tuning: 16 Bytes pro Parameter</h2>
<p>Mixed-Precision-Adam (ZeRO-Paper, Rajbhandari et al., 2020, arXiv:1910.02054) speichert vier Anteile pro trainierbarem Parameter: 2 Bytes für BF16-Gewichte, 2 Bytes für BF16-Gradienten und 12 Bytes für FP32-Master-Gewichte sowie erstes und zweites Moment (4 + 4 + 4). Mit Gradient Checkpointing, 2.048 Token und Batch 1 benötigt ${v.ex8Link} ${v.full8} und ${v.ex70Link} ${v.full70}.</p>
<pre><code>Mixed-Precision-Adam = 2Ψ (Gewichte) + 2Ψ (Gradienten) + 12Ψ (FP32-Master + m + v) = 16Ψ Bytes
LoRA-Adapter-Params  = Σ r × (d_in + d_out) über die gewählten linearen Projektionen</code></pre>
<h2>LoRA und QLoRA</h2>
<p>LoRA (Hu et al., 2021) friert die Basisgewichte ein und trainiert kleine Rang-<em>r</em>-Adapter. Bei ${v.ex8} mit Rang 16 auf allen linearen Schichten erhalten nur ${v.lora8Trainable} der Parameter Gradienten und Adam-Zustand; der Bedarf sinkt von ${v.full8} auf ${v.lora8}. QLoRA (Dettmers et al., 2023, arXiv:2305.14314) quantisiert die eingefrorene Basis zusätzlich in 4-Bit-NormalFloat mit doppelter Quantisierung (4,127 Bit ≈ 0,516 Byte/Param., Embeddings und lm_head bleiben BF16) — ${v.ex8} fällt auf ${v.qlora8}, ${v.ex70} von ${v.full70} auf ${v.qlora70}.</p>
<h2>Was LoRA nicht schrumpft: Aktivierungen und Logits</h2>
<p>Gradienten müssen dennoch durch jede eingefrorene Schicht zurückfließen, daher senkt LoRA den Aktivierungsspeicher nicht (Korthikanti et al., 2022). Bei ${v.ex8} und 2.048 Token belegen LoRA-Aktivierungen ${v.actNoCkpt8} ohne Checkpointing gegenüber ${v.actCkpt8} mit Checkpointing — davon entfallen ${v.logits8} auf den FP32-Logit-Tensor <code>[batch, seq, vocab]</code>, sofern kein Chunked Cross-Entropy aktiv ist.</p>
<h2>Voll vs. LoRA vs. QLoRA nach Modellgröße</h2>
${v.table}
<p class="note">Batch 1, Sequenzlänge 2.048, Gradient Checkpointing aktiv, LoRA Rang 16 auf allen linearen Projektionen, Flash-Attention angenommen, 1,5 GiB CUDA-Overhead.</p>
<ul class="links">
  <li><a class="primary" href="${v.trainHref}">Trainings-VRAM für dein Modell berechnen</a></li>
  <li><a href="${v.learnHref}">LLM-Inferenz-Labor erkunden</a></li>
  <li><a href="${v.quantHref}">Quantisierung und VRAM</a></li>
  <li><a href="${v.gpusHref}">VRAM nach GPU</a></li>
</ul>`,
      }),
    },
  },
};

export default de;
