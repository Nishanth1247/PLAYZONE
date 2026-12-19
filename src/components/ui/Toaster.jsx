import { Toaster as Sonner } from 'sonner';

export const Toaster = () => {
  return (
    <Sonner
      theme="dark"
      position="top-right"
      toastOptions={{
        style: {
          background: '#111C33',
          backdropFilter: 'blur(12px)',
          border: '1px solid #1E3258',
          color: '#F8FAFC',
          boxShadow: '0 12px 30px -6px rgba(2, 6, 23, 0.75)',
          fontFamily: 'DM Sans, sans-serif',
        },
      }}
    />
  );
};
