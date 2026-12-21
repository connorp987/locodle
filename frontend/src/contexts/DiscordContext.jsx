import { createContext, useContext } from "react";

export const DiscordContext = createContext({
  isDiscord: false,
  user: null,
  sdk: null,
  isGuestMode: false,
  loginError: null,
  trackEvent: () => {},
  login: () => {},
  logout: () => {},
  setActivityStatus: () => {},
  postChannelMessage: () => {},
  closeActivity: () => {},
  openExternalLink: () => {},
});

export const useDiscord = () => useContext(DiscordContext);
