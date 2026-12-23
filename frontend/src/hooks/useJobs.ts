import { useEffect, useRef, useState } from 'react';
import { api } from '../globals';
import { parseFilenameFromContentDisposition } from '../utils';

export type Task = { title: string; name: string; thumbnail: string | null; body: Record<string, unknown> };
export type Job = Task & { key: number; state: 'waiting' | 'active' | 'saving' | 'done' | 'failed'; progress: number; error?: string };
export type Past = Task & { date: number };

// Browsers allow about 6 connections per server and every progress stream holds one
const LIMIT = 3;

const loadHistory = (): Past[] => {
  try { return JSON.parse(localStorage.getItem('history') ?? '[]'); } catch { return []; }
};

export function useJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [history, setHistory] = useState<Past[]>(loadHistory);
  const running = useRef(new Map<number, { source?: EventSource; id?: string }>());
  const counter = useRef(0);

  useEffect(() => {
    try { localStorage.setItem('history', JSON.stringify(history)); } catch { /* not saved */ }
  }, [history]);

  const patch = (key: number, change: Partial<Job>) =>
    setJobs((all) => all.map((j) => (j.key === key ? { ...j, ...change } : j)));

  const finish = (key: number, change: Partial<Job>) => {
    running.current.get(key)?.source?.close();
    running.current.delete(key);
    patch(key, change);
  };

  const save = async (job: Job, id: string) => {
    patch(job.key, { state: 'saving', progress: 100 });
    const response = await fetch(`${api}/downloads/${id}/file`);
    if (!response.ok) throw new Error();
    const server = parseFilenameFromContentDisposition(response.headers.get('Content-Disposition')) ?? '';
    const extension = server.includes('.') ? server.slice(server.lastIndexOf('.')) : '';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = job.name + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    finish(job.key, { state: 'done' });
    const { title, name, thumbnail, body } = job;
    setHistory((all) => [{ title, name, thumbnail, body, date: Date.now() }, ...all].slice(0, 30));
  };

  const run = async (job: Job) => {
    const slot: { source?: EventSource; id?: string } = {};
    running.current.set(job.key, slot);
    patch(job.key, { state: 'active' });
    const fail = (error?: string) => finish(job.key, { state: 'failed', error });
    try {
      const response = await fetch(api + '/downloads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(job.body),
      });
      const data = await response.json();
      if (!response.ok) return fail(data.message);
      slot.id = data.requestId;
      // cancelled while the request was on its way
      if (!running.current.has(job.key)) return void fetch(`${api}/downloads/${slot.id}`, { method: 'DELETE' });

      const source = new EventSource(`${api}/downloads/${slot.id}/status`);
      slot.source = source;
      source.addEventListener('status', (e: MessageEvent) => {
        const { status } = JSON.parse(e.data);
        if (status === 'completed') {
          source.close();
          save(job, slot.id!).catch(() => fail());
        } else if (status === 'failed') fail();
      });
      source.addEventListener('progress', (e: MessageEvent) => patch(job.key, { progress: Math.round(JSON.parse(e.data).progress) }));
      source.addEventListener('error', (e: MessageEvent) => fail(e.data ? JSON.parse(e.data).message : undefined));
    } catch {
      fail();
    }
  };

  useEffect(() => {
    const free = LIMIT - running.current.size;
    jobs.filter((j) => j.state === 'waiting' && !running.current.has(j.key)).slice(0, Math.max(free, 0)).forEach(run);
  }, [jobs]);

  useEffect(() => () => running.current.forEach((s) => s.source?.close()), []);

  const add = (task: Task) =>
    setJobs((all) => [...all, { ...task, key: ++counter.current, state: 'waiting', progress: 0 }]);

  // cancels a running job or removes a finished one from the list
  const remove = (key: number) => {
    const slot = running.current.get(key);
    slot?.source?.close();
    if (slot?.id) fetch(`${api}/downloads/${slot.id}`, { method: 'DELETE' }).catch(() => {});
    running.current.delete(key);
    setJobs((all) => all.filter((j) => j.key !== key));
  };

  return { jobs, history, add, remove, clearHistory: () => setHistory([]) };
}
