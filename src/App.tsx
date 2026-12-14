import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BadgeCheck,
  Clapperboard,
  Clock3,
  Download,
  Film,
  FolderOpen,
  Gauge,
  HelpCircle,
  Home,
  Layers3,
  Link2,
  LoaderCircle,
  LogOut,
  Menu,
  MonitorPlay,
  Plus,
  Scissors,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { api, fetchMetadata, formatDuration, statusLabel, type Clip, type Metadata, type Project, type ProjectStatus } from "./lib/api";
import { supabase, supabaseConfigMissing } from "./lib/supabase";

const publicLandingOnly = import.meta.env.VITE_PUBLIC_LANDING_ONLY === "true";
const activeStatuses: ProjectStatus[] = ["uploading", "queued", "downloading", "analyzing", "rendering"];
const formatDate = (date: string) => new Date(date).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });

export default function App() {
  if (publicLandingOnly) return <PublicSite landingOnly />;

  const [user, setUser] = useState<User | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setSessionReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setSessionReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!sessionReady) return <LoadingPage />;
  if (!user) return <PublicSite />;
  return <AppShell user={user}><AuthenticatedRoutes /></AppShell>;
}

function PublicSite({ landingOnly = false }: { landingOnly?: boolean }) {
  const [showAuth, setShowAuth] = useState(false);
  const [initialMode, setInitialMode] = useState<"signin" | "signup">("signup");
  return (
    <div className="public-page">
      <header className="public-nav">
        <Brand publicLink={landingOnly} />
        {!landingOnly && <button className="button button-quiet" onClick={() => { setInitialMode("signin"); setShowAuth(true); }}>Inloggen <ArrowRight size={15} /></button>}
      </header>
      <main className="landing">
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot" /> {landingOnly ? "PUBLIEKE PREVIEW" : "VIDEO → MOMENT → CLIP"}</div>
          <h1>De momenten die<br />blijven hangen.<br /><span>Vind ze sneller.</span></h1>
          <p>{landingOnly
            ? "ClipGenius AI is in ontwikkeling. Deze publieke preview toont het concept; aanmelden, video's uploaden en AI-verwerking zijn nog niet beschikbaar."
            : "Upload een video waar je de rechten voor hebt. ClipGenius transcribeert, vindt sterke momenten en rendert ondertitelde verticale clips."}</p>
          <div className="hero-actions">
            {landingOnly
              ? <a className="button button-primary button-large" href="#hoe-het-werkt">Bekijk het concept <ArrowRight size={17} /></a>
              : <button className="button button-primary button-large" onClick={() => { setInitialMode("signup"); setShowAuth(true); }}>Maak gratis account <ArrowRight size={17} /></button>}
            <a className="hero-link" href="#hoe-het-werkt">Bekijk hoe het werkt <ArrowDownToLine size={14} /></a>
          </div>
          <div className="hero-assurance"><ShieldCheck size={15} /> {landingOnly ? "Geen account, upload of verwerking in deze preview" : "Alleen materiaal dat je mag uploaden en bewerken"}</div>
        </div>
        <div className="hero-art" aria-label="ClipGenius app illustratie">
          <div className="orb orb-one" /><div className="orb orb-two" />
          <div className="preview-window">
            <div className="preview-toolbar"><span className="preview-dot" /><span className="preview-dot" /><span className="preview-dot" /><div className="preview-title">Jouw content studio</div><span className="preview-live"><i /> {landingOnly ? "CONCEPT" : "LIVE ANALYSE"}</span></div>
            <div className="preview-content">
              <div className="preview-timeline"><div className="timeline-line" /><div className="timeline-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div><div className="timeline-cursor" /></div>
              <div className="preview-center"><div className="play-orb"><MonitorPlay size={23} /></div><span>Van lange video</span><strong>naar sterke momenten</strong></div>
              <div className="preview-bottom"><div className="preview-progress"><span /></div><span>{landingOnly ? "Illustratie van een toekomstige workflow" : "AI transcribeert en zoekt highlights"}</span><b>●  02:38</b></div>
            </div>
            <div className="floating-stat stat-top"><Sparkles size={15} /><span><b>Transcript eerst</b><small>Geen verzonnen momenten</small></span></div>
            <div className="floating-stat stat-bottom"><Gauge size={17} /><span><b>Score 1–100</b><small>AI-inschatting, geen garantie</small></span></div>
          </div>
          <div className="hero-glow" />
        </div>
      </main>
      <section id="hoe-het-werkt" className="how-section">
        <div className="section-heading"><span className="eyebrow">JOUW WERKSTROOM</span><h2>Van volledige video naar<br /><span>clips met context.</span></h2></div>
        <div className="steps-grid">
          <Step number="01" icon={<Link2 size={18} />} title="Koppel een bron" text={landingOnly ? "De beoogde versie verwerkt video's waarvoor je de gebruiksrechten hebt. Importeren is in deze preview uitgeschakeld." : "Plak een YouTube-, Twitch- of Kick VOD-link en upload een videobestand dat je mag verwerken."} />
          <Step number="02" icon={<AudioLines size={18} />} title="Analyseer de inhoud" text={landingOnly ? "Spraakherkenning en AI-momentselectie zijn onderdeel van het concept, maar nog niet beschikbaar op deze publieke pagina." : "Spraakherkenning en AI beoordelen transcriptmomenten. Alleen teruggevonden momenten worden geselecteerd."} />
          <Step number="03" icon={<Scissors size={18} />} title="Bekijk je clips" text={landingOnly ? "De preview bevat geen gegenereerde voorbeeldclips. Cliprendering en downloads zijn nog niet actief." : "FFmpeg rendert verticale video met ondertitels. Download de clips vanuit je privéproject."} />
        </div>
      </section>
      <footer className="public-footer"><Brand publicLink={landingOnly} /><span>Gebouwd voor makers die hun content mogen delen.</span><span>© {new Date().getFullYear()} ClipGenius AI</span></footer>
      {showAuth && !landingOnly && <AuthModal initialMode={initialMode} onClose={() => setShowAuth(false)} />}
    </div>
  );
}

