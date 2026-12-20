'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body>
        <div style={{ padding: '40px', fontFamily: 'sans-serif', textAlign: 'center' }}>
          <h2 style={{ color: '#C8102E' }}>Terjadi Kesalahan pada Sistem</h2>
          <p style={{ fontSize: '14px', color: '#666' }}>{error.message || 'Gagal memuat halaman.'}</p>
          <button
            onClick={() => reset()}
            style={{ marginTop: '20px', padding: '10px 20px', background: '#C8102E', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer' }}
          >
            Coba Lagi
          </button>
        </div>
      </body>
    </html>
  );
}
