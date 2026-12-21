use std::{env, path::PathBuf};

use ed25519_dalek::VerifyingKey;

/// Runtime configuration, read once from the environment at startup.
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub static_dir: Option<PathBuf>,
    pub frontend_url: Option<String>,
    pub run_migrations: bool,

    pub discord_client_id: Option<String>,
    pub discord_client_secret: Option<String>,
    pub discord_bot_token: Option<String>,
    /// Application public key, used to verify HTTP interaction requests.
    pub discord_public_key: Option<VerifyingKey>,
    pub summary_hour: String,
    pub summary_minute: String,

    pub ga_measurement_id: String,
    pub ga_api_secret: Option<String>,

    /// ArcGIS Location Platform key for map tiles in the Discord activity. The
    /// web build gets the same variable at build time (see Dockerfile).
    pub arcgis_api_key: Option<String>,

    /// AdSense publisher ID ("ca-pub-..."). On its own it only publishes
    /// /ads.txt, which Google checks before approving a site.
    pub adsense_client: Option<String>,
    /// Ad unit IDs; set only when ads are enabled and there's a client.
    pub ad_slots: AdSlots,
}

#[derive(Debug, Default, PartialEq)]
pub struct AdSlots {
    /// 160x600, on both sides of the map on large screens.
    pub side: Option<String>,
    /// 320x50, below the map on smaller screens.
    pub banner: Option<String>,
}

/// Validates the AdSense settings. A mistake here turns the affected ads off
/// with a log line rather than taking the site down.
fn adsense(
    enabled: bool,
    client: Option<String>,
    side: Option<String>,
    banner: Option<String>,
) -> (Option<String>, AdSlots) {
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let client = client.map(|c| c.trim().to_string()).filter(|c| {
        let ok = c.strip_prefix("ca-pub-").is_some_and(digits);
        if !ok {
            tracing::error!("ADSENSE_CLIENT_ID must look like ca-pub-1234567890; ignoring it");
        }
        ok
    });
    if !enabled {
        return (client, AdSlots::default());
    }
    if client.is_none() {
        tracing::error!("ADS_ENABLED needs a valid ADSENSE_CLIENT_ID; ads stay off");
        return (client, AdSlots::default());
    }
    let slot = |name: &str, value: Option<String>| {
        let value = value.map(|s| s.trim().to_string()).filter(|s| digits(s));
        if value.is_none() {
            tracing::error!("{name} is missing or not a number; that ad stays off");
        }
        value
    };
    let slots = AdSlots {
        side: slot("ADSENSE_SIDE_SLOT_ID", side),
        banner: slot("ADSENSE_BANNER_SLOT_ID", banner),
    };
    (client, slots)
}

/// An env var, treating empty values as unset.
pub fn var(name: &str) -> Option<String> {
    env::var(name).ok().filter(|v| !v.trim().is_empty())
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let discord_public_key = match var("DISCORD_PUBLIC_KEY") {
            None => None,
            Some(hex_key) => {
                let bytes: [u8; 32] = hex::decode(hex_key.trim())
                    .ok()
                    .and_then(|b| b.try_into().ok())
                    .ok_or("DISCORD_PUBLIC_KEY must be 64 hex characters")?;
                Some(
                    VerifyingKey::from_bytes(&bytes)
                        .map_err(|e| format!("DISCORD_PUBLIC_KEY is invalid: {e}"))?,
                )
            }
        };

        // An explicit STATIC_DIR must exist; the default is optional so the
        // API can run on its own during development.
        let static_dir = match var("STATIC_DIR") {
            Some(dir) => {
                let path = PathBuf::from(dir);
                if !path.join("index.html").is_file() {
                    return Err(format!(
                        "STATIC_DIR {} has no index.html",
                        path.display()
                    ));
                }
                Some(path)
            }
            None => Some(PathBuf::from("public")).filter(|p| p.join("index.html").is_file()),
        };

        let (adsense_client, ad_slots) = adsense(
            matches!(var("ADS_ENABLED").as_deref(), Some("1" | "true" | "yes")),
            var("ADSENSE_CLIENT_ID"),
            var("ADSENSE_SIDE_SLOT_ID"),
            var("ADSENSE_BANNER_SLOT_ID"),
        );

        Ok(Self {
            port: var("PORT").and_then(|p| p.parse().ok()).unwrap_or(3001),
            database_url: var("DATABASE_URL").unwrap_or_else(|| {
                "postgresql://locodle:locodle_dev_password@localhost:5432/locodle".into()
            }),
            static_dir,
            frontend_url: var("FRONTEND_URL"),
            run_migrations: matches!(
                var("RUN_MIGRATIONS").as_deref(),
                Some("1" | "true" | "yes")
            ),
            discord_client_id: var("DISCORD_CLIENT_ID"),
            discord_client_secret: var("DISCORD_CLIENT_SECRET"),
            discord_bot_token: var("DISCORD_BOT_TOKEN"),
            discord_public_key,
            summary_hour: var("DISCORD_SUMMARY_HOUR").unwrap_or_else(|| "9".into()),
            summary_minute: var("DISCORD_SUMMARY_MINUTE").unwrap_or_else(|| "30".into()),
            ga_measurement_id: var("GA_MEASUREMENT_ID").unwrap_or_else(|| "G-8V7LKZ4W98".into()),
            ga_api_secret: var("GA_API_SECRET"),
            arcgis_api_key: var("ARCGIS_API_KEY").map(|k| k.trim().to_string()),
            adsense_client,
            ad_slots,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::{AdSlots, adsense};

    #[test]
    fn adsense_settings() {
        let s = |v: &str| Some(v.to_string());
        let client = s("ca-pub-123");
        let both = AdSlots { side: s("4"), banner: s("5") };
        assert_eq!(adsense(true, client.clone(), s("4"), s("5")), (client.clone(), both));
        // Off: ads.txt only
        assert_eq!(adsense(false, client.clone(), s("4"), s("5")), (client.clone(), AdSlots::default()));
        // One bad slot doesn't affect the other
        let side = AdSlots { side: s("4"), banner: None };
        assert_eq!(adsense(true, client.clone(), s("4"), s("x")), (client, side));
        assert_eq!(adsense(true, s("pub-123"), s("4"), s("5")), (None, AdSlots::default()));
        assert_eq!(adsense(false, None, None, None), (None, AdSlots::default()));
    }
}
