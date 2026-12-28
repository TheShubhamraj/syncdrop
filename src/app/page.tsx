"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ArrowRight,
  Code2,
  Image as ImageIcon,
  FileText,
  Link2,
  Timer,
  Shuffle,
  ShieldCheck,
} from "lucide-react";
import Brand from "@/components/Brand";
import { validRoom } from "@/lib/shared";
export default function Home() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  function open() {
    const slug = name.trim().toLowerCase();
    if (!validRoom(slug)) {
      setError("Use 3–80 letters, numbers, hyphens or underscores.");
      return;
    }
    router.push("/" + slug);
  }
  function random() {
    router.push("/" + crypto.randomUUID());
  }
  return (
    <div className="home">
      <header className="header">
        <Brand />
        <span className="header-note">
          <span className="status-dot" /> Temporary collaborative workspace
        </span>
      </header>
      <main className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="status-dot" /> SHARE WITHOUT THE FRICTION
          </div>
          <h1>
            Good things
            <br />
            travel <em>fast.</em>
          </h1>
          <p>
            Share code, snippets, screenshots and PDFs in a live room. Just send
            a link — no account setup, no extra steps.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              open();
            }}
            className="room-form"
          >
            <label htmlFor="room">Create or join a room</label>
            <div className="input-combo">
              <Link2 size={20} />
              <span className="prefix">/</span>
              <input
                id="room"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                placeholder="your-room-name"
                autoComplete="off"
                maxLength={80}
              />
              <button className="primary" type="submit">
                Open room <ArrowRight size={17} />
              </button>
            </div>
            {error && <p className="error">{error}</p>}
          </form>
          <button className="text-button" onClick={random}>
            <Shuffle size={16} /> Generate a random room{" "}
            <ArrowUpRight size={15} />
          </button>
          <div className="privacy-note">
            <ShieldCheck size={16} /> Anyone with the room link can join. Use a
            random room for a harder-to-guess link.
          </div>
        </div>
        <div className="hero-visual">
          <div className="preview-window">
            <div className="preview-top">
              <div className="window-dots">
                <i />
                <i />
                <i />
              </div>
              <span>workspace / study-group</span>
              <span className="online">
                <i /> live
              </span>
            </div>
            <div className="preview-editor">
              <div className="preview-label">
                <Code2 size={17} /> main.js <span>JavaScript</span>
              </div>
              <pre>
                <span className="line-no">1</span>{" "}
                <span className="code-key">const</span> share ={" "}
                <span className="code-key">async</span> () =&gt; {"{"}
                {"\n"}
                <span className="line-no">2</span>{" "}
                <span className="code-key">await</span> sync(
                <span className="code-str">{'"anything"'}</span>);{"\n"}
                <span className="line-no">3</span> {"}"};{"\n"}
                <span className="line-no">4</span>{" "}
                <span className="code-comment">{"// ready to share"}</span>
              </pre>
              <div className="cursor-label">Friend</div>
            </div>
            <div className="preview-files">
              <div className="preview-label">
                Attachments <span>2 files</span>
              </div>
              <div className="mini-file">
                <span className="file-icon image">
                  <ImageIcon size={20} />
                </span>
                <div>
                  <b>whiteboard.png</b>
                  <small>1.2 MiB</small>
                </div>
                <span className="mini-check">✓</span>
              </div>
              <div className="mini-file">
                <span className="file-icon pdf">
                  <FileText size={20} />
                </span>
                <div>
                  <b>notes.pdf</b>
                  <small>3.4 MiB</small>
                </div>
                <span className="mini-check">✓</span>
              </div>
            </div>
            <div className="preview-footer">
              <span>
                <i className="status-dot" /> All changes synced
              </span>
              <span>
                <Timer size={14} /> 24h rooms
              </span>
            </div>
          </div>
        </div>
      </main>
      <section className="feature-strip">
        <div>
          <Code2 />
          <strong>Live code</strong>
          <small>Syntax highlighting and instant updates.</small>
        </div>
        <div>
          <ImageIcon />
          <strong>Paste screenshots</strong>
          <small>Ctrl + V, drag and drop, or browse.</small>
        </div>
        <div>
          <FileText />
          <strong>PDF sharing</strong>
          <small>Preview and download files up to 5 MiB.</small>
        </div>
        <div>
          <Timer />
          <strong>Temporary by design</strong>
          <small>Rooms expire after 24 hours of inactivity.</small>
        </div>
      </section>
      <footer className="home-footer">
        SyncDrop <span>Made for sharing, not permanent storage.</span>
      </footer>
    </div>
  );
}
