import React from "react";
import SpotlightCard from "./SpotlightCard";
import { useTheme } from "../context/ThemeContext";

export default function HeroPreview() {
  const { theme } = useTheme();
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <SpotlightCard className="hero-preview-card" theme={dark ? "dark" : "light"} intensity={0.12} spotlightSize={320} softness={0.78} borderGlow={0.32} proximity={110} smoothing={0.28}>
      <div className="hero-preview-head">
        <div>
          <span className="preview-eyebrow">AUTHENTICATOR PREVIEW</span>
          <h2>Your accounts, at a glance.</h2>
          <p>One secure place for your verification codes.</p>
        </div>
        <span className="preview-status"><i /> READY</span>
      </div>
      <div className="preview-account-list">
        <div className="preview-account-row"><span className="preview-service-icon github">GH</span><span className="preview-service-meta"><strong>GitHub</strong><small>Developer account</small></span><span className="preview-code"><strong>XXX XXX</strong><small>6-digit code</small></span></div>
        <div className="preview-account-row"><span className="preview-service-icon google">G</span><span className="preview-service-meta"><strong>Google</strong><small>Personal account</small></span><span className="preview-code"><strong>XXX XXX</strong><small>6-digit code</small></span></div>
        <div className="preview-account-row"><span className="preview-service-icon aws">aws</span><span className="preview-service-meta"><strong>AWS</strong><small>Cloud account</small></span><span className="preview-code"><strong>XXX XXX</strong><small>6-digit code</small></span></div>
      </div>
      <div className="preview-vault-footer"><span className="preview-footer-mark">OK</span><span><strong>Demo preview</strong><small>No live verification secrets are shown.</small></span><span className="preview-footer-label">TOTP / HOTP</span></div>
    </SpotlightCard>
  );
}
