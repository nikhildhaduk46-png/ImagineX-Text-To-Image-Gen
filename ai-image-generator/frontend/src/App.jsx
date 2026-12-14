import { useEffect, useState } from "react";
import JSZip from "jszip";
import { enhancePrompt, generate, getModels } from "./api";
import { clearImageHistory, getImageHistory, saveImages } from "./imageHistory";

const SIZES = [
  { label: "512 × 512", w: 512, h: 512 },
  { label: "768 × 768", w: 768, h: 768 },
  { label: "1024 × 1024", w: 1024, h: 1024 },
  { label: "1024 × 768 (landscape)", w: 1024, h: 768 },
  { label: "768 × 1024 (portrait)", w: 768, h: 1024 },
];

const field = "studio-field";

const STYLES = [
  { label: "Anime", prompt: "anime illustration, expressive character design, clean line art, vibrant cel shading" },
  { label: "Realistic", prompt: "photorealistic, natural lighting, realistic textures, highly detailed" },
  { label: "Cyberpunk", prompt: "cyberpunk aesthetic, neon-lit futuristic city, cinematic atmosphere, high contrast" },
];

const INSPIRATION = [
  { title: "Neon afterhours", category: "CYBERPUNK", prompt: "A rain-soaked Tokyo alley at midnight, glowing signs reflected in the pavement" },
  { title: "Quiet somewhere", category: "ATMOSPHERIC", prompt: "A tiny cabin above the clouds at sunrise, soft mist and warm window light" },
  { title: "Another world", category: "FANTASY", prompt: "A giant moon rising over an alien ocean, bioluminescent waves and distant cliffs" },
];

