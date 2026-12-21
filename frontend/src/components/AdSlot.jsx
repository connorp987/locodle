import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../utils/apiUtils";

let adsConfig = null;

// Ad settings from the backend's env vars; null while ads are turned off.
function loadAdsConfig() {
  adsConfig ??= fetch(`${API_BASE_URL}/api/config`)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => data?.ads ?? null)
    .catch(() => null);
  return adsConfig;
}

function loadAdSense(client) {
  if (document.getElementById("adsense-script")) return;
  const script = document.createElement("script");
  script.id = "adsense-script";
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
  document.head.appendChild(script);
}

// One Google ad. Renders nothing, and loads nothing from Google, unless ads
// are enabled. Web only: don't render it in the Discord activity.
const AdSlot = () => {
  const [ads, setAds] = useState(null);
  const insRef = useRef(null);
  const requested = useRef(false);

  useEffect(() => {
    let active = true;
    loadAdsConfig().then((config) => active && setAds(config));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ads || !insRef.current || requested.current) return;
    requested.current = true;
    loadAdSense(ads.client);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      console.error("Failed to request ad:", e);
    }
  }, [ads]);

  if (!ads) return null;

  // Test ads locally: real impressions from your own machine break AdSense rules
  const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

  // -mx-6 cancels the modal padding so 300px fits on 360px-wide phones
  return (
    <div className="ad-slot -mx-6 mt-8 pt-4 border-t border-slate-200 text-center">
      <p className="mb-2 text-xs text-ink-faint">Advertisement</p>
      <ins
        ref={insRef}
        className="adsbygoogle"
        style={{ display: "inline-block", width: 300, height: 250 }}
        data-ad-client={ads.client}
        data-ad-slot={ads.slot}
        data-adtest={isLocal ? "on" : undefined}
      />
    </div>
  );
};

export default AdSlot;
