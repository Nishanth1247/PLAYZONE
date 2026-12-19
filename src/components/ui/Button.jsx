import React from 'react';
import { motion } from 'framer-motion';

const VARIANTS = {
  primary:
    'bg-gradient-to-r from-[#2563EB] to-[#06B6D4] hover:from-[#1D4ED8] hover:to-[#0891B2] text-white font-bold border border-[#2563EB]/60 shadow-lg shadow-[#2563EB]/25',
  secondary:
    'bg-[#172541] hover:bg-[#1E3258] text-[#F8FAFC] font-semibold border border-[#1E3258] hover:border-[#2563EB]/60',
  ivory:
    'bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#080F1E] font-bold border border-[#F8FAFC] shadow-sm',
  danger:
    'bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-[#FCA5A5] hover:text-white border border-[#EF4444]/50',
  accent:
    'bg-gradient-to-r from-[#2563EB] to-[#8B5CF6] hover:from-[#1D4ED8] hover:to-[#7C3AED] text-white font-bold border border-[#8B5CF6]/50 shadow-lg shadow-[#8B5CF6]/20',
  amber:
    'bg-[#F59E0B] hover:bg-[#D97706] text-[#080F1E] font-bold border border-[#F59E0B] shadow-md shadow-[#F59E0B]/20',
  ghost: 'bg-transparent hover:bg-white/5 text-inherit',
  outline:
    'bg-transparent border border-[#1E3258] text-[#F8FAFC] hover:bg-[#172541] hover:border-[#2563EB]/60',
  sage: 'bg-[#22C55E] hover:bg-[#16A34A] text-[#080F1E] font-bold border border-[#22C55E] shadow-md shadow-[#22C55E]/20',
  champagne: 'bg-[#F59E0B] hover:bg-[#D97706] text-[#080F1E] font-bold border border-[#F59E0B]',
  cyan: 'bg-[#06B6D4]/15 hover:bg-[#06B6D4]/25 text-[#06B6D4] border border-[#06B6D4]/50',
  gold: 'bg-[#F59E0B] hover:bg-[#D97706] text-[#080F1E] font-bold border border-[#F59E0B]',
  terracotta: 'bg-[#EF4444] hover:bg-[#DC2626] text-white font-bold border border-[#EF4444]',
  'theme-primary':
    'bg-gradient-to-r from-[#2563EB] to-[#06B6D4] hover:opacity-95 text-white font-bold shadow-lg shadow-[#2563EB]/25',
  'theme-action':
    'bg-gradient-to-r from-[#06B6D4] to-[#2563EB] hover:opacity-95 text-white font-bold shadow-lg shadow-[#06B6D4]/20',
  'theme-card':
    'bg-[#111C33] hover:bg-[#172541] border border-[#1E3258] text-[#F8FAFC]',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-xs font-semibold tracking-wide',
  lg: 'px-6 py-2.5 text-sm font-bold tracking-wider uppercase',
  xl: 'px-8 py-3 text-base font-bold tracking-wider uppercase',
};

export const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  onClick,
  icon: Icon,
  type = 'button',
  ...props
}) => {
  return (
    <motion.button
      type={type}
      whileHover={disabled ? undefined : { scale: 1.015, translateY: -1 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.14 }}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-xl inline-flex items-center justify-center gap-2 transition-all select-none font-heading ${
        SIZES[size] || SIZES.md
      } ${VARIANTS[variant] || VARIANTS.primary} ${
        disabled ? 'opacity-40 cursor-not-allowed filter grayscale' : 'cursor-pointer'
      } ${className}`}
      {...props}
    >
      {Icon && <Icon className="w-4 h-4 shrink-0" />}
      {children}
    </motion.button>
  );
};
