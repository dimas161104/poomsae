'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';

export function useRealtime<T extends Record<string, unknown>>(
  table: string,
  options?: {
    event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*';
    filter?: string;
    callback?: (payload: T) => void;
  }
) {
  const [data, setData] = useState<T[]>([]);

  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel(`${table}-changes`)
      .on(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        'postgres_changes' as any,
        {
          event: options?.event || '*',
          schema: 'public',
          table: table,
          filter: options?.filter,
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (payload: RealtimePostgresChangesPayload<any>) => {
          if (options?.callback && payload.new) {
            options.callback(payload.new as T);
          }
          setData(prev => {
            const newRecord = (payload.new || {}) as T & { id: string };
            const oldRecord = (payload.old || {}) as { id?: string };
            const existing = prev.findIndex((item: Record<string, unknown>) => item.id === newRecord.id);
            if (payload.eventType === 'DELETE') {
              return prev.filter((item: Record<string, unknown>) => item.id !== oldRecord.id);
            }
            if (existing >= 0) {
              const updated = [...prev];
              updated[existing] = newRecord;
              return updated;
            }
            return [...prev, newRecord];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [table, options?.event, options?.filter, options?.callback]);

  return { data };
}

export function useConnectionStatus() {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [latency, setLatency] = useState<number>(0);

  useEffect(() => {
    const supabase = createClient();
    let isMounted = true;

    const checkConnection = async () => {
      const start = Date.now();
      try {
        await supabase.from('settings').select('id').limit(1);
        if (isMounted) {
          setLatency(Date.now() - start);
          setStatus('connected');
        }
      } catch {
        if (isMounted) {
          setStatus('disconnected');
        }
      }
    };

    checkConnection();

    const interval = setInterval(checkConnection, 10000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  return { status, latency };
}