export default function App() {
  const [models, setModels] = useState([]);
  const [model, setModel] = useState("flux-schnell");
  const [prompt, setPrompt] = useState("");
  const [negative, setNegative] = useState("");
  const [size, setSize] = useState(2);
  const [steps, setSteps] = useState("");
  const [guidance, setGuidance] = useState(7.5);
  const [randomize, setRandomize] = useState(true);
  const [seed, setSeed] = useState(42);
  const [batch, setBatch] = useState(1);
  const [loading, setLoading] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [images, setImages] = useState([]);
  const [latestBatchId, setLatestBatchId] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("ai-image-generator-theme") || "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    let active = true;
    Promise.allSettled([getModels(), getImageHistory()]).then(([modelsResult, historyResult]) => {
      if (!active) return;
      if (modelsResult.status === "fulfilled") {
        setModels(modelsResult.value);
        if (!modelsResult.value.some((entry) => entry.key === model) && modelsResult.value[0]) {
          setModel(modelsResult.value[0].key);
        }
      } else {
        setError(`Backend se connect nahi ho paya: ${modelsResult.reason.message}`);
      }
      if (historyResult.status === "fulfilled") {
        setImages(historyResult.value);
        setLatestBatchId(historyResult.value[0]?.batchId || "");
      } else {
        setError(`Image history load nahi hui: ${historyResult.reason.message}`);
      }
      setHistoryLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("ai-image-generator-theme", theme);
    } catch (storageError) {
      setError(`Theme preference save nahi hui: ${storageError.message}`);
    }
  }, [theme]);

  useEffect(() => {
    if (!selectedImage) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setSelectedImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedImage]);

  const cfg = models.find((m) => m.key === model);

  function applyStyle(style) {
    setPrompt((current) => {
      if (current.includes(style.prompt)) {
        return current.replace(`, ${style.prompt}`, "").replace(style.prompt, "").trim();
      }
      const base = current.trim().replace(/[,. ]+$/, "");
      return base ? `${base}, ${style.prompt}` : style.prompt;
    });
  }

  async function onEnhancePrompt() {
    if (!prompt.trim()) return;
    setEnhancing(true);
    setError("");
    try {
      const result = await enhancePrompt(prompt.trim());
      setPrompt(result.prompt);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnhancing(false);
    }
  }

  async function onGenerate(e) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setError("");
    try {
      const effectivePrompt = prompt.trim();
      const body = {
        prompt: effectivePrompt,
        negative_prompt: negative,
        model,
        width: SIZES[size].w,
        height: SIZES[size].h,
        guidance: Number(guidance),
        randomize_seed: randomize,
        seed: randomize ? null : Number(seed),
        batch_size: Number(batch),
      };
      if (steps) body.steps = Number(steps);
      const data = await generate(body);
      const batchId = crypto.randomUUID();
      const stamped = data.images.map((im, index) => ({
        ...im,
        prompt: effectivePrompt,
        model,
        id: crypto.randomUUID(),
        batchId,
        createdAt: Date.now() + index,
      }));
      setImages((prev) => [...stamped, ...prev]);
      setLatestBatchId(batchId);
      try {
        await saveImages(stamped);
      } catch (storageError) {
        setError(`Images generate hui, lekin history mein save nahi hui: ${storageError.message}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const download = (im) => {
    const a = document.createElement("a");
    a.href = `data:${im.mime};base64,${im.image_base64}`;
    a.download = `image-${im.seed}.${im.mime.split("/")[1] === "jpeg" ? "jpg" : "png"}`;
    a.click();
  };

  async function downloadLatestBatch() {
    const batchImages = images.filter((image) => image.batchId === latestBatchId);
    if (!batchImages.length) return;
    try {
      const zip = new JSZip();
      batchImages.forEach((image, index) => {
        const extension = image.mime.split("/")[1] === "jpeg" ? "jpg" : image.mime.split("/")[1];
        zip.file(`image-${index + 1}-seed-${image.seed}.${extension}`, image.image_base64, { base64: true });
      });
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "generated-images.zip";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (zipError) {
      setError(`ZIP download nahi bana: ${zipError.message}`);
    }
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(String(text));
      setNotice(`${label} copied`);
      window.setTimeout(() => setNotice(""), 2000);
    } catch (copyError) {
      setError(`Clipboard mein copy nahi hua: ${copyError.message}`);
    }
  }

  async function clearHistory() {
    try {
      await clearImageHistory();
      setImages([]);
      setLatestBatchId("");
      setSelectedImage(null);
      setNotice("Image history cleared");
      window.setTimeout(() => setNotice(""), 2000);
    } catch (storageError) {
      setError(`History clear nahi hui: ${storageError.message}`);
    }
  }

  return (
    <div className={`studio-shell ${theme === "light" ? "theme-light" : "theme-dark"}`}>
      <header className="studio-header">
        <a className="brand-lockup" href="#" aria-label="ImagineX home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="none">
              <path d="M11 11 25 25M25 11 11 25" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="27" cy="9" r="2" fill="currentColor" />
            </svg>
          </span>
          <span className="brand-name">Imagine<span>X</span></span>
        </a>
        <div className="header-center"><span className="header-pulse" /> CREATIVE IMAGE LAB</div>
        <div className="header-actions">
          <span className={`connection-pill ${models.length ? "is-connected" : ""}`}>
            <span /> {models.length ? "ENGINE READY" : "CONNECTING"}
          </span>
          <button type="button" className="theme-toggle"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}>
            <span aria-hidden="true">{theme === "dark" ? "☼" : "☾"}</span>
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
        </div>
      </header>

      <main className="studio-main">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> A LITTLE IMAGINATION GOES A LONG WAY</div>
            <h1>Make something<br /><span>unforgettable.</span></h1>
            <p>Turn the picture in your head into something you can see, save, and share.</p>
            <a className="hero-link" href="#create">Start creating <span aria-hidden="true">↘</span></a>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-sun" />
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-mountain mountain-back" />
            <div className="art-mountain mountain-front" />
            <div className="art-reflection" />
            <div className="art-caption"><span>01 / YOUR NEXT IDEA</span><strong>Made of wonder.</strong></div>
            <div className="art-spark spark-one">✳</div>
            <div className="art-spark spark-two">✦</div>
          </div>
        </section>

        <section className="workspace-grid" id="create">
          <form onSubmit={onGenerate} className="prompt-panel">
            <div className="panel-heading">
              <div><span className="section-index">01</span><h2>Describe your vision</h2></div>
              <span className="prompt-limit">{prompt.length}/2000</span>
            </div>
            <label className="sr-only" htmlFor="image-prompt">Describe the image you want</label>
            <textarea id="image-prompt" rows={5} maxLength={2000} className={`${field} prompt-input`}
              value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder="A tiny bookstore floating above the clouds at golden hour..." />
            <div className="prompt-tools">
              <div className="style-list" aria-label="Prompt style presets">
                {STYLES.map((style) => (
                  <button key={style.label} type="button"
                    className={`style-chip ${prompt.includes(style.prompt) ? "is-selected" : ""}`}
                    onClick={() => applyStyle(style)}>
                    <span>{style.label === "Anime" ? "✧" : style.label === "Realistic" ? "◉" : "⌁"}</span>
                    {style.label}
                  </button>
                ))}
              </div>
              <button type="button" disabled={enhancing || !prompt.trim()}
                className="enhance-button" onClick={onEnhancePrompt}>
                <span aria-hidden="true">✦</span>{enhancing ? "Polishing..." : "Enhance prompt"}
              </button>
            </div>

            {cfg?.supports_negative && (
              <div className="form-field">
                <label htmlFor="negative-prompt">Avoid in the image</label>
                <input id="negative-prompt" className={field} value={negative}
                  onChange={(e) => setNegative(e.target.value)} placeholder="Blurry, low quality..." />
              </div>
            )}

            <div className="form-divider" />
            <div className="form-field">
              <label className="control-label" htmlFor="model-select"><span className="field-number">A</span> Image model</label>
              <select id="model-select" className={field} value={model}
                onChange={(e) => { setModel(e.target.value); setSteps(""); }}>
                {models.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>

            {cfg?.supports_size && (
              <div className="form-field">
                <label htmlFor="size-select"><span className="field-number">B</span> Canvas size</label>
                <select id="size-select" className={field} value={size} onChange={(e) => setSize(Number(e.target.value))}>
                  {SIZES.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
                </select>
              </div>
            )}

            <div className="settings-row">
              <div className="form-field">
                <label className="control-label" htmlFor="steps-input"><span className="field-number">B</span> Detail steps</label>
                <input id="steps-input" type="number" min="1" max={cfg?.max_steps ?? 20}
                  className={field} value={steps} placeholder={`Auto · max ${cfg?.max_steps ?? 8}`}
                  onChange={(e) => setSteps(e.target.value)} />
              </div>
              {cfg?.supports_guidance && (
                <div className="form-field">
                  <label htmlFor="guidance-input"><span className="field-number">C</span> Guidance · {guidance}</label>
                  <input id="guidance-input" type="range" min="1" max="20" step="0.5"
                    className="guidance-input" value={guidance} onChange={(e) => setGuidance(e.target.value)} />
                </div>
              )}
            </div>

            <div className="form-field batch-field">
              <label className="control-label"><span className="field-number">C</span> Images in this batch</label>
              <div className="batch-options" role="group" aria-label="Images in this batch">
                {[1, 2, 3, 4].map((count) => (
                  <button key={count} type="button" aria-pressed={Number(batch) === count}
                    className={Number(batch) === count ? "batch-option is-active" : "batch-option"}
                    onClick={() => setBatch(count)}>
                    {count}<span>{count === 1 ? " image" : " images"}</span>
                  </button>
                ))}
              </div>
            </div>

            {cfg?.supports_seed && (
              <div className="seed-controls">
                <label htmlFor="seed-input">Seed</label>
                <input id="seed-input" type="number" min="0" className={field} value={seed}
                  disabled={randomize} onChange={(e) => setSeed(e.target.value)} />
                <label className="random-seed">
                  <input type="checkbox" checked={randomize} onChange={(e) => setRandomize(e.target.checked)} />
                  Random
                </label>
              </div>
            )}

            <button type="submit" disabled={loading || historyLoading || !prompt.trim()}
              className="generate-button">
              <span>{loading ? "Creating your image..." : "Generate image"}</span>
              <span className="generate-arrow" aria-hidden="true">{loading ? "◌" : "↗"}</span>
            </button>
            <p className="privacy-note"><span aria-hidden="true">◈</span> Your images stay in this browser.</p>
            {error && <p className="studio-alert" role="alert">{error}</p>}
            {notice && <p className="studio-notice" role="status">{notice}</p>}
          </form>

          <section className="gallery-panel" aria-label="Generated image gallery">
            <div className="gallery-heading">
              <div>
                <span className="section-index">02</span>
                <h2>Your canvas</h2>
                <p>{historyLoading ? "Finding your saved images..." : `${images.length} ${images.length === 1 ? "creation" : "creations"} saved`}</p>
              </div>
              <div className="gallery-actions">
                <button type="button" disabled={!latestBatchId} className="quiet-button zip-gradient"
                  onClick={downloadLatestBatch}><span aria-hidden="true">↓</span> ZIP latest</button>
                <button type="button" disabled={!images.length} className="quiet-button quiet-danger clear-gradient"
                  onClick={clearHistory}>Clear</button>
              </div>
            </div>

            {loading && (
              <div className="loading-grid">
                {Array.from({ length: Number(batch) }).map((_, i) => (
                  <div key={i} className="image-skeleton"><span>Dreaming up image {i + 1}</span></div>
                ))}
              </div>
            )}

            {!loading && images.length === 0 && (
              <div className="empty-gallery">
                <div className="empty-art" aria-hidden="true">
                  <div className="empty-glow" />
                  <div className="empty-frame frame-back" />
                  <div className="empty-frame frame-front"><span>✳</span></div>
                  <span className="empty-star star-a">✦</span>
                  <span className="empty-star star-b">·</span>
                </div>
                <div className="empty-copy">
                  <span className="empty-kicker">{historyLoading ? "LOADING YOUR STUDIO" : "THE CANVAS IS YOURS"}</span>
                  <h3>{historyLoading ? "Gathering your ideas..." : "Nothing here. Yet."}</h3>
                  <p>{historyLoading ? "Your saved creations will appear in a moment." : "Start with a prompt, or borrow a little inspiration below."}</p>
                </div>
                {!historyLoading && (
                  <div className="inspiration-list">
                    {INSPIRATION.map((idea, index) => (
                      <button key={idea.title} type="button" className={`inspiration-card inspiration-${index + 1}`}
                        onClick={() => setPrompt(idea.prompt)}>
                        <span className="inspiration-number">0{index + 1}</span>
                        <span className="inspiration-text"><small>{idea.category}</small><strong>{idea.title}</strong></span>
                        <span className="inspiration-arrow" aria-hidden="true">↗</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="image-grid">
              {images.map((im) => (
                <figure key={im.id} className="image-card">
                  <button type="button" className="image-open" onClick={() => setSelectedImage(im)}
                    aria-label="Open full-size image preview">
                    <img src={`data:${im.mime};base64,${im.image_base64}`} alt={im.prompt} />
                    <span className="image-zoom" aria-hidden="true">↗</span>
                  </button>
                  <figcaption>
                    <div className="image-meta"><span>{im.model}</span><span>SEED {im.seed}</span></div>
                    <p title={im.prompt}>{im.prompt}</p>
                    <div className="image-actions">
                      <button type="button" onClick={() => copyText(im.prompt, "Prompt")}>Copy prompt</button>
                      <button type="button" title="FLUX.1 schnell does not support fixed seeds."
                        onClick={() => copyText(im.seed, "Seed")}>Copy seed</button>
                      <button type="button" className="image-download" onClick={() => download(im)}>Download ↓</button>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        </section>
      </main>

      {selectedImage && (
        <div className="preview-overlay" role="dialog" aria-modal="true" aria-label="Image preview"
          onClick={() => setSelectedImage(null)}>
          <div className="preview-topbar">
            <span>YOUR CREATION <i>·</i> {selectedImage.model}</span>
            <button type="button" onClick={() => setSelectedImage(null)}>Close <b>×</b></button>
          </div>
          <img src={`data:${selectedImage.mime};base64,${selectedImage.image_base64}`}
            alt={selectedImage.prompt} onClick={(event) => event.stopPropagation()} />
          <p>{selectedImage.prompt}</p>
        </div>
      )}
    </div>
  );
}
