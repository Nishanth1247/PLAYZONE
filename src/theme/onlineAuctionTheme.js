/**
 * ELECTRIC BLUE & CYAN - ONLINE AUCTION ARENA THEME
 * Applied exclusively to: Online Multiplayer Auction Arena (platformMode === 'online-auction').
 * Offline Auction Arena continues using Emerald & Ivory (auctionTheme.js).
 */

export const onlineAuctionTheme = {
  id: 'onlineAuction',
  name: 'Electric Navy',
  colors: {
    bg: '#0B1220',              // Deep Navy
    card: '#111C33',            // Dark Blue
    surfaceSecondary: '#172542',// Elevated Navy
    text: '#F8FAFC',            // Crisp White
    textSecondary: '#94A3B8',   // Slate Muted
    accentPrimary: '#2563EB',   // Electric Blue
    accentAction: '#06B6D4',    // Bright Cyan
    accentSecondary: '#8B5CF6', // Vibrant Violet
    border: '#1E3258',          // Blue-Slate Border
    badgeBg: '#172542',
    badgeText: '#F8FAFC',
    highlight: '#06B6D4',
  },
  typography: {
    fontHeading: '"Outfit", system-ui, sans-serif',
    fontBody: '"DM Sans", system-ui, sans-serif',
    fontTitle: '"Barlow Condensed", Impact, sans-serif',
    fontMono: '"IBM Plex Mono", monospace',
  },
  shadows: {
    subtle: '0 2px 8px rgba(2, 6, 23, 0.45)',
    card: '0 10px 28px -4px rgba(2, 6, 23, 0.65), 0 0 1px 1px rgba(37, 99, 235, 0.16)',
    elevated: '0 16px 38px -6px rgba(2, 6, 23, 0.78), 0 0 1px 1px rgba(6, 182, 212, 0.25)',
  },
  cssVars: {
    '--theme-bg': '#0B1220',
    '--theme-card': '#111C33',
    '--theme-surface-secondary': '#172542',
    '--theme-text': '#F8FAFC',
    '--theme-text-secondary': '#94A3B8',
    '--theme-accent-primary': '#2563EB',
    '--theme-accent-action': '#06B6D4',
    '--theme-accent-secondary': '#8B5CF6',
    '--theme-border': '#1E3258',
  },
};
