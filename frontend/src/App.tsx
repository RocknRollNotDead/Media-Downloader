import { useEffect, useRef, useState } from 'react';
import { MantineProvider, Button, Checkbox, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import '@mantine/core/styles.css';

import { api, supportedSites } from './globals';
import { t, lang } from './i18n';
import { color } from './themes';
import { parseFilenameFromContentDisposition } from './utils';
import ProgressBar from './components/ProgressBar';
import type { DownloadRequest } from './types/download';

type Item = { index: number | null; duration: number | null; startTime: number | null; thumbnail: string | null; video: { value: string; label: string }[] };
type Info = { url: string; title: string; items: Item[] };

const time = (seconds: number) => {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

// Characters Windows and other systems do not allow in file names
const safeName = (title: string) =>
  title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150).replace(/[. ]+$/, '');

// The last search survives a reload until the next one
const loadInfo = (): Info | null => {
  try { return JSON.parse(localStorage.getItem('info') ?? 'null'); } catch { return null; }
};

// Storage can be blocked by browser settings, so every access is guarded
const loadUrl = () => {
  try { return localStorage.getItem('url') ?? ''; } catch { return ''; }
};

// "90", "1:30" or "1:02:03" to seconds; null if it is not a time
const seconds = (text: string) =>
  /^\d+(:[0-5]?\d){0,2}$/.test(text) ? text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : null;

function App() {
  const [ranges, setRanges] = useState<Record<number, { from?: string; to?: string }>>({});
  const [url, setUrl] = useState(loadUrl);
  const [info, setInfo] = useState<Info | null>(loadInfo);
  const [muted, setMuted] = useState(false);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const requestId = useRef<string | null>(null);
  const events = useRef<EventSource | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
    return () => events.current?.close();
  }, []);

  useEffect(() => {
    try { localStorage.setItem('url', url); } catch { /* not saved */ }
  }, [url]);

  useEffect(() => {
    try { localStorage.setItem('info', JSON.stringify(info)); } catch { /* not saved */ }
  }, [info]);

  // Editing the link keeps the current results; only a new search replaces them
  const changeUrl = (value: string) => {
    setUrl(value);
    setMessage('');
    setError('');
  };

  const paste = async () => {
    try {
      changeUrl((await navigator.clipboard.readText()).trim());
    } catch {
      setError(t.pasteFailed);
    }
  };

  const find = async () => {
    const link = url.trim();
    setError('');
    setMessage('');
    setInfo(null);
    if (!/^https?:\/\/\S+$/.test(link)) return setError(t.badLink);

    setSearching(true);
    try {
      const response = await fetch(api + '/formats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: link }),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setRanges({});
      setInfo({ url: link, title: data.title, items: data.items });
    } catch {
      setError(t.lookupFailed);
    } finally {
      setSearching(false);
    }
  };

  const fail = (details?: string) => {
    events.current?.close();
    setBusy(false);
    setMessage('');
    setError(details ? `${t.failed}: ${details}` : t.failed);
  };

  const save = async (id: string, title: string) => {
    setMessage(t.saving);
    setProgress(100);
    try {
      const response = await fetch(`${api}/downloads/${id}/file`);
      if (!response.ok) return fail();

      // The server names files by ID: keep its extension, use the real title
      const serverName = parseFilenameFromContentDisposition(response.headers.get('Content-Disposition')) ?? '';
      const extension = serverName.includes('.') ? serverName.slice(serverName.lastIndexOf('.')) : '';

      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = (safeName(title) || id) + extension;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);

      setBusy(false);
      setMessage(t.done);
    } catch {
      fail();
    }
  };

  const watch = (id: string, title: string) => {
    const source = new EventSource(`${api}/downloads/${id}/status`);
    events.current = source;

    source.addEventListener('status', (event: MessageEvent) => {
      const { status } = JSON.parse(event.data);
      if (status === 'completed') {
        source.close();
        save(id, title);
      } else if (status === 'failed') {
        fail();
      }
    });
    source.addEventListener('progress', (event: MessageEvent) => {
      setProgress(JSON.parse(event.data).progress);
      setMessage(t.downloading);
    });
    // Fires for server errors (with data) and lost connections (without)
    source.addEventListener('error', (event: MessageEvent) => {
      fail(event.data ? JSON.parse(event.data).message : undefined);
    });
  };

  const start = async (item: number | null, options: Partial<DownloadRequest>, quality = '') => {
    if (!info) return;

    // Clip bounds typed for this video; a t= in the link pre-fills "from"
    const source = info.items.find((i) => i.index === item)!;
    const from = fromValue(source).trim();
    const to = (ranges[item ?? 0]?.to ?? '').trim();
    let clip: { start: number; end: number } | undefined;
    if (from || to) {
      const startAt = from ? seconds(from) : 0;
      const endAt = to ? seconds(to) : source.duration != null ? Math.ceil(source.duration) : null;
      const tooLong = source.duration != null && endAt != null && endAt > Math.ceil(source.duration);
      if (startAt == null || endAt == null || endAt <= startAt || tooLong) return setError(t.badRange);
      clip = { start: startAt, end: endAt };
    }

    setBusy(true);
    setError('');
    setProgress(0);
    setMessage(clip ? t.cutting : t.queued);
    requestId.current = null;

    try {
      const response = await fetch(api + '/downloads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: info.url, embedMetadata: true, item, ...clip, ...options }),
      });
      const data = await response.json();
      if (!response.ok) return fail(data.message);

      requestId.current = data.requestId;
      const suffix = (item ? ` ${item}` : '') + (quality ? ` [${quality}]` : '')
        + (clip ? ` (${time(clip.start)}-${time(clip.end)})`.replace(/:/g, '.') : '');
      // shorten the title first so the suffix is never cut off
      watch(data.requestId, (safeName(info.title).slice(0, 130) || data.requestId) + suffix);
    } catch {
      fail();
    }
  };

  const cancel = async () => {
    events.current?.close();
    setBusy(false);
    setMessage('');
    await fetch(`${api}/downloads/${requestId.current}`, { method: 'DELETE' }).catch(() => {});
  };

  const fromValue = (item: Item) =>
    ranges[item.index ?? 0]?.from ?? (item.startTime ? time(item.startTime) : '');

  const setRange = (item: Item, change: { from?: string; to?: string }) =>
    setRanges((all) => ({ ...all, [item.index ?? 0]: { ...all[item.index ?? 0], ...change } }));

  const video = (item: number | null, quality: string, label = '') =>
    start(item, { requestType: muted ? 'video_only' : 'video', videoQuality: quality, videoFormat: 'mp4' }, label);

  return (
    <MantineProvider defaultColorScheme="light">
      <Stack maw={460} mx="auto" px="md" py={60}>
        <Title order={2} ta="center">{t.title}</Title>
        <form onSubmit={(e) => { e.preventDefault(); find(); }}>
          <Stack>
            <TextInput label={t.link} placeholder="https://" value={url} disabled={busy}
              onChange={(e) => changeUrl(e.currentTarget.value)}
              rightSectionWidth={100}
              rightSection={<Button type="button" size="compact-sm" variant="default" disabled={busy || searching} onClick={paste}>{t.paste}</Button>} />
            <Button type="submit" bg={color.light[0]} loading={searching} disabled={busy}>{t.find}</Button>
          </Stack>
        </form>

        {searching && <Text size="sm">{t.searching}</Text>}

        {info && (
          <Stack gap="xs">
            <Text fw={700}>{info.title}</Text>
            <Checkbox label={t.muted} checked={muted} disabled={busy} onChange={(e) => setMuted(e.currentTarget.checked)} />
            {info.items.map((item) => (
              <Stack key={item.index ?? 0} gap="xs">
                <Text size="sm">
                  {item.index ? t.clip + item.index : t.video}
                  {item.duration != null && ` · ${time(item.duration)}`}
                </Text>
                {item.thumbnail && (
                  // some sites forbid showing their images elsewhere: hide a broken one
                  <img src={item.thumbnail} alt="" referrerPolicy="no-referrer"
                    style={{ width: '100%', maxHeight: 260, objectFit: 'contain' }}
                    onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                )}
                <Text size="xs">{t.clipHint}</Text>
                <Group gap="xs" grow>
                  <TextInput label={t.from} placeholder="0:00" value={fromValue(item)} disabled={busy}
                    onChange={(e) => setRange(item, { from: e.currentTarget.value })} />
                  <TextInput label={t.to} placeholder={item.duration != null ? time(item.duration) : ''} value={ranges[item.index ?? 0]?.to ?? ''} disabled={busy}
                    onChange={(e) => setRange(item, { to: e.currentTarget.value })} />
                </Group>
                <Group gap="xs">
                  {item.video.length > 0
                    ? item.video.map((v) => (
                        <Button key={v.value} variant="default" disabled={busy} onClick={() => video(item.index, v.value, v.label)}>{v.label}</Button>
                      ))
                    : <Button variant="default" disabled={busy} onClick={() => video(item.index, 'best')}>{t.best}</Button>}
                </Group>
                <Group gap="xs">
                  <Text size="sm">{t.audio}:</Text>
                  {['mp3', 'm4a'].map((format) => (
                    <Button key={format} variant="default" disabled={busy}
                      onClick={() => start(item.index, { requestType: 'audio_only', audioFormat: format, audioQuality: 'best' })}>
                      {format.toUpperCase()}
                    </Button>
                  ))}
                </Group>
              </Stack>
            ))}
          </Stack>
        )}

        {busy && (
          <>
            <ProgressBar progress={progress} message={`${message} ${progress > 0 ? progress + '%' : ''}`} style={{ fillColor: color.light[0] }} />
            <Button variant="default" onClick={cancel}>{t.cancel}</Button>
          </>
        )}
        {!busy && message && <Text ta="center">{message}</Text>}
        {error && <Text ta="center" c={color.light[0]}>{error}</Text>}

        <Title order={4} mt="xl">{t.howTitle}</Title>
        <Text size="sm">{t.how}</Text>
        <Text size="sm">{t.sites}: {supportedSites.join(', ')}, VK</Text>
      </Stack>
    </MantineProvider>
  );
}

export default App;