function Step({ number, icon, title, text }: { number: string; icon: ReactNode; title: string; text: string }) {
  return <article className="step-card"><span className="step-number">{number}</span><div className="step-icon">{icon}</div><h3>{title}</h3><p>{text}</p></article>;
}

function AuthModal({ initialMode, onClose }: { initialMode: "signin" | "signup"; onClose: () => void }) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) {
      setMessage("Aanmelden is nog niet beschikbaar: voeg de Supabase-URL en anon key toe aan .env.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) setMessage("Account aangemaakt. Bevestig je e-mailadres via de mail voordat je inlogt.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Inloggen is mislukt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="icon-button auth-close" aria-label="Sluiten" onClick={onClose}><X size={17} /></button>
        <Brand />
        <h2 id="auth-title">{mode === "signup" ? "Maak je account" : "Welkom terug"}</h2>
        <p>Je projecten en gegenereerde clips blijven privé in je account.</p>
        <form className="form-stack" onSubmit={(event) => void submit(event)}>
          <label>E-mailadres<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="jij@voorbeeld.nl" /></label>
          <label>Wachtwoord<input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimaal 8 tekens" /></label>
          <button className="button button-primary button-full" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : null}{mode === "signup" ? "Account aanmaken" : "Inloggen"} <ArrowRight size={15} /></button>
        </form>
        {message && <p className="form-message">{message}</p>}
        <div className="auth-switch">{mode === "signup" ? "Heb je al een account?" : "Nieuw bij ClipGenius?"} <button onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMessage(""); }}>{mode === "signup" ? "Inloggen" : "Account aanmaken"}</button></div>
        <p className="auth-legal">Door verder te gaan, upload je alleen materiaal waarvoor je toestemming en gebruiksrechten hebt.</p>
      </section>
    </div>
  );
}

function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const [mobileNav, setMobileNav] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const title = useMemo(() => {
    const path = location.pathname.split("/")[1];
    const labels: Record<string, string> = { dashboard: "Dashboard", new: "Nieuwe video", projects: "Mijn projecten", clips: "Mijn clips", editor: "Clip bekijken", settings: "Instellingen", pricing: "Abonnementen" };
    return labels[path ?? ""] ?? (location.pathname.startsWith("/analysis/") ? "AI-analyse" : "Dashboard");
  }, [location.pathname]);

  async function signOut() {
    await supabase?.auth.signOut();
    navigate("/");
  }

  return (
    <div className="app-shell">
      {mobileNav && <button className="mobile-backdrop" aria-label="Menu sluiten" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand"><Brand /><button className="icon-button mobile-close" aria-label="Menu sluiten" onClick={() => setMobileNav(false)}><X size={17} /></button></div>
        <button className="button button-primary sidebar-create" onClick={() => { navigate("/new"); setMobileNav(false); }}><Plus size={16} /> Nieuw project</button>
        <div className="sidebar-label">WERKRUIMTE</div>
        <nav className="side-nav">
          <SideLink to="/dashboard" icon={<Home size={17} />} label="Overzicht" onClick={() => setMobileNav(false)} />
          <SideLink to="/projects" icon={<FolderOpen size={17} />} label="Mijn projecten" onClick={() => setMobileNav(false)} />
          <SideLink to="/clips" icon={<Clapperboard size={17} />} label="Mijn clips" onClick={() => setMobileNav(false)} />
        </nav>
        <div className="sidebar-label sidebar-label-lower">ACCOUNT</div>
        <nav className="side-nav">
          <SideLink to="/settings" icon={<Settings size={17} />} label="Instellingen" onClick={() => setMobileNav(false)} />
          <SideLink to="/pricing" icon={<Layers3 size={17} />} label="Abonnementen" onClick={() => setMobileNav(false)} />
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-help"><div className="help-icon"><HelpCircle size={17} /></div><b>Hulp nodig?</b><p>Bekijk de configuratiegids voor providers en AI-verwerking.</p><Link to="/settings" onClick={() => setMobileNav(false)}>Configuratie bekijken <ArrowRight size={13} /></Link></div>
        <div className="sidebar-user"><div className="avatar">{(user.email?.[0] ?? "C").toUpperCase()}</div><div className="user-copy"><b>{user.email?.split("@")[0] ?? "Maker"}</b><span>{user.email}</span></div><button className="icon-button user-logout" aria-label="Uitloggen" title="Uitloggen" onClick={() => void signOut()}><LogOut size={15} /></button></div>
      </aside>
      <main className="main-panel">
        <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Menu openen" onClick={() => setMobileNav(true)}><Menu size={19} /></button><div className="breadcrumb"><span>ClipGenius</span><i>/</i><b>{title}</b></div></div><div className="topbar-right"><span className="secure-pill"><ShieldCheck size={13} /> Privé workspace</span><div className="avatar avatar-small">{(user.email?.[0] ?? "C").toUpperCase()}</div></div></header>
        <div className="page-content">{children}</div>
      </main>
    </div>
  );
}

