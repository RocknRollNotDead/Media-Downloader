import { useEffect, useState } from 'react';
import { MantineProvider, Button, Checkbox, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import '@mantine/core/styles.css';

import { api, supportedSites } from './globals';
import { t, lang } from './i18n';
import { color } from './themes';
import { useJobs } from './hooks/useJobs';
import Cookies from './components/Cookies';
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
  const [error, setError] = useState('');
  const { jobs, history, add, remove, clearHistory } = useJobs();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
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

  const start = (item: number | null, options: Partial<DownloadRequest>, quality = '') => {
    if (!info) return;
    setError('');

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

    const suffix = (item ? ` ${item}` : '') + (quality ? ` [${quality}]` : '')
      + (clip ? ` (${time(clip.start)}-${time(clip.end)})`.replace(/:/g, '.') : '');
    add({
      title: info.title + suffix,
      name: (safeName(info.title).slice(0, 130) || 'video') + suffix,
      thumbnail: source.thumbnail,
      body: { url: info.url, embedMetadata: true, item, ...clip, ...options },
    });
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
            <TextInput label={t.link} placeholder="https://" value={url}
              onChange={(e) => changeUrl(e.currentTarget.value)}
              rightSectionWidth={100}
              rightSection={<Button type="button" size="compact-sm" variant="default" disabled={searching} onClick={paste}>{t.paste}</Button>} />
            <Button type="submit" bg={color.light[0]} loading={searching}>{t.find}</Button>
          </Stack>
        </form>

        {searching && <Text size="sm">{t.searching}</Text>}

        {info && (
          <Stack gap="xs">
            <Text fw={700}>{info.title}</Text>
            <Checkbox label={t.muted} checked={muted} onChange={(e) => setMuted(e.currentTarget.checked)} />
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
                  <TextInput label={t.from} placeholder="0:00" value={fromValue(item)}
                    onChange={(e) => setRange(item, { from: e.currentTarget.value })} />
                  <TextInput label={t.to} placeholder={item.duration != null ? time(item.duration) : ''} value={ranges[item.index ?? 0]?.to ?? ''}
                    onChange={(e) => setRange(item, { to: e.currentTarget.value })} />
                </Group>
                <Group gap="xs">
                  {item.video.length > 0
                    ? item.video.map((v) => (
                        <Button key={v.value} variant="default" onClick={() => video(item.index, v.value, v.label)}>{v.label}</Button>
                      ))
                    : <Button variant="default" onClick={() => video(item.index, 'best')}>{t.best}</Button>}
                </Group>
                <Group gap="xs">
                  <Text size="sm">{t.audio}:</Text>
                  {['mp3', 'm4a'].map((format) => (
                    <Button key={format} variant="default"
                      onClick={() => start(item.index, { requestType: 'audio_only', audioFormat: format, audioQuality: 'best' })}>
                      {format.toUpperCase()}
                    </Button>
                  ))}
                </Group>
              </Stack>
            ))}
          </Stack>
        )}

        {error && <Text ta="center" c={color.light[0]}>{error}</Text>}

        {jobs.map((job) => (
          <Stack key={job.key} gap={4}>
            <Group justify="space-between" wrap="nowrap">
              <Text size="sm" lineClamp={2}>{job.title}</Text>
              <Button size="compact-sm" variant="subtle" onClick={() => remove(job.key)}>
                {job.state === 'done' || job.state === 'failed' ? t.remove : t.cancel}
              </Button>
            </Group>
            {job.state === 'active' || job.state === 'saving'
              ? <ProgressBar progress={job.progress} style={{ fillColor: color.light[0] }}
                  message={`${job.state === 'saving' ? t.saving : t.downloading} ${job.progress}%`} />
              : <Text size="xs">{job.state === 'waiting' ? t.waiting : job.state === 'done' ? t.done : `${t.failed} ${job.error ?? ''}`}</Text>}
          </Stack>
        ))}

        <Cookies />

        {history.length > 0 && (
          <Stack gap="xs">
            <Group justify="space-between">
              <Title order={4}>{t.history}</Title>
              <Button size="compact-sm" variant="subtle" onClick={clearHistory}>{t.clear}</Button>
            </Group>
            {history.map((past) => (
              <Group key={past.date} wrap="nowrap">
                {past.thumbnail && <img src={past.thumbnail} alt="" width={72} referrerPolicy="no-referrer"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <Text size="sm" lineClamp={2} style={{ flex: 1 }}>{past.title}</Text>
                <Button size="compact-sm" variant="default" onClick={() => add(past)}>{t.again}</Button>
              </Group>
            ))}
          </Stack>
        )}

        <Title order={4} mt="xl">{t.howTitle}</Title>
        <Text size="sm">{t.how}</Text>
        <Text size="sm">{t.sites}: {supportedSites.join(', ')}, VK</Text>
      </Stack>
    </MantineProvider>
  );
}

export default App;
