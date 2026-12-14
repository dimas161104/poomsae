'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/login');
  }, [router]);

  return (
    <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center">
      <div className="w-10 h-10 rounded-full border-4 border-gray-200 border-t-[#C8102E] animate-spin" />
    </div>
  );
}