function Brand({ publicLink = false }: { publicLink?: boolean }) {
  const content = <><span className="brand-mark"><WandSparkles size={17} strokeWidth={2.2} /></span><span>clipgenius<span className="brand-ai">.ai</span></span></>;
  return publicLink
    ? <a href="/" className="brand-lockup" aria-label="ClipGenius AI home">{content}</a>
    : <Link to="/dashboard" className="brand-lockup" aria-label="ClipGenius dashboard">{content}</Link>;
}

function SideLink({ to, icon, label, onClick }: { to: string; icon: ReactNode; label: string; onClick: () => void }) {
  return <NavLink to={to} onClick={onClick} className={({ isActive }) => `side-link ${isActive ? "side-link-active" : ""}`}>{icon}<span>{label}</span></NavLink>;
}

function AuthenticatedRoutes() {
  return <Routes>
    <Route path="/dashboard" element={<DashboardPage />} />
    <Route path="/new" element={<NewProjectPage />} />
    <Route path="/projects" element={<ProjectsPage />} />
    <Route path="/analysis/:projectId" element={<AnalysisPage />} />
    <Route path="/clips" element={<ClipsPage />} />
    <Route path="/clips/:projectId" element={<ClipsPage />} />
    <Route path="/editor/:clipId" element={<EditorPage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="/pricing" element={<PricingPage />} />
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>;
}

function DashboardPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const result = await api.listProjects();
      setProjects(result.projects);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Projecten laden is mislukt.");
    } finally { setBusy(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const totalClips = projects.reduce((total, project) => total + (project.clip_count ?? 0), 0);
  const inProgress = projects.filter((project) => activeStatuses.includes(project.status)).length;
  return (
    <>
      <div className="welcome-row"><div><div className="eyebrow">JOUW CREATORS STUDIO</div><h1>Van lange video naar <span>sterke clips.</span></h1><p>Je contentwerkruimte. Begin met een video die je mag verwerken.</p></div><Link className="button button-primary" to="/new"><Plus size={16} /> Nieuwe video</Link></div>
      <div className="metric-grid">
        <Metric icon={<Film size={17} />} label="Projecten" value={busy ? "—" : String(projects.length)} accent="violet" />
        <Metric icon={<Clapperboard size={17} />} label="Clips gemaakt" value={busy ? "—" : String(totalClips)} accent="blue" />
        <Metric icon={<AudioLines size={17} />} label="In verwerking" value={busy ? "—" : String(inProgress)} accent="green" />
      </div>
      <div className="content-heading"><div><h2>Recente projecten</h2><p>Alleen jouw projecten en clips zijn hier zichtbaar.</p></div><Link className="text-link" to="/projects">Alle projecten <ArrowRight size={14} /></Link></div>
      {error && <Notice tone="error">{error}</Notice>}
      {busy ? <ProjectSkeletons /> : projects.length === 0 ? <EmptyProjects /> : <ProjectGrid projects={projects.slice(0, 6)} />}
      <div className="honesty-banner"><ShieldCheck size={16} /><p><b>Alleen materiaal met toestemming.</b> Bronlinks leveren metadata; upload alleen videobestanden die je wettelijk mag gebruiken. ClipGenius omzeilt geen platformbeperkingen.</p></div>
    </>
  );
}

function Metric({ icon, label, value, accent }: { icon: ReactNode; label: string; value: string; accent: string }) {
  return <div className="metric-card"><span className={`metric-icon ${accent}`}>{icon}</span><div><span>{label}</span><strong>{value}</strong></div><div className={`metric-glow ${accent}`} /></div>;
}

function EmptyProjects() {
  return <div className="empty-panel"><div className="empty-art"><div className="empty-film"><Film size={25} /><span>+</span></div><div className="empty-spark"><Sparkles size={14} /></div></div><h3>Nog geen projecten</h3><p>Start met een videolink en een videobestand waarvoor je de rechten hebt.</p><Link className="button button-primary" to="/new"><Plus size={16} /> Eerste project maken</Link></div>;
}

function ProjectSkeletons() {
  return <div className="project-grid">{[1, 2, 3].map((item) => <div className="skeleton-card" key={item}><div className="skeleton-image shimmer" /><div className="skeleton-line shimmer" /><div className="skeleton-line short shimmer" /></div>)}</div>;
}

function ProjectGrid({ projects }: { projects: Project[] }) {
  return <div className="project-grid">{projects.map((project) => <ProjectCard project={project} key={project.id} />)}</div>;
}

function ProjectCard({ project }: { project: Project }) {
  const busy = activeStatuses.includes(project.status);
  return <Link className="project-card" to={project.status === "completed" ? `/clips/${project.id}` : `/analysis/${project.id}`}>
    <div className="project-thumb">
      {project.source_thumbnail_url ? <img src={project.source_thumbnail_url} alt="" loading="lazy" /> : <div className="thumb-placeholder"><Film size={22} /></div>}
      <span className={`status-badge ${project.status === "failed" ? "status-failed" : project.status === "completed" ? "status-complete" : "status-active"}`}><i />{statusLabel(project.status)}</span>
      {project.status === "completed" && <span className="clip-count-badge"><Clapperboard size={12} />{project.clip_count ?? 0}</span>}
      {busy && <div className="thumb-progress"><span style={{ width: `${project.progress ?? 0}%` }} /></div>}
    </div>
    <div className="project-card-body"><div className="project-title-line"><h3>{project.source_title || project.source_url}</h3><span className="provider-tag">{project.platform}</span></div><p>{project.source_creator || "Eigen video"} <span>·</span> {formatDate(project.created_at)}</p><div className="project-card-foot"><span><Clock3 size={13} /> {project.requested_clip_duration}s clips</span><ArrowRight size={14} /></div></div>
  </Link>;
}

function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => { api.listProjects().then((result) => setProjects(result.projects)).catch((err) => setError(err.message)).finally(() => setBusy(false)); }, []);
  return <><PageTitle eyebrow="JOUW BIBLIOTHEEK" title="Mijn projecten" subtitle="Projecten blijven gekoppeld aan jouw account." action={<Link className="button button-primary" to="/new"><Plus size={16} /> Nieuw project</Link>} />
    {error && <Notice tone="error">{error}</Notice>}
    {busy ? <ProjectSkeletons /> : projects.length ? <ProjectGrid projects={projects} /> : <EmptyProjects />}
  </>;
}

