import React from 'react';

const VARIANTS = {
  default: 'bg-[#172541] text-[#F8FAFC] border-[#1E3258]',
  mono: 'bg-[#172541] text-[#F8FAFC] border-[#1E3258]',
  outline: 'bg-transparent text-[#94A3B8] border-[#1E3258]',
  subtle: 'bg-[#111C33] text-[#94A3B8] border-[#1E3258]',
  dark: 'bg-[#080F1E] text-[#F8FAFC] border-[#1E3258]',
  primary: 'bg-[#2563EB]/20 text-[#60A5FA] border-[#2563EB]/45',
  jade: 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/40',
  amber: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
  coral: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
  terracotta: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
  sage: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40',
  champagne: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
  gold: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
  slate: 'bg-[#172541] text-[#94A3B8] border-[#1E3258]',
  forest: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40',
  violet: 'bg-[#8B5CF6]/15 text-[#C4B5FD] border-[#8B5CF6]/40',
  theme: 'bg-[#172541] text-[#F8FAFC] border-[#1E3258]',
  'theme-accent': 'bg-[#2563EB]/20 text-[#60A5FA] border-[#2563EB]/45',
  'theme-action': 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/40',
  // Preserved franchise color identities
  purple: 'bg-[#8875A8]/15 text-[#8875A8] border-[#8875A8]/30',
  cyan: 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/40',
  orange: 'bg-[#B68B68]/15 text-[#B68B68] border-[#B68B68]/30',
  neon: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40',
  nishanth: 'bg-[#8875A8]/15 text-[#8875A8] border-[#8875A8]/30',
  ajmal: 'bg-[#71999B]/15 text-[#71999B] border-[#71999B]/30',
  praneeth: 'bg-[#B68B68]/15 text-[#B68B68] border-[#B68B68]/30',
  nagulan: 'bg-[#84977B]/15 text-[#84977B] border-[#84977B]/30',
};

export const Badge = ({ children, variant = 'mono', className = '', pulse = false, icon: Icon }) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-heading font-semibold tracking-wide border uppercase ${
        VARIANTS[variant] || VARIANTS.mono
      } ${className}`}
    >
      {pulse && <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping" />}
      {Icon && <Icon className="w-3 h-3 stroke-[2.5]" />}
      {children}
    </span>
  );
};
