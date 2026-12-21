import { useEffect, useState, useCallback } from "react";
import { DiscordContext } from "../contexts/DiscordContext";
import { API_BASE_URL } from "../utils/apiUtils";
import { getAnalyticsId } from "../utils/storageUtils";
import { getDiscordAuthUrl, DISCORD_CLIENT_ID } from "../utils/discordUtils";

// Module-level flag to prevent double code exchange in React Strict Mode
let processedCode = null;

const DiscordActivityWrapper = ({ children }) => {
  const [auth, setAuth] = useState(null);
  const [error, setError] = useState(null);
  const [isDiscord, setIsDiscord] = useState(false);
  const [discordSdk, setDiscordSdk] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [loginError, setLoginError] = useState(null);
  const [isGuestMode, setIsGuestMode] = useState(false);

  // Analytics helper. Never send Discord IDs or usernames: Google Analytics
  // forbids personally identifiable data.
  const trackEvent = useCallback(
    async (eventName, params = {}) => {
      let userType;
      if (isGuestMode) {
        userType = "guest";
      } else if (currentUser) {
        userType = "discord_user";
      } else {
        userType = "anonymous";
      }

      const platform = isDiscord ? "discord_activity" : "web";

      const enhancedEventInfo = {
        ...params,
        platform: platform,
        user_type: userType,
      };

      if (isDiscord) {
        // Send to Backend Proxy
        try {
          // Use relative URL for proxy
          await fetch("/api/analytics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event_name: eventName,
              params: enhancedEventInfo,
              client_id: getAnalyticsId(),
            }),
          });
        } catch (e) {
          console.error("Failed to send analytics", e);
        }
      } else {
        // Standard Web GA
        if (window.gtag) {
          // Set user properties for segmentation
          window.gtag("set", "user_properties", {
            platform: platform,
            user_type: userType,
          });

          // Send event with enhanced params
          window.gtag("event", eventName, enhancedEventInfo);
        }
      }
    },
    [isDiscord, currentUser, isGuestMode]
  );

  // Update Discord Activity status (Rich Presence)
  const setActivityStatus = useCallback(
    async (state, details, persist = false) => {
      if (!isDiscord || !discordSdk) return;

      try {
        const activityConfig = {
          state: state, // e.g., "Completed in 3 guesses!"
          details: details, // e.g., "Playing Locodle"
        };

        // If persist is true, try to make the status persist after instance ends
        if (persist) {
          activityConfig.instance = false;
        }

        await discordSdk.commands.setActivity(activityConfig);
      } catch (e) {
        console.error("Failed to set activity status:", e);
      }
    },
    [isDiscord, discordSdk]
  );

  // Post a custom result message to the Discord channel (via backend proxy)
  const postChannelMessage = useCallback(
    async (messageContent) => {
      if (!isDiscord || !discordSdk) {
        console.warn(
          "postChannelMessage called outside of Discord or before SDK ready"
        );
        return false;
      }

      const controller = new AbortController();
      // The backend verifies the player with Discord before posting
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      try {
        const channelId = discordSdk.channelId;

        // Send to backend which will post using the bot
        // Use full URL if possible or ensure relative URL is handled by proxy
        const response = await fetch("/api/post-result-message", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            channelId,
            content: messageContent,
            // Lets the backend check the player is in this channel's server
            access_token: auth?.access_token,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        return response.ok;
      } catch (e) {
        clearTimeout(timeoutId);
        if (e.name === "AbortError") {
          console.error("Post message timed out after 10 seconds");
        } else {
          console.error("Failed to post message to channel:", e);
        }
        return false;
      }
    },
    [isDiscord, discordSdk, auth]
  );

  // Close the activity
  const closeActivity = useCallback(async () => {
    if (!isDiscord || !discordSdk) return;

    try {
      if (typeof discordSdk.close === "function") {
        // Use official .close() method with status code 1000 (Normal Closure)
        discordSdk.close(1000);
      }
    } catch (e) {
      console.error("Failed to close activity:", e);
    }
  }, [isDiscord, discordSdk]);

  // Activities run in a sandboxed iframe, so links go through the SDK
  // (Discord shows its own "leaving Discord" prompt); on the web, a new tab.
  const openExternalLink = useCallback(
    async (url) => {
      if (isDiscord && discordSdk) {
        try {
          await discordSdk.commands.openExternalLink({ url });
        } catch (e) {
          console.error("Failed to open link:", e);
        }
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    },
    [isDiscord, discordSdk]
  );

  useEffect(() => {
    // Check if running in Discord - must have frame_id query param for SDK to work
    const urlParams = new URLSearchParams(window.location.search);
    const hasFrameId = urlParams.has("frame_id");

    // Only set isDiscord true if we have frame_id (required for SDK)
    setIsDiscord(hasFrameId);

    if (hasFrameId) {
      // Discord Activity Flow - only initialize SDK if frame_id exists.
      // SDK is loaded on demand so web visitors don't download it.
      const setupDiscordSdk = async () => {
        try {
          const { DiscordSDK } = await import("@discord/embedded-app-sdk");
          const sdk = new DiscordSDK(DISCORD_CLIENT_ID);
          setDiscordSdk(sdk);

          await sdk.ready();

          // Authorize with Discord Client
          const { code } = await sdk.commands.authorize({
            client_id: DISCORD_CLIENT_ID,
            response_type: "code",
            state: "",
            prompt: "none",
            scope: ["identify", "guilds"],
          });

          // Exchange code for token via backend
          const response = await fetch("/api/token", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ code }),
          });
          const data = await response.json().catch(() => ({}));
          const { access_token, user } = data;
          // Fail with the server's reason rather than letting authenticate()
          // report a vague "No access token provided"
          if (!response.ok || !access_token) {
            throw new Error(
              `Login failed (${response.status}${data.error ? `: ${data.error}` : ""})`
            );
          }

          // Authenticate with Discord Client
          const authResult = await sdk.commands.authenticate({
            access_token,
          });

          setAuth(authResult);
          // Include guild_id from SDK for server-specific leaderboards
          const userWithGuild = {
            ...(user || authResult.user),
            guild_id: sdk.guildId,
          };
          setCurrentUser(userWithGuild);
        } catch (e) {
          console.error("Discord SDK Error", e);
          setError(e);
        }
      };
      setupDiscordSdk();
    } else {
      // Web flow: everyone can play right away as a guest; signing in with
      // Discord is optional.
      const playAsGuest = () => {
        setIsGuestMode(true);
        setAuth({ authenticated: true, guest: true });
      };
      const clearUrl = () =>
        window.history.replaceState({}, document.title, window.location.pathname);

      // Check for existing Discord session
      const storedUser = localStorage.getItem("discord_user");
      if (storedUser) {
        try {
          const user = JSON.parse(storedUser);
          setCurrentUser(user);
          setAuth({ authenticated: true });
          return;
        } catch (e) {
          localStorage.removeItem("discord_user");
        }
      }

      // Check for OAuth callback code in URL
      const code = urlParams.get("code");

      if (code) {
        // Prevent double execution in React Strict Mode
        if (processedCode === code) {
          return;
        }
        processedCode = code;

        // Exchange code for token
        const redirectUri = window.location.origin.replace(/\/+$/, "");

        fetch(`${API_BASE_URL}/api/token`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ code, redirect_uri: redirectUri }),
        })
          .then((res) => res.json())
          .then((data) => {
            if (data.user) {
              localStorage.setItem("discord_user", JSON.stringify(data.user));
              setCurrentUser(data.user);
              setAuth({ authenticated: true });
            } else {
              console.error("Token exchange failed:", data);
              setLoginError("Couldn't sign in with Discord. Please try again.");
              playAsGuest();
            }
          })
          .catch((err) => {
            console.error("Token exchange error:", err);
            setLoginError("Couldn't sign in with Discord. Please try again.");
            playAsGuest();
          })
          // The code only works once, so drop it from the URL either way
          .finally(clearUrl);
      } else {
        // Back from Discord without signing in (e.g. pressed Cancel)
        if (urlParams.has("error")) clearUrl();
        playAsGuest();
      }
    }
  }, []);

  const handleWebLogin = () => {
    const redirectUri = window.location.origin;
    const authUrl = getDiscordAuthUrl(DISCORD_CLIENT_ID, redirectUri);
    window.location.href = authUrl;
  };

  // Handle logout
  const handleLogout = () => {
    localStorage.removeItem("discord_user");
    setCurrentUser(null);
    setIsGuestMode(true);
    setAuth({ authenticated: true, guest: true });
  };

  // Web user authenticated or processing OAuth callback
  if (!isDiscord && auth) {
    return (
      <DiscordContext.Provider
        value={{
          isDiscord: false,
          user: currentUser,
          sdk: null,
          isGuestMode: isGuestMode,
          loginError,
          trackEvent,
          login: handleWebLogin,
          logout: handleLogout,
          setActivityStatus,
          postChannelMessage,
          closeActivity,
          openExternalLink,
        }}
      >
        {children}
      </DiscordContext.Provider>
    );
  }

  // Web user - still loading/processing
  if (!isDiscord && !auth) {
    return (
      <DiscordContext.Provider
        value={{
          isDiscord: false,
          user: null,
          sdk: null,
          isGuestMode: false,
          trackEvent,
          logout: handleLogout,
          setActivityStatus,
          postChannelMessage,
          closeActivity,
          openExternalLink,
        }}
      >
        <div className="min-h-screen flex items-center justify-center bg-white text-ink-soft">
          <div className="motion-safe:animate-pulse">Authenticating...</div>
        </div>
      </DiscordContext.Provider>
    );
  }

  // Discord Activity - Error state
  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-ink-soft p-4 text-center">
        <div>
          <h2 className="text-xl font-bold text-ink mb-2">Couldn&apos;t connect to Discord</h2>
          <p className="text-ink-soft">{error.message}</p>
        </div>
      </div>
    );
  }

  // Discord Activity - Loading state
  if (!auth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-ink-soft">
        <div className="motion-safe:animate-pulse">Loading Discord Activity...</div>
      </div>
    );
  }

  // Discord Activity - Authenticated
  return (
    <DiscordContext.Provider
      value={{
        isDiscord,
        user: currentUser,
        sdk: discordSdk,
        isGuestMode: false,
        trackEvent,
        logout: handleLogout,
        setActivityStatus,
        postChannelMessage,
        closeActivity,
        openExternalLink,
      }}
    >
      {children}
    </DiscordContext.Provider>
  );
};

export default DiscordActivityWrapper;