function NewProjectPage() {
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [duration, setDuration] = useState(30);
  const [file, setFile] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [metadata, setMetadata] = useState<Metadata | null>(null);
  const [metadataBusy, setMetadataBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");

  async function checkMetadata() {
    if (!url.trim()) { setError("Plak eerst een video- of VOD-link."); return; }
    setError(""); setMetadataBusy(true); setMetadata(null);
    try { setMetadata(await fetchMetadata(url.trim())); }
    catch (err) { setError(err instanceof Error ? err.message : "Videogegevens ophalen is mislukt."); }
    finally { setMetadataBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!metadata) { setError("Controleer eerst de link en videogegevens."); return; }
    if (!file) { setError("Kies het bijbehorende videobestand. De link alleen geeft geen recht op een download."); return; }
    if (!rightsConfirmed) { setError("Bevestig dat je toestemming en rechten hebt om deze video te uploaden en te bewerken."); return; }
    if (!supabase) { setError("Supabase-authenticatie is niet ingesteld. Configureer de VITE_SUPABASE_* waarden."); return; }
    const contentType = ({
      mp4: "video/mp4",
      mov: "video/quicktime",
      webm: "video/webm",
      m4v: "video/x-m4v",
    } as Record<string, string>)[file.name.split(".").pop()?.toLowerCase() ?? ""];
    if (!contentType) { setError("Gebruik een MP4-, MOV-, WebM- of M4V-bestand."); return; }

    setBusy(true);
    setUploadMessage("Beveiligde projectupload voorbereiden…");
    try {
      const created = await api.createProject({
        url: metadata.canonicalUrl,
        durationSeconds: duration,
        fileName: file.name,
        contentType,
        fileSize: file.size,
        rightsConfirmed: true,
      });
      setUploadMessage("Video veilig naar je privéopslag uploaden…");
      const { error: uploadError } = await supabase.storage
        .from("source-videos")
        .uploadToSignedUrl(created.storagePath, created.uploadToken, file, { contentType, upsert: false });
      if (uploadError) throw new Error(`Video uploaden is mislukt: ${uploadError.message}`);
      setUploadMessage("Upload gereed. AI-verwerking starten…");
      await api.startProject(created.project.id);
      navigate(`/analysis/${created.project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Project aanmaken is mislukt.");
    } finally {
      setBusy(false);
      setUploadMessage("");
    }
  }

  return <>
    <PageTitle eyebrow="NIEUW PROJECT" title="Zet je video aan het werk." subtitle="Een link voor de metadata, plus het bronbestand dat je mag verwerken." />
    <div className="import-layout">
      <form className="import-main-card" onSubmit={(event) => void submit(event)}>
        <div className="form-section-head"><div className="step-icon"><Link2 size={17} /></div><div><h2>1. Voeg je videolink toe</h2><p>Ondersteund: YouTube, Twitch VOD en Kick VOD.</p></div></div>
        <label className="field-label" htmlFor="source-url">Video- of VOD-link</label>
        <div className="url-entry"><Link2 size={17} /><input id="source-url" value={url} onChange={(event) => { setUrl(event.target.value); setMetadata(null); }} placeholder="https://youtu.be/..." inputMode="url" type="url" required /><button className="button button-subtle" type="button" onClick={() => void checkMetadata()} disabled={metadataBusy || !url.trim()}>{metadataBusy ? <LoaderCircle size={15} className="spin" /> : "Link controleren"}</button></div>
        {metadata && <div className="metadata-result">{metadata.thumbnailUrl ? <img src={metadata.thumbnailUrl} alt="" /> : <div className="metadata-placeholder"><Film size={20} /></div>}<div><span className="provider-tag">{metadata.platform}</span><strong>{metadata.title || "Video gevonden"}</strong><span>{metadata.creator || "Kanaal onbekend"} {metadata.durationSeconds ? `· ${formatDuration(metadata.durationSeconds)}` : ""}</span>{metadata.metadataNotice && <small>{metadata.metadataNotice}</small>}</div><BadgeCheck size={17} className="metadata-check" /></div>}
        <div className="form-divider" />
        <div className="form-section-head"><div className="step-icon step-icon-blue"><Upload size={17} /></div><div><h2>2. Upload het bronbestand</h2><p>ClipGenius downloadt geen video’s via platformlinks. Upload een bestand dat je mag gebruiken.</p></div></div>
        <label className={`file-drop ${file ? "file-drop-selected" : ""}`}>
          <input type="file" accept=".mp4,.mov,.webm,.m4v,video/mp4,video/quicktime,video/webm,video/x-m4v" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          {file ? <><div className="upload-icon"><Film size={20} /></div><b>{file.name}</b><span>{(file.size / (1024 * 1024)).toFixed(1)} MB · klik om te wijzigen</span></> : <><div className="upload-icon"><Upload size={20} /></div><b>Sleep je videobestand hierheen</b>          <span>of klik om een bestand te kiezen · MP4, MOV, WebM of M4V · max 50 MB op gratis Supabase-plan</span></>}
        </label>
        <div className="form-divider" />
        <div className="form-section-head"><div className="step-icon step-icon-violet"><Scissors size={17} /></div><div><h2>3. Clipinstellingen</h2><p>Kies de gewenste lengte per fragment.</p></div></div>
        <div className="duration-options">{[15, 30, 45, 60].map((seconds) => <button key={seconds} type="button" className={`duration-option ${duration === seconds ? "duration-option-active" : ""}`} onClick={() => setDuration(seconds)}><span>{seconds}</span><small>seconden</small></button>)}</div>
        <label className="rights-check"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>Ik heb de benodigde rechten en toestemming om deze video te uploaden, te transcriberen en clips te genereren.</span></label>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="form-actions"><Link className="button button-quiet" to="/dashboard"><ArrowLeft size={15} /> Terug</Link><button className="button button-primary" disabled={busy || metadataBusy}>{busy ? <><LoaderCircle size={16} className="spin" /> {uploadMessage || "Bezig…"}</> : <><Sparkles size={16} /> Upload & analyseer <ArrowRight size={15} /></>}</button></div>
      </form>
      <aside className="import-aside">
        <div className="aside-card"><div className="aside-icon"><ShieldCheck size={17} /></div><h3>Gebruiksrechten</h3><p>Een openbare link is geen toestemming om content te downloaden of opnieuw te publiceren. Upload alleen je eigen materiaal of video waarvoor je expliciete rechten hebt.</p></div>
        <div className="aside-card aside-card-glow"><div className="aside-icon aside-icon-purple"><Sparkles size={17} /></div><h3>Wat wordt verwerkt?</h3><ul><li><BadgeCheck size={13} /> Spraaktranscriptie met tijdcodes</li><li><BadgeCheck size={13} /> AI-selectie uit de transcriptie</li><li><BadgeCheck size={13} /> Verticale MP4 met ondertitels</li><li><BadgeCheck size={13} /> Privéopslag in je account</li></ul></div>
        <p className="privacy-note"><ShieldCheck size={13} /> Je videobestand blijft in afgeschermde cloudopslag.</p>
      </aside>
    </div>
  </>;
}

function AnalysisPage() {
  const { projectId = "" } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const refresh = useCallback(async () => {
    try {
      const result = await api.project(projectId);
      setProject(result.project);
      setClips(result.clips);
      setError("");
      if (result.project.status === "completed") navigate(`/clips/${projectId}`, { replace: true });
    } catch (err) { setError(err instanceof Error ? err.message : "Projectstatus ophalen is mislukt."); }
    finally { setLoading(false); }
  }, [navigate, projectId]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  if (loading) return <LoadingPage />;
  if (!project) return <Notice tone="error">{error || "Project niet gevonden."}</Notice>;
  const progress = project.progress ?? 0;
  const failed = project.status === "failed";
  return <div className="analysis-page">
    <PageTitle eyebrow="PROJECTSTATUS" title={project.source_title || "Videoanalyse"} subtitle={project.source_creator ? `Video van ${project.source_creator}` : project.source_url} action={<Link className="button button-quiet" to="/projects"><ArrowLeft size={15} /> Projecten</Link>} />
    <section className={`analysis-card ${failed ? "analysis-failed" : ""}`}>
      <div className="analysis-orbit"><div className="orbit-ring" /><div className="orbit-core">{failed ? <X size={22} /> : project.status === "completed" ? <BadgeCheck size={22} /> : <Sparkles size={22} />}</div><div className="orbit-particle particle-a" /><div className="orbit-particle particle-b" /></div>
      <span className={`analysis-status-pill ${failed ? "tone-error" : ""}`}><i />{statusLabel(project.status)}</span>
      <h2>{failed ? "De verwerking is gestopt." : statusLabel(project.status)}</h2>
      <p>{failed ? "Er is geen nepresultaat aangemaakt. Controleer de configuratie en probeer het later opnieuw." : "Status wordt rechtstreeks uit de verwerkingswachtrij opgehaald."}</p>
      <div className="analysis-progress"><div className="progress-label"><span>Voortgang</span><b>{progress}%</b></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>
      <div className="analysis-phases">{[
        ["Bron ophalen", ["downloading", "analyzing", "rendering", "completed"].includes(project.status)],
        ["Transcript maken", ["analyzing", "rendering", "completed"].includes(project.status)],
        ["Momenten selecteren", ["rendering", "completed"].includes(project.status)],
        ["Clips renderen", project.status === "completed"],
      ].map(([label, complete]) => <div className={`analysis-phase ${complete ? "phase-done" : ""}`} key={label as string}><span>{complete ? <BadgeCheck size={14} /> : <span className="phase-dot" />}</span>{label as string}</div>)}</div>
      {failed && <Notice tone="error">{project.error_message || "Verwerking mislukt; controleer instellingen en logs."}</Notice>}
      {error && !failed && <Notice tone="error">{error}</Notice>}
      <div className="analysis-foot"><span><Clock3 size={14} /> {project.requested_clip_duration}s doelduur</span><span><Clapperboard size={14} /> {clips.length} clips opgeslagen</span><span><span className="poll-dot" /> Automatische statusupdate</span></div>
    </section>
  </div>;
}

function ClipsPage() {
  const { projectId } = useParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedProject, setSelectedProject] = useState(projectId ?? "");
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState("");
  useEffect(() => {
    setZipError("");
    api.listProjects().then(async ({ projects: all }) => {
      setProjects(all);
      const completed = all.filter((item) => item.status === "completed");
      const chosenId = projectId ?? completed[0]?.id ?? "";
      setSelectedProject(chosenId);
      if (chosenId) {
        const detail = await api.project(chosenId);
        setProject(detail.project);
        setClips(detail.clips);
      }
    }).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, [projectId]);
  async function changeProject(id: string) {
    setSelectedProject(id); setLoading(true); setClips([]); setProject(null); setError(""); setZipError("");
    try { const detail = await api.project(id); setProject(detail.project); setClips(detail.clips); }
    catch (err) { setError(err instanceof Error ? err.message : "Clips ophalen is mislukt."); }
    finally { setLoading(false); }
  }
  async function downloadProjectZip() {
    if (!selectedProject) return;
    setZipBusy(true);
    setZipError("");
    try {
      const { downloadUrl } = await api.prepareClipZip(selectedProject);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "";
      link.rel = "noreferrer";
      document.body.append(link);
      link.click();
      link.remove();
    } catch (err) {
      setZipError(err instanceof Error ? err.message : "De ZIP-download kon niet worden gestart.");
    } finally {
      setZipBusy(false);
    }
  }

  return <>
    <PageTitle eyebrow="JOUW RESULTATEN" title="Mijn clips" subtitle="Clips worden pas getoond nadat de video echt is verwerkt." action={<Link className="button button-primary" to="/new"><Plus size={16} /> Nieuw project</Link>} />
    {projects.filter((item) => item.status === "completed").length > 1 && <div className="select-project"><label htmlFor="project-choice">Project</label><select id="project-choice" value={selectedProject} onChange={(event) => void changeProject(event.target.value)}>{projects.filter((item) => item.status === "completed").map((item) => <option value={item.id} key={item.id}>{item.source_title || item.source_url}</option>)}</select></div>}
    {error && <Notice tone="error">{error}</Notice>}
    {loading ? <div className="loading-inline"><LoaderCircle size={19} className="spin" /> Clips ophalen…</div> : clips.length ? <>
      {project && <div className="clip-project-heading"><div><span className="eyebrow">{project.platform.toUpperCase()} · {formatDate(project.created_at)}</span><h2>{project.source_title || "Video project"}</h2><p>{clips.length} werkelijk gerenderde clips · score gebaseerd op transcriptanalyse</p></div><div className="clip-project-actions"><div className="clip-header-stat"><Gauge size={17} /><span>AI-inschatting<br /><b>geen bereikgarantie</b></span></div><button className="button button-primary button-small" disabled={zipBusy || !selectedProject} onClick={() => void downloadProjectZip()}>{zipBusy ? <LoaderCircle className="spin" size={14} /> : <Download size={14} />}{zipBusy ? " ZIP voorbereiden…" : ` Download ${clips.length} clips als ZIP`}</button></div></div>}
      {zipError && <Notice tone="error">{zipError}</Notice>}
      <div className="clip-grid">{clips.map((clip, index) => <ClipCard clip={clip} index={index} key={clip.id} />)}</div>
    </> : !error ? <div className="empty-panel"><div className="empty-art"><div className="empty-film"><Clapperboard size={24} /></div></div><h3>Geen clips beschikbaar</h3><p>Maak een project en voltooi de echte AI-verwerking om clips hier te zien.</p><Link className="button button-primary" to="/new"><Plus size={16} /> Video toevoegen</Link></div> : null}
  </>;
}

function ClipCard({ clip, index }: { clip: Clip; index: number }) {
  return <article className="clip-card">
    <div className="clip-video-wrap">{clip.videoUrl ? <video src={clip.videoUrl} controls preload="metadata" playsInline /> : <div className="clip-unavailable"><Film size={22} /><span>Video-URL vernieuwen</span></div>}<span className="clip-index">CLIP {String(index + 1).padStart(2, "0")}</span><span className="clip-length">{formatDuration(clip.duration_seconds)}</span></div>
    <div className="clip-card-body"><div className="clip-score-row"><span className="category-chip">{clip.category}</span><span className={`virality-score ${clip.virality_score >= 75 ? "score-high" : ""}`}><Zap size={12} />{clip.virality_score}<small>/100</small></span></div><h3>{clip.title}</h3><p className="clip-timecode">{formatDuration(clip.start_seconds)} – {formatDuration(clip.end_seconds)}</p><p className="caption-snippet">{clip.caption_text || "Geen transcript beschikbaar."}</p><div className="clip-actions"><Link className="button button-subtle button-small" to={`/editor/${clip.id}`}><MonitorPlay size={14} /> Bekijken</Link>{clip.videoUrl ? <a className="button button-subtle button-small" href={clip.videoUrl} download={`clipgenius-${index + 1}.mp4`}><Download size={14} /> Download</a> : <span className="clip-expired">Downloadlink verlopen</span>}</div></div>
  </article>;
}

function EditorPage() {
  const { clipId = "" } = useParams();
  const [clip, setClip] = useState<Clip | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.listProjects().then(async ({ projects }) => {
      for (const candidate of projects) {
        const detail = await api.project(candidate.id);
        const found = detail.clips.find((item) => item.id === clipId);
        if (found) { setProject(detail.project); setClip(found); return; }
      }
      setError("Deze clip staat niet in jouw projecten.");
    }).catch((err) => setError(err.message));
  }, [clipId]);
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!clip || !project) return <LoadingPage />;
  return <>
    <PageTitle eyebrow="CLIP BEKIJKEN" title={clip.title} subtitle={`${project.source_title || "Project"} · ${clip.category}`} action={<Link className="button button-quiet" to={`/clips/${project.id}`}><ArrowLeft size={15} /> Terug naar clips</Link>} />
    <div className="editor-layout"><section className="editor-preview"><div className="editor-canvas">{clip.videoUrl && <video src={clip.videoUrl} controls playsInline />}</div><div className="editor-preview-info"><span>{clip.duration_seconds}s · verticaal 9:16</span><span>Score {clip.virality_score}/100</span></div></section><aside className="editor-settings"><div className="editor-panel-title"><Scissors size={16} /><h3>Clipdetails</h3></div><label>Virality-inschatting<div className="readonly-control"><Gauge size={15} />{clip.virality_score} / 100</div></label><label>Begintijd<div className="readonly-control">{formatDuration(clip.start_seconds)}</div></label><label>Eindtijd<div className="readonly-control">{formatDuration(clip.end_seconds)}</div></label><label>Ondertiteling<div className="caption-readonly">{clip.caption_text || "Geen spraaktranscript gevonden."}</div></label><p className="editor-notice"><HelpCircle size={15} /> Dit is momenteel een voorbeeld- en downloadweergave. Knippen, captionbewerking, face tracking, watermark en opnieuw renderen zijn nog niet geïmplementeerd; er worden geen acties gesimuleerd.</p>{clip.videoUrl && <a className="button button-primary button-full" href={clip.videoUrl} download><Download size={15} /> Download MP4</a>}</aside></div>
  </>;
}

function SettingsPage() {
  const [health, setHealth] = useState<{ processingReady: boolean; missing: string[]; integrations: Record<string, boolean> } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.getHealth().then(setHealth).catch((err) => setError(err.message)); }, []);
  const integrationLabels: Record<string, string> = { supabase: "Supabase database & storage", openai: "OpenAI transcript en momentanalyse", redis: "Redis achtergrondwachtrij", ffmpeg: "FFmpeg video-rendering", ffprobe: "FFprobe mediacontrole" };
  return <>
    <PageTitle eyebrow="ACCOUNT & VERWERKING" title="Instellingen" subtitle="Bekijk de status en configureer de services voor je privéprojecten." />
    <div className="settings-grid"><section className="settings-card"><div className="settings-head"><span className="settings-icon"><Zap size={17} /></span><div><h2>Verwerkingsservices</h2><p>Live status van de serverconfiguratie.</p></div>{health && <span className={`health-pill ${health.processingReady ? "health-good" : "health-warn"}`}><i />{health.processingReady ? "Klaar" : "Niet compleet"}</span>}</div>
      {error && <Notice tone="error">{error}</Notice>}
      {health ? <div className="integration-list">{Object.entries(health.integrations).map(([key, configured]) => <div className="integration-row" key={key}><span className={`integration-status ${configured ? "integration-on" : ""}`} /><span>{integrationLabels[key] ?? key}</span><small>{configured ? "Geconfigureerd" : "Ontbreekt"}</small></div>)}</div> : <div className="loading-inline"><LoaderCircle className="spin" size={17} /> Status controleren…</div>}
      {health && !health.processingReady && <div className="config-callout"><b>Ontbrekende configuratie</b><p>Verwerking start niet zonder de volgende instellingen: <code>{health.missing.join(", ")}</code>.</p><span>Delegeer een lokaal .env-bestand vanuit .env.example en voer de database-migratie uit.</span></div>}
    </section><section className="settings-card account-card"><div className="settings-head"><span className="settings-icon settings-icon-blue"><ShieldCheck size={17} /></span><div><h2>Account & privacy</h2><p>Je uploads zijn afgeschermd.</p></div></div><div className="privacy-detail"><BadgeCheck size={15} /><span>Account-authenticatie via Supabase Auth</span></div><div className="privacy-detail"><BadgeCheck size={15} /><span>Bronbestanden en clips in private buckets</span></div><div className="privacy-detail"><BadgeCheck size={15} /><span>Projecten afgeschermd met account-ID en RLS</span></div><div className="privacy-detail"><BadgeCheck size={15} /><span>Verwijder bestanden via Supabase Storage beleid</span></div></section></div>
  </>;
}

function PricingPage() {
  return <>
    <PageTitle eyebrow="ABONNEMENTEN" title="Prijzen zonder verrassingen." subtitle="ClipGenius is in vroege ontwikkeling; betaalde plannen zijn nog niet gekoppeld." />
    <div className="pricing-grid"><PricingCard name="Starter" price="Gratis" description="Test de flow met je eigen, toegestane bronbestanden." features={["Supabase-account", "Projecten en transcriptstatus", "Kies 15, 30, 45 of 60 seconden"]} /><PricingCard featured name="Creator" price="Binnenkort" description="Een betaalplan wordt pas actief als facturering is geïntegreerd." features={["AI-selectie uit transcript", "Verticale clips met ondertitels", "Privéopslag en statusupdates"]} /><PricingCard name="Studio" price="Binnenkort" description="Voor teams en grotere verwerkingsvolumes." features={["Meerdere gebruikers", "Meer opslag", "Schaalbare verwerkingswachtrij"]} /></div>
    <div className="pricing-note"><HelpCircle size={15} /><p>Er zijn geen nep-betaalknoppen: Stripe, planlimieten en self-service abonnementen zijn nog niet aangesloten.</p></div>
  </>;
}

function PricingCard({ name, price, description, features, featured }: { name: string; price: string; description: string; features: string[]; featured?: boolean }) {
  return <article className={`pricing-card ${featured ? "pricing-featured" : ""}`}>{featured && <span className="pricing-popular">IN ONTWIKKELING</span>}<span className="pricing-name">{name}</span><h2>{price}</h2><p>{description}</p><div className="pricing-divider" /><ul>{features.map((feature) => <li key={feature}><BadgeCheck size={14} />{feature}</li>)}</ul></article>;
}

function PageTitle({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-title"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>;
}

function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}><HelpCircle size={15} /><span>{children}</span></div>;
}

function LoadingPage() {
  return <div className="loading-page"><span className="brand-mark"><WandSparkles size={18} /></span><LoaderCircle className="spin" size={18} /> ClipGenius laden…</div>;
}
