"use client";

import { useState } from "react";
import { collection, addDoc, getDocs, query, where, limit, serverTimestamp } from "firebase/firestore";
import { db, isFirebaseConfigured, FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useFirebaseAuth } from "@/components/shared/firebase-provider";

export default function TesFirebase() {
  const { user, isAdminUser, authLoading, signInWithGoogle } = useFirebaseAuth();
  const [hasil, setHasil] = useState("Belum dites");

  async function jalankanTes() {
    if (!isFirebaseConfigured) {
      setHasil("Konfigurasi Firebase belum tersedia.");
      return;
    }
    if (!user) {
      setHasil("Silakan login dengan akun Google terlebih dahulu sebelum menulis ke Firestore.");
      return;
    }
    setHasil("Menguji koneksi tulis & baca Firestore...");
    try {
      await addDoc(collection(db, "tes"), {
        pesan: "halo dari poomsae-online",
        createdBy: user.uid,
        waktu: serverTimestamp(),
      });
      const snap = await getDocs(
        query(collection(db, "tes"), where("createdBy", "==", user.uid), limit(50))
      );
      setHasil(`BERHASIL terhubung ke ${FIREBASE_PROJECT_ID}. Jumlah dokumen di koleksi "tes": ${snap.size}`);
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.WRITE, "tes");
      } catch (wrapped) {
        setHasil("GAGAL: " + (wrapped as Error).message);
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F7FB] p-8">
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-gray-200 p-6 space-y-4 shadow-sm">
        <h1 className="text-xl font-black text-gray-900">Tes Koneksi Firebase Firestore</h1>
        <div className="text-xs text-gray-600 space-y-1 bg-gray-50 p-3 rounded-xl border border-gray-200 font-mono">
          <div>Project ID: {FIREBASE_PROJECT_ID}</div>
          <div>Database ID: {FIRESTORE_DATABASE_ID}</div>
          <div>Akun: {user ? `${user.email} (${isAdminUser ? "Admin" : "Viewer"})` : "Belum login"}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!user && (
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void signInWithGoogle()}
              className="px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-bold cursor-pointer"
            >
              Login dengan Google
            </button>
          )}
          <button
            type="button"
            onClick={() => void jalankanTes()}
            className="px-4 py-2 rounded-xl bg-[#C8102E] text-white text-xs font-bold cursor-pointer"
          >
            Jalankan Tes Firestore
          </button>
        </div>
        <p className="text-xs font-semibold text-gray-800 break-words">{hasil}</p>
      </div>
    </div>
  );
}