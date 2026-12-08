import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthCardContent } from '../components/domain/AuthModal';

export function AuthPage() {
  const navigate = useNavigate();
  return (
    <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px] animate-vtop-fade">
      <AuthCardContent onClose={() => navigate('/')} onSuccess={() => navigate('/')} />
    </div>
  );
}
