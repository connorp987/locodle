import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../utils/apiUtils";

// Room for a 160x600 ad on each side while the map keeps most of the width.
// 700px is the header plus the ad, its label and spacing.
const SIDE_ADS_QUERY = "(min-width: 1280px) and (min-height: 700px)";
// Phones held sideways have no height to spare
const BANNER_QUERY = "(min-height: 500px)";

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

function useAdsConfig() {
  const [ads, setAds] = useState(null);
  useEffect(() => {
    let active = true;
    const load = () =>
      loadAdsConfig().then((config) => active && setAds(config));
    // Let the map load first
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => {
      active = false;
      window.removeEventListener("load", load);
    };
  }, []);
  return ads;
}

function useMediaQuery(media) {
  const [matches, setMatches] = useState(
    () => window.matchMedia(media).matches
  );
  useEffect(() => {
    const query = window.matchMedia(media);
    const update = () => setMatches(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [media]);
  return matches;
}

// One fixed-size Google ad unit.
const AdUnit = ({ client, slot, width, height }) => {
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    loadAdSense(client);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      console.error("Failed to request ad:", e);
    }
  }, [client]);

  // Test ads locally: real impressions from your own machine break AdSense rules
  const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

  return (
    <>
      <p className="mb-2 text-xs text-ink-faint">Advertisement</p>
      <ins
        className="adsbygoogle"
        style={{ display: "inline-block", width, height }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-adtest={isLocal ? "on" : undefined}
      />
    </>
  );
};

// Both ad placements render nothing, and load nothing from Google, unless ads
// are enabled. Web only: don't render them in the Discord activity.

// Vertical ad in its own column beside the map, on large screens.
export const SideAd = () => {
  const ads = useAdsConfig();
  const fits = useMediaQuery(SIDE_ADS_QUERY);
  if (!ads?.sideSlot || !fits) return null;
  return (
    <aside className="ad-slot flex-shrink-0 w-48 pt-3 bg-white text-center">
      <AdUnit client={ads.client} slot={ads.sideSlot} width={160} height={600} />
    </aside>
  );
};

// Small banner below the map, on screens without side ads. The padding keeps
// it clear of the search box and guess buttons just above.
export const BannerAd = () => {
  const ads = useAdsConfig();
  const sideAdsFit = useMediaQuery(SIDE_ADS_QUERY);
  const tallEnough = useMediaQuery(BANNER_QUERY);
  if (!ads?.bannerSlot || !tallEnough || (sideAdsFit && ads.sideSlot)) {
    return null;
  }
  return (
    <aside className="ad-slot flex-shrink-0 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white text-center leading-none">
      <AdUnit client={ads.client} slot={ads.bannerSlot} width={320} height={50} />
    </aside>
  );
};
