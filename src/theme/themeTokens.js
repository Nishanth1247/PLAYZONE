import { websiteTheme } from './websiteTheme';
import { auctionTheme } from './auctionTheme';
import { onlineAuctionTheme } from './onlineAuctionTheme';
import { battleTheme } from './battleTheme';

export const THEMES = {
  website: websiteTheme,
  auction: auctionTheme,
  onlineAuction: onlineAuctionTheme,
  battle: battleTheme,
};

export const getThemeById = (themeId) => {
  return THEMES[themeId] || THEMES.website;
};

export const getThemeForSection = (platformMode, activePage, broadcastArena) => {
  if (broadcastArena) {
    if (broadcastArena === 'auction') return 'auction';
    if (broadcastArena === 'battle') return 'battle';
  }

  switch (platformMode) {
    case 'auction':
      return 'auction';
    case 'online-auction':
      return 'onlineAuction';
    case 'battle':
      return 'battle';
    case 'home':
    case 'tournaments':
    case 'franchises':
    case 'statistics':
    case 'rules':
    default:
      return 'website';
  }
};
