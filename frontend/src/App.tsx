import { useEffect, useRef, useState } from 'react';
import { MantineProvider, Button, Checkbox, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import '@mantine/core/styles.css';

import { api, supportedSites } from './globals';
import { t, lang } from './i18n';
import { color } from './themes';
import { parseFilenameFromContentDisposition } from './utils';
import ProgressBar from './components/ProgressBar';
import type { DownloadRequest } from './types/download';

type Info = { url: string; title: string; video: { value: string; label: string }[] };

// Characters Windows and other systems do not allow in file names
const safeName = (title: string) =>
  title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150).replace(/[. ]+$/, '');

function App() {
  const [url, setUrl] = useState('');
  const [info, setInfo] = useState<Info | null>(null);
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
      setInfo({ url: link, title: data.title, video: data.video });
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

  const start = async (options: Partial<DownloadRequest>) => {
    if (!info) return;
    setBusy(true);
    setError('');
    setProgress(0);
    setMessage(t.queued);
    requestId.current = null;

    try {
      const response = await fetch(api + '/downloads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: info.url, embedMetadata: true, ...options }),
      });
      const data = await response.json();
      if (!response.ok) return fail(data.message);

      requestId.current = data.requestId;
      watch(data.requestId, info.title);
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

  const video = (quality: string) =>
    start({ requestType: muted ? 'video_only' : 'video', videoQuality: quality, videoFormat: 'mp4' });

  return (
    <MantineProvider defaultColorScheme="light">
      <Stack maw={460} mx="auto" px="md" py={60}>
        <Title order={2} ta="center">{t.title}</Title>
        <form onSubmit={(e) => { e.preventDefault(); find(); }}>
          <Stack>
            <TextInput label={t.link} placeholder="https://" value={url} disabled={busy}
              onChange={(e) => { setUrl(e.currentTarget.value); setInfo(null); setMessage(''); setError(''); }} />
            <Button type="submit" bg={color.light[0]} loading={searching} disabled={busy}>{t.find}</Button>
          </Stack>
        </form>

        {searching && <Text size="sm">{t.searching}</Text>}

        {info && (
          <Stack gap="xs">
            <Text fw={700}>{info.title}</Text>
            <Text size="sm">{t.video}</Text>
            <Group gap="xs">
              {info.video.length > 0
                ? info.video.map((v) => (
                    <Button key={v.value} variant="default" disabled={busy} onClick={() => video(v.value)}>{v.label}</Button>
                  ))
                : <Button variant="default" disabled={busy} onClick={() => video('best')}>{t.best}</Button>}
            </Group>
            <Checkbox label={t.muted} checked={muted} disabled={busy} onChange={(e) => setMuted(e.currentTarget.checked)} />
            <Text size="sm">{t.audio}</Text>
            <Group gap="xs">
              {['mp3', 'm4a'].map((format) => (
                <Button key={format} variant="default" disabled={busy}
                  onClick={() => start({ requestType: 'audio_only', audioFormat: format, audioQuality: 'best' })}>
                  {format.toUpperCase()}
                </Button>
              ))}
            </Group>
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
